"""Package the built web UI and Python runtime sources for Windows, macOS and Linux."""
import argparse
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]


def build(output):
    if not (ROOT / 'frontend/dist/index.html').is_file():
        raise SystemExit('Build the frontend first.')
    files = {ROOT / p for p in ('requirements.txt', 'desktop/launcher.py', 'desktop/PORTABLE.md',
                                 'experiments/examples.json', 'docs/USER-MANUAL.md')}
    for folder in ('backend', 'acquisition', 'py_dsp', 'matlab_engine', 'octave_engine',
                   'plugins/spectral_centroid', 'cpp_core/include'):
        for path in (ROOT / folder).rglob('*'):
            if path.is_file() and path.suffix in {'.py', '.html', '.m', '.hpp', '.h', '.json', '.sh'}:
                files.add(path)
    files.update(p for p in (ROOT / 'frontend/dist').rglob('*') if p.is_file())
    output.parent.mkdir(parents=True, exist_ok=True)
    with ZipFile(output, 'w', compression=ZIP_DEFLATED) as archive:
        for file in sorted(files):
            archive.write(file, 'EIE-DSP/' + file.relative_to(ROOT).as_posix())


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path, nargs='?', default=ROOT/'build/desktop/EIE-DSP-portable.zip')
    build(parser.parse_args().output)
