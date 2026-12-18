# Portable desktop edition

Extract the entire ZIP. Open a terminal in `EIE-DSP` and use Python 3.12. The archive includes the built UI and the Python DSP engine sources. Install the dependencies once per machine. The optional native C++ module and vendor drivers require separate platform-specific installation.

**Linux and macOS**

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m desktop.launcher
```

**Windows PowerShell**

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m desktop.launcher
```

Add `--headless --port 8765` to serve the UI at `http://127.0.0.1:8765`. Press Ctrl+C in the terminal to stop the service. To bring a saved analysis across, open **Experiments → Open project**. For features requiring additional system software, see `docs/USER-MANUAL.md`.
