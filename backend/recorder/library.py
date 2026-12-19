"""One transactional SQLite file per take, with incremental CSV export."""
import json
import csv
import io
import os
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4, UUID

ROOT = Path(__file__).resolve().parents[2] / "datasets" / "recordings"


def directory():
    return Path(os.environ.get("EIE_RECORDINGS_DIR", ROOT))


def path_for(key):
    return directory() / (str(UUID(key)) + ".sqlite3")


class Take:
    def __init__(self, config, *, trigger=None, rows=()):
        directory().mkdir(parents=True, exist_ok=True)
        self.key = str(uuid4())
        self.count = 0
        dest=path_for(self.key)
        staging=dest.with_suffix(".pending")
        self.db = sqlite3.connect(staging)
        with self.db:
            self.db.execute("CREATE TABLE info(started TEXT, settings TEXT, source TEXT)")
            self.db.execute("INSERT INTO info VALUES(?,?,?)", (
                datetime.now(timezone.utc).isoformat(), config.model_dump_json(), config.source))
            self.db.execute("CREATE TABLE samples(seq INTEGER, time_s REAL, raw REAL, output REAL, missing_before INTEGER)")

            if trigger is not None:
                self.db.execute("CREATE TABLE trigger_info(spec TEXT)")
                self.db.execute("INSERT INTO trigger_info VALUES(?)", (json.dumps(trigger),))
                self.db.executemany("INSERT INTO samples VALUES(?,?,?,?,?)", rows)
                self.count = len(rows)

        self.db.close()
        os.replace(staging,dest)
        self.db=sqlite3.connect(dest)

    def append(self, rows):
        with self.db:
            self.db.executemany("INSERT INTO samples VALUES(?,?,?,?,?)", rows)
        self.count += len(rows)

    def close(self):
        self.db.close()


def recordings():
    result = []
    for path in directory().glob("*.sqlite3"):
        db = sqlite3.connect(path)
        try:
            record = db.execute("SELECT started,source FROM info").fetchone()
            count = db.execute("SELECT coalesce(max(rowid),0) FROM samples").fetchone()[0]
            result.append(dict(id=path.stem, started=record[0], source=record[1], samples=count))
        finally:
            db.close()
    return sorted(result, key=lambda r:r["started"], reverse=True)


def csv_chunks(path):
    db = sqlite3.connect(path, check_same_thread=False)
    try:
        yield "sequence,time_s,raw,output,missing_before\n"
        cursor = db.execute("SELECT * FROM samples ORDER BY rowid")
        while rows := cursor.fetchmany(2048):
            buf = io.StringIO()
            csv.writer(buf).writerows(rows)
            yield buf.getvalue()
    finally:
        db.close()
