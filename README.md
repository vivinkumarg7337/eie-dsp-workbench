# EIE DSP Intelligence Workbench

EIE DSP is a local signal-processing laboratory for acquiring sensor data, building visual pipelines and replaying timestamped recordings. Its neon-blue glass interface opens in Hardware mode. Choose Simulation to run without a connected device.

## Explore the workbench

| Task | Workflow |
|---|---|
| Try the instruments | Select **Simulation → Workspace → Start simulation**. Compare the oscilloscope and FFT. Drag a **Move** handle onto the other plot, resize it, or choose **Detach** for a live instrument window. Save and load arrangements under **Workspace layout**. |
| Capture a motion event | In **Devices**, select a six-axis IMU, choose the trigger axis and edge, and set pre- and post-trigger sample counts. **Arm IMU shot** records all six axes around one crossing. |
| Review a recording | Select **Replay → Devices**, choose the take and click **Replay device**. Use measurement cursors, per-axis FFT and harmonics, or export the device CSV. |
| Compare two axes | Select a reference and response in shot review. Inspect coherence, phase, Bode plots, group delay, impulse and step estimates, fitted poles and zeros, Nyquist margins, and root locus with adjustable feedback gain. |
| Build a model | Open **Model Studio** to wire processing blocks, branch signals, undo edits, save a model and run a recording through it. |

See the [user manual](docs/USER-MANUAL.md) for acquisition settings, hardware setup and worked examples.

## Start the workbench

**Existing installation on your Linux workstation:** run the following and leave the terminal open.

```sh
cd /path/to/eie-dsp-workbench
./run.sh
```

**First installation from GitHub:** install Git, Python 3.12 with virtual environment support, and Node.js 22 with npm. Build the browser interface once from the repository root:

```sh
git clone https://github.com/vivinkumarg7337/eie-dsp-workbench.git
cd eie-dsp-workbench
npm --prefix frontend ci
npm --prefix frontend run build
```

On Linux or macOS, run `./run.sh`. The launcher creates a Python environment and installs the backend dependencies. On Windows, use PowerShell from the repository root:

```powershell
py -3.12 -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
.venv\Scripts\python.exe -m uvicorn backend.server:app --port 8765
```

Open [the local workbench](http://127.0.0.1:8765). Finish any active recording before pressing Ctrl+C to stop the server. For Docker, build the interface first, then run `docker compose up --build`.

## User manual

| Goal | Where to start |
|---|---|
| Record one sensor | **Hardware** to connect, **Pipeline** to filter and **Recordings** to review the take. Follow the [sensor guide](docs/USER-MANUAL.md#connect-and-record-sensors). |
| Compare X, Y and Z | **XYZ** to branch a signal, compare filter outputs, inspect spectra and estimate the response between two channels. See [three-axis acquisition](docs/USER-MANUAL.md#three-axes-and-branching-filters). |
| Record an IMU or synchronize devices | **Devices** to configure sources, record a session, align clocks, replay and export. See [ESP32 and MPU6050 wiring and capture](docs/USER-MANUAL.md#six-axis-mpu6050-over-esp32-serial) and [multi-device replay](docs/USER-MANUAL.md#network-devices-bluetooth-and-synchronized-replay). |
| Generate waveforms or exchange MATLAB data | **Waveforms** for multichannel synthesis and adaptive filters. See the [full manual](docs/USER-MANUAL.md) for waveform import, MAT exchange and optional MATLAB Engine processing. |
| Reuse an analysis | **Experiments → Portable project** to export signal settings, layout, analysis script and input samples together. |
| Check streaming performance | Follow the [mixed-device qualification report](docs/PHASE-33.md) to reproduce the recording, replay and CSV checks and compare latency, loss, memory, CPU and frame rate. |

## Phone sensors and OpenCV

Choose **Devices → Phone sensors → Record device → Pair phone IMU**. Scan the QR code to share accelerometer and gyroscope readings or send a camera snapshot. Apply OpenCV filters to images and saved sensor channels. See [pairing and processing](docs/USER-MANUAL.md#wireless-phone-imu) for Wi-Fi setup and export instructions.

## MPU6050 orientation

Select **Devices → Board preset**, record a six-axis take and stop capture. Expand **Kalman & EKF · saved recording** and choose **MPU6050 · 3D EKF**. Select **Estimate recording** to inspect roll, pitch and relative yaw, replay the 3D view or export a timestamped CSV. Heading drifts without an external reference. See [board setup and replay](docs/USER-MANUAL.md#mpu6050-orientation-and-board-presets).

## First experiment

1. Select **Simulation** in the header, choose ORION_IMU and click **Start simulation**. The source models a 6 Hz motion signal with 60 and 120 Hz interference and Gaussian noise. Values are in arbitrary units.
2. Pause to inspect a window. The time axis is relative to the first sample in the window. Click a legend to toggle a trace.
3. In Workspace, choose Filter → Add block → Apply pipeline. Set the cutoff in the inspector and apply the settings. Compare the raw and processed waveforms and spectra. See the [board workspace guide](docs/USER-MANUAL.md#board-workspace).
4. In Source, change the waveform, amplitude, frequency, seed, noise, sampling rate or FFT length. The generator and filter frequencies must be below Nyquist.
5. Use **Export CSV** to save the displayed window. For a continuous take, resume the simulation, select **Start recording**, let the signal run, then select **Finish recording**. Open **Recordings**, choose the saved take and replay it or download its CSV.

## Hardware laboratory

1. Select the example sketch under `firmware/esp32/WorkbenchSerial/` or `firmware/stm32/WorkbenchSerial/` in the Arduino IDE. Use the corresponding board core and the board's ADC-capable input. The ESP32 example uses GPIO34 on a classic ESP32. The STM32 example uses A0 and the board's Serial mapping (USB CDC or ST-LINK virtual COM). Both emit raw ADC counts at nominally 1000 Hz and 460800 baud. An existing firmware can use the protocol below.
2. Close other serial monitors, then select **Hardware**, refresh ports, choose the board, port, baud and actual sample rate, and connect. On Linux the user needs serial-port access. Docker requires explicit host device mapping such as `devices: ["/dev/ttyACM0:/dev/ttyACM0"]` on the service. Running directly on the host supports native COM port discovery.
3. Watch the received, missing and invalid counters. The scope and FFT appear after one contiguous window. Hardware time traces use the recorded device timestamps. The FFT uses the configured nominal sampling rate; the Hardware panel also shows the most recent within-block measured rate. A board reset or disconnect ends the session. Select Run or Reconnect to reopen it.
4. Select **Start recording** in the toolbar or recorder. Capture saves each new raw sample and pipeline output to disk. Pause freezes hardware plots while recording continues. Finish recording to change the graph or acquisition settings. Stop, unplugging the board, or closing the browser finishes the current take. Open **Recordings** to download CSV and view the exact settings.
5. Select **Pipeline** to add gain, offset, rectifier or filter blocks between the source and output. Select a block to edit or remove it. Drag it onto another block, or use the arrow controls, to change the processing order. Apply pipeline to start a new stream using the edited chain. It supports up to twelve processing blocks and one inspector-controlled filter. An empty chain passes through the input.

### Serial protocol

One ASCII line per sample: `sequence,time_us,value\n`. Counters are unsigned 32-bit integers, the value is finite, and CRLF is supported. Example: `125,4821000,2037`. Match the chosen baud and sample rate to the board. Sequence gaps are counted, clear the filter state and display window, and are saved as missing_before in the next recorded row. No synthetic samples are inserted. The parser handles fragmented reads and counter wrap. Backward jumps end the session; malformed lines are counted and skipped. Within a session hardware recording times are unwrapped device microseconds expressed in seconds.

### Recording format

Each take has a UUID and a SQLite file under `datasets/recordings/`. Acquisition commits new samples incrementally, independently of the displayed window. A take survives browser and server restarts. Export includes sequence, time_s, raw, output, and missing_before. The info table stores the UTC start time and complete settings, including the ordered processing chain. CSV downloads of an active take are a snapshot of committed rows. Set EIE_RECORDINGS_DIR to use another directory. Recording size grows with capture duration and sampling rate.

## Multi-engine computing

Choose **Python / SciPy** or **Native C++** in the toolbar to run the applied single-channel processing chain on either live source. Switching engines starts a fresh stream and clears filter state. Finish recording first. Python continues to handle acquisition, coefficient design, FFT visualization, and storage for both live engines. Existing settings without an engine field default to Python.

**Engines** compares selected runtimes on one synthetic input generated with the active waveform, sample rate, seed, and FFT length. This also works while a physical board is connected. Each engine gets the same input and SOS coefficients. The result reports median and 95th-percentile processing time, throughput, and maximum absolute error against float64 SciPy. The benchmark runs one warm-up followed by nine independent zero-state trials. Timings exclude process startup, input transfer, and rendering. MATLAB and Octave timings include the generated function's coefficient and zero-state setup. Desktop scheduling and concurrent acquisition affect measurements.

**Code** previews and downloads the applied chain for Python, C++17, MATLAB, or GNU Octave. Each ZIP includes a stateful implementation, settings, 128 input/output pairs and a verification program. Extract the ZIP and follow its README. The C++ header runs without Python. The .m implementations use the base filter function and do not require additional signal-processing toolboxes.

### Engine setup

The installed workbench includes a native module for its local Python ABI. Rebuild for a different Python version or platform with a C++17 compiler, CMake, Python development headers and pybind11 installed in the active environment:

```sh
python -m pip install pybind11
cmake -S cpp_core -B build/native -DCMAKE_BUILD_TYPE=Release -DEIE_PYTHON_BINDINGS=ON -DPython3_EXECUTABLE="$(python -c 'import sys; print(sys.executable)')" -Dpybind11_DIR="$(python -m pybind11 --cmakedir)"
cmake --build build/native --config Release
cmake --install build/native --config Release --prefix "$PWD"
ctest --test-dir build/native -C Release
```

Restart the server after building the native module. For Octave batch execution, install GNU Octave and place octave-cli or octave on the server PATH. For MATLAB, use a licensed local installation and the matching MATLAB Engine for Python in the server environment. Engine discovery checks the executable or Python package. The first batch run checks actual launch and license availability. Each external benchmark uses a private working directory, application-generated code and a 90-second timeout. Refresh the browser after changing external runtime availability.

### Computing API

GET /api/engines lists capabilities. POST /api/benchmark accepts a settings object plus a list of engine IDs in the form `{"settings": {}, "engines": ["python", "cpp"]}`. POST /api/code/{language} previews code. POST /api/export/{language} downloads the bundle. Both accept the applied settings object as the request body. Language IDs are python, cpp, matlab and octave.

## Engineering laboratories

Open **Labs**, select a laboratory and change its experiment settings. **Run experiment** updates the plots and measurements. These are independent batch experiments. The live stream and recorder continue in the background.

| Laboratory | Inputs and analysis |
|---|---|
| Sensor fusion | A seeded six-axis motion simulation or an imported IMU CSV. Gyro integration uses quaternion rotations with accelerometer gravity correction. Inspect roll, pitch, relative yaw and quaternion components, or scrub the body-orientation view. The demo includes known reference angles and a simulated 1024-count shaft encoder. |
| Control systems | A continuous second-order plant with adjustable natural frequency, damping and ideal PID gains in unity negative feedback. Inspect the unit step, open-loop Bode and Nyquist plots, closed-loop poles, state-space matrices and root locus for controller gain multipliers from 0.01 to 30. |
| Communications | Coherent BPSK, QPSK, 8-PSK, 16-QAM, 2-ASK and orthogonal 2-FSK with 2048 symbols, deterministic noise, matched detection, eye diagrams, BER and RMS EVM. AM, FM and PM provide 1.2 kHz passband simulations and baseband message recovery. Digital noise is specified as Es/N₀; analog noise uses signal power SNR. |
| Audio DSP | Analyze the two-tone demo, or import a WAV. Tune the peaking EQ and spectral noise reduction, compare input/output spectra, inspect the STFT, listen to the result and download 16-bit PCM WAV. |
| Motor vibration | Simulate a speed ramp with harmonics and resonant impacts, or select a raw channel from a Phase 2 recording. Inspect shaft orders, envelope spectrum, AC RMS, crest factor, Pearson kurtosis and a configurable crest threshold. |

**IMU imports** use a UTF-8 CSV with columns `time_s,ax_g,ay_g,az_g,gx_dps,gy_dps,gz_dps`. Use 3–5000 rows, strictly increasing seconds and gaps no larger than 250 ms. The convention is positive Z at rest, body-axis gyro rates in degrees/second and initial level heading zero. When bias calibration is enabled, keep the device stationary for the first second. Gravity provides a tilt reference. Six-axis measurements alone do not provide absolute heading.

**Audio inputs** are mixed to mono and resampled by the browser to 48 kHz. Imported clips are limited to 10 seconds and 16 MiB. Click Run experiment after selecting a clip. Audio processing uses a 512-sample Hann STFT with a 128-sample hop. WAV amplitude is clipped to full scale, with the clipped count displayed.

**Recorded vibration** analyzes the most recent contiguous window of up to 16,384 samples. At least 512 samples are required. Gaps or timing variations larger than 5% of the median interval cause a validation error. Enter the approximate shaft RPM to define the fundamental search band. For simulated speed ramps the order spectrum uses angular resampling from true shaft phase. For recordings without a tachometer the order axis assumes constant speed. Fault threshold flags are descriptive measurements.

**API**: GET /api/labs returns settings schemas. POST /api/labs/{imu,control,comms,audio,vibration} accepts a lab-specific JSON object; an empty object uses defaults. POST /api/labs/imu/csv accepts CSV bytes with correction and calibrate query parameters. POST /api/labs/audio/clip accepts little-endian normalized mono float32 bytes with fs, center, gain and reduction query parameters. POST /api/labs/vibration/take/{uuid} uses the local recording and JSON vibration settings.

## Deployment studio

Open **Deploy → Capture window** while the scope is live or paused. This freezes paired raw and processed samples for inspection without changing acquisition. Recapture to inspect another window.

- **Embedded** compares signed Q15 and Q31 against float64 using the applied block order. Both comparison paths start with zero state and the same raw samples; a running scope may have prior state. Inspect input and stage saturation counts, RMS error, quantized pole radius and filter delay storage. Input values are in normalized full-scale units. Scale ADC counts or physical units appropriately before deploying.
- **Download firmware** produces a board-specific Arduino-core sketch, portable C99 sample processor, settings and bit-exact C test vectors. ESP32 uses GPIO34 and STM32 uses A0, both with 12-bit ADC and 460800 baud. The classic Arduino Uno profile uses 10-bit A0 and 250000 baud. Confirm the pin and ADC reference on the actual board. Process at the configured rate; the serial report rate is 1000 Hz. The sketch resets filter state when it misses a deadline. For rates above 1000 Hz, reported samples are decimated without a separate anti-alias filter. Choose a suitable bandwidth for the telemetry channel.
- **Plugins** discovers local measurement extensions and runs them on a captured raw signal. The bundled plugin measures spectral centroid and RMS bandwidth. See plugins/README.md for SDK v1 and a complete external plugin example.
- **Assistant** provides deterministic offline inspection and optional local model replies. The inspector explains signal range, spectral resolution and RMS levels from captured data. To enable the model, start Ollama locally and launch the workbench with EIE_OLLAMA_MODEL set to an installed model name. Ask local model sends the question and calculated measurement summary to the loopback chat API. Replies are advisory and cannot apply settings.

### Fixed-point arithmetic

Sample and section states use signed Q1.15 or Q1.31. SOS numerator gain is distributed across the cascade before coefficient quantization. Each coefficient has its own fractional shift, bounded by the sample precision. Products use a signed 64-bit intermediate, round to nearest with ties away from zero, and are summed in widened precision. Each section output and arithmetic block saturates to the sample range. The implementation uses direct form I with four delay samples per biquad. Reported state storage excludes code and coefficient storage. A pole radius at or above one blocks firmware export. The generated code uses static state and requires neither dynamic allocation nor a DSP library. Compile the included reference check with the command in the export README. Host verification does not measure a microcontroller's timing.

### Desktop distribution

The Linux x86-64 archive is under releases/. Extract the entire folder and launch EIE-DSP. It bundles the Python runtime, numerical libraries, native pipeline and UI. Desktop mode opens a dedicated window with a locally installed Chromium-compatible browser; the default-browser fallback uses a tab. Recordings and additional plugins default to the eie-dsp directory under XDG_DATA_HOME (normally ~/.local/share). Override EIE_RECORDINGS_DIR or EIE_PLUGIN_DIR to share an existing workspace. Optional MATLAB requires the development environment with its matching Engine package.

To rebuild on Linux, build the frontend and native module, install PyInstaller in the Python environment that runs the app, then run desktop/build-linux.sh with PYTHON set to its interpreter. The archive is written under build/desktop by default. Use ./EIE-DSP --headless --port 8765 for a loopback-only service. The optional install-menu.sh installs a per-user desktop entry pointing to the extracted executable.

## Architecture and measurements

The React/TypeScript UI renders Canvas instruments. FastAPI creates a simulator and stateful SciPy SOS pipeline per WebSocket. The simulator primes one complete window and advances in 50 ms blocks at nominal speed. Its clock is sample-based. Backpressure slows simulated time. Pause freezes the simulated acquisition. Stop discards the session. Run starts it again.

The FFT uses a periodic Hann window and reports single-sided peak amplitude in dB relative to 1 a.u., normalized by the window sum. DC and Nyquist are undoubled. The dominant bin is the largest raw FFT bin. RMS and peak-to-peak use the displayed window. Latency measures the server's block generation, filtering, FFT and serialization time. Response preview is the designed transfer function, including while bypass is selected.

## API

- GET /api/health returns engine and version.
- POST /api/design accepts a settings object, validates its frequency limits and returns frequency, magnitude in dB, and SOS rows ordered b0,b1,b2,a0,a1,a2.
- WS /api/stream accepts a JSON settings object as its first text message ({} uses defaults). Later messages accept run, pause, reset (idle simulator only), record_start or record_stop. JSON status messages report recorder state, input counters and data availability. Each binary frame has a 20-byte little-endian header: float64 simulation end time in seconds, uint32 window length, uint32 FFT bin count, float32 block latency in ms. Three contiguous float32 arrays follow: raw, filtered, and raw FFT dB. Serial frames additionally append one little-endian float64 timestamp in seconds per sample. See /docs for HTTP schemas.
- GET /api/ports lists available serial devices. GET /api/recordings lists takes; /api/recordings/{id}/csv and /api/recordings/{id}/settings return data and configuration.

## Development

Install the Python requirements in a virtual environment. Run `python -m unittest discover -s tests -v` and `python -m uvicorn backend.server:app --port 8765`. With Node 22+ and npm, run `npm ci` and `npm run dev` inside frontend. Vite proxies /api to the backend. Run `npm run build` to refresh frontend/dist before deployment.

## Original five development phases

| Phase | Current coverage |
|---|---|
| 1 · Core | Python simulation, binary streaming, low/high-pass and notch filters, oscilloscope, FFT, preview, measurements and interactive transport |
| 2 · Hardware | ESP32/STM32 serial acquisition, continuous disk recording and a visual single-channel pipeline editor. |
| 3 · Multi-engine | Live C++17/pybind11 pipeline, engine comparison with optional MATLAB and Octave batch execution, code preview and verified-vector bundles. |
| 4 · Engineering labs | Five engineering workspaces for IMU fusion, feedback control, communication links, audio processing and motor vibration. |
| 5 · Deployment | Q15/Q31 pipeline validation, embedded board export, measurement plugin SDK, offline inspection, optional Ollama integration and Linux desktop packaging. |

For the standalone C++ component, run `cmake -S cpp_core -B build/native`, `cmake --build build/native` and `ctest --test-dir build/native`. Empty module directories preserve the requested workspace layout.

### Robotics and IoT lab

In Devices, configure the ROS 2 robot IMU and add it to a multi-device session. Configure the MQTT motor IMU with its own ID, sample rate, topic and filter, then add it and record the session. The Robotics and IoT lab overlays matching-unit channels. Choose an _lp output to inspect the filter configured for that device before recording.

For aligned replay, stop recording and fit shared events under Clock alignment. Reserve separate events to check the fit. Enable aligned replay and replay the session. The lab uses the actual replay clock and shows the combined observed timing residual alongside coherence, phase, gain and group delay. The phase estimate from timing error is 360 × frequency × residual in seconds. Arrival fits include transport jitter. Unchecked clocks have unknown relative error. The lab uses the latest 256 samples per device, interpolates within their shared time interval on the slower grid, and excludes gaps. Use band-limited signals when comparing different sample rates.

The mixed-transport acceptance test is `tests/browser/xyz_serial.py --robotics` in a sourced ROS 2 environment with Mosquitto, Chrome and Playwright available. Its paired publisher is `tests/browser/robotics_publisher.py`; the physical ESP32 MQTT example is `firmware/esp32/MPU6050_MQTT`.
