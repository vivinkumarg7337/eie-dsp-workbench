EIE DSP Intelligence Workbench · Linux x86-64

Extract the whole folder. Start ./EIE-DSP from it. A Chromium-compatible browser provides the desktop window. Close the window to stop the server. Other default browsers open a tab; stop the launcher with Ctrl+C in that mode.

To serve without a window, run ./EIE-DSP --headless --port 8765 and visit http://127.0.0.1:8765. Python, SciPy, the native engine and the built UI are bundled. The optional ./install-menu.sh registers the extracted executable with your Linux application menu. Keep the extracted directory in place afterward.

Recordings default to ~/.local/share/eie-dsp/recordings. To share an existing workbench library, set EIE_RECORDINGS_DIR to that project's datasets/recordings directory. Trusted local measurement plugins go in ~/.local/share/eie-dsp/plugins/<id> with plugin.json and analysis.py. The installed SDK guide is in the source workspace under plugins/README.md.

Enable model replies by starting Ollama on 127.0.0.1:11434 and setting EIE_OLLAMA_MODEL to the exact installed model name before launch. Offline signal inspection is available without it.

Built and tested on Ubuntu 24.04 x86-64. Other operating systems and older glibc versions need separate builds.
