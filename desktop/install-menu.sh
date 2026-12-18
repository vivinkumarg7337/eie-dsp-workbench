#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")"
target="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
mkdir -p "$target"
python3 - "$PWD/EIE-DSP" "$target/eie-dsp.desktop" <<'PY'
import sys
from pathlib import Path
exe=Path(sys.argv[1]).resolve()
if not exe.is_file():
    raise SystemExit("Run this script from the extracted desktop package.")
quoted=str(exe).replace('\\','\\\\').replace('"','\\"').replace('$','\\$').replace('`','\\`').replace('%','%%')
Path(sys.argv[2]).write_text('[Desktop Entry]\nType=Application\nName=EIE DSP Workbench\nExec="'+quoted+'"\nTerminal=false\nCategories=Science;Engineering;\n')
PY
