# EIE DSP Workbench acceptance audit · 6 December 2026

The five roadmap workflows run on Linux. The full original engineering specification has partial coverage. A passing workflow below covers the exercised configuration.

| Original prompt sections | Exercised implementation | Outstanding acceptance work |
|---|---|---|
| 1–3 Objective, architecture and engines | Python live pipeline, native C++17 and Octave comparison, generated code reference checks | MATLAB needs an installed licensed runtime. Native and per-node engine support covers a subset of operations. |
| 4 Signal generation | Deterministic waveforms, colored noise, modulation, expression input and mixed tones, tested across block boundaries | General waveform file import and arbitrary multichannel generation |
| 5 Acquisition | Virtual UART through Chrome, browser test microphone, loopback TCP and UDP channel selection and missing packet detection, record and replay | Physical board timing, simultaneous multichannel recording, BLE, MQTT, ROS2, SDR and DAQ |
| 6–7 Filters and pipeline | Streaming IIR design, offline adaptive and FIR comparisons, live chain editing, captured-data branching graph with rate and cycle validation | Persistent live branching graph and native equivalents across the filter catalog |
| 8–9 Instruments and math | Oscilloscope, FFT, capture instruments, plot cursors, transforms, reconstruction and filter exercises | Full instrument catalog, symbolic mathematics and complete instrument control parity |
| 10–11 Application labs and measurements | IMU CSV, quaternion scrubber, PID, digital modulation, WAV round trip, microphone capture, vibration and measurement extensions | Advanced estimator coverage and calibrated physical measurements |
| 12–13 Code and UI | Editable Monaco draft, code previews and downloads, reference comparison, desktop and narrow viewport browser workflows | Isolated arbitrary script execution and complete docking/layout customization |
| 14 Projects | Save and restore revisions, compare settings, example launchers, recording replay and exports | Comprehensive project interchange and migration testing |
| 15 Assistant | Offline diagnostics exercised | Model-backed assistance needs a configured local inference service |
| 16–17 Performance and validation | Timed DSP kernels, native impulse test, numerical regressions and browser suites | Long-duration acquisition, hardware latency, sustained UI frame rate and resource limits need separate measurements |
| 18–19 Roadmap and deliverables | Linux source workspace, sample data, tests, firmware generation and Linux package build | Physical ESP32/STM32 deployment, Windows/macOS packages and complete engineering documentation |

## Verification evidence

32 Python regression tests passed in the installed workspace. The native impulse response test passed. Real GNU Octave 8.4 agreed with the benchmark reference to approximately 8.4e-15 maximum absolute error for the exercised input. Generated Q15 and Q31 firmware cross-linked against the Arduino Uno AVR core. The six Chrome suites cover the five phases and new cross-phase workflows. A virtual UART and synthetic microphone make these repeatable.

## Reproduction

From the workspace root, run `.venv/bin/python -m unittest discover -s tests -v`. Run `.venv/bin/python tests/browser/run.py` with EIE_CHROME, EIE_NODE and EIE_PLAYWRIGHT_MODULE pointing to local installations. The browser runner creates temporary recordings, experiment storage and a virtual UART. For network capture, send newline-delimited sequence, microseconds and channel values as CSV, or JSON objects with seq, time_us and values. Select a zero-based channel. The receiver binds to localhost by default. Set EIE_SENSOR_BIND to the intended local interface for an external sensor.
