#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/.."
: "${PYTHON:=python3}"
: "${BUILD_DIR:=build/desktop}"
mkdir -p "$BUILD_DIR/spec"
"$PYTHON" -m PyInstaller --noconfirm --clean --onedir --name EIE-DSP \
 --paths "$PWD" --distpath "$BUILD_DIR/dist" --workpath "$BUILD_DIR/work" --specpath "$BUILD_DIR/spec" \
 --add-data "$PWD/experiments/examples.json:experiments" --add-data "$PWD/frontend/dist:frontend/dist" --add-data "$PWD/plugins:plugins" \
 --add-data "$PWD/cpp_core/include:cpp_core/include" \
 --hidden-import backend.engine_manager.eie_native --hidden-import uvicorn.protocols.websockets.websockets_impl \
 --hidden-import uvicorn.protocols.http.h11_impl --hidden-import uvicorn.lifespan.on \
 --exclude-module matplotlib --exclude-module pytest --exclude-module IPython --exclude-module tkinter \
 --exclude-module PyQt5 --exclude-module scipy.datasets --exclude-module sphinx \
 desktop/launcher.py
cp desktop/README.txt desktop/install-menu.sh "$BUILD_DIR/dist/EIE-DSP/"
tar -C "$BUILD_DIR/dist" -czf "$BUILD_DIR/EIE-DSP-linux-$(uname -m).tar.gz" EIE-DSP
