# EIE DSP Workbench user manual
## Start the workbench

On the Linux workstation, run the following in a terminal and leave it open while you work.

```bash
cd /home/vivin-kumar/DSP_WORKSPACE/eie-dsp-workbench
./run.sh
```

Open [the local workbench](http://localhost:8765). The first launch can take longer because the launcher prepares the Python environment. Press Ctrl+C in the terminal to shut down after finishing recordings. If the launcher says the address is already in use, first open the link to check whether the workbench is already running.

## Choose a workspace

| What you want to do | Where to go | What you can produce |
|---|---|---|
| Learn how a filter changes a signal | Main workspace, Source and filter inspector | Raw and processed waveforms, FFT, RMS, peak-to-peak, filter response, window CSV |
| Process one analog sensor | Hardware, Pipeline and Recordings | Continuous serial takes with raw samples, processed values, timestamps and gap counts |
| Compare three-axis signals or multiple filter outputs | XYZ | Branching pipelines, multichannel recordings, replay and CSV |
| Estimate dynamics from two measured signals | XYZ pair-analysis instruments | Coherence, phase, Bode, delay, response estimates, stability and gain studies |
| Capture a six-axis IMU or combine sensors | Devices | Per-device and multi-device takes, aligned replay, cross-device overlays and CSV |
| Explore a model or analyze a clip | Labs | Sensor fusion, controls, communications, audio and vibration measurements |
| Hear a voice filter while speaking | Labs → Audio DSP → Live voice | Headphone monitoring, paired raw and filtered WAVs |
| Compare implementations or take a design to hardware | Engines, Code and Deploy | Runtime benchmarks, source bundles, fixed-point analysis and firmware |
| Preserve an experiment setup | Experiment library | Named revisions, notes, comparison, reload and JSON |

## First experiment without hardware

1. Start with the ORION_IMU simulated signal. Observe the time-domain scope and the frequency-domain FFT. The simulation contains slow 6 Hz motion plus 60 Hz and 120 Hz interference.
2. Choose the MAINS_60HZ preset, inspect its response and apply it. Compare the raw and filtered scope traces. The response preview shows which frequencies the design attenuates. The main FFT displays the raw input spectrum.
3. Toggle bypass and apply again to compare the same seeded experiment. Applying settings restarts the stream and resets filter history.
4. Pause on a window of interest. Export CSV for that window. For a longer acquisition, start a recording, let it run, finish it and open Recordings.

## Live voice and headphone monitoring

1. Connect headphones and select them as the operating system's audio output. Open **Labs → Audio DSP → Live voice**.
2. Choose the microphone or leave **System default** selected. Click **Start voice microphone**, allow browser microphone access and speak. **Raw peak** should move. **Filtered peak** shows the output of the current filter path.
3. Start with **Voice high-pass** at **100 Hz**, **Voice low-pass** at **4000 Hz** and **Hum notch** off. Enable **Monitor in headphones** at low volume. Monitoring starts muted whenever you start the microphone.
4. Speak the same phrase while changing one control at a time. Raising the high-pass reduces rumble and can thin the voice. Lowering the low-pass reduces high-frequency hiss and can soften consonants. Try the 50 Hz or 60 Hz notch for hum at that frequency. Toggle **Bypass voice filters** to hear the raw signal at the same monitor volume.
5. For a clean comparison, leave bypass off and keep filter settings fixed. Click **Record voice take**, speak for a few seconds, then **Finish voice take**. Monitoring can stay muted during recording. The take ends automatically at about 60 seconds.
6. Click **Stop microphone**. Play **Raw voice** and **Filtered voice** one at a time to compare the same speech. Download each WAV before starting another take or leaving the lab. The files are synchronized mono PCM at the sample rate shown in the panel. Monitor volume affects listening level independently of the WAV levels.

**For an existing audio file**, use the Audio DSP lab's WAV clip input and **Run experiment**. This workflow provides peaking EQ, spectral noise reduction, spectra, a spectrogram and processed WAV export. Its short microphone capture is a separate control. Use **Live voice** for continuous monitoring. For a desktop call, follow the procedure below.

### Use filtered voice as your call microphone (Linux)

1. Run the workbench on the same Linux desktop as the calling app. Open it on localhost. The desktop audio session needs PulseAudio or PipeWire-Pulse and the commands `pactl` and `pacat`.
2. In **Labs → Audio DSP → Live voice**, select your physical microphone and start it. Choose the filters and leave bypass off.
3. Click **Start call microphone**. In the calling app's audio settings choose **EIE_Filtered_Voice** for microphone input and your normal headphones for speaker output. If the app caches its device list, reopen its audio settings after starting the route.
4. Speak and watch the calling app's input meter. Workbench headphone monitoring is optional. Filter changes and bypass affect the call immediately. The headphone volume slider affects only local monitoring.
5. Keep the workbench tab and microphone running for the call. Click **Stop call microphone** to remove the virtual input. Stopping the workbench microphone or leaving the lab also closes the route. Select your usual microphone in the calling app afterward.

## Connect and record sensors

### Single analog channel

Upload the board's **WorkbenchSerial** sketch from the firmware directory to an ESP32 or STM32. Close the IDE serial monitor. In **Hardware**, refresh ports, choose the board and port, and match the sketch's baud and sample rate. The included single-channel examples use **460800 baud** and nominally **1000 samples/s**. Custom firmware sends one CSV line per sample in the order `sequence,time_us,value`.

Connect, wait for a complete scope window and check missing and invalid counters. In **Pipeline**, add gain, offset, rectifier or filter blocks, reorder them and apply. Finish configuring before starting a take. Use **Start recording**, then finish and export from **Recordings**. For serial hardware, pausing the plots can leave recording running. Use the recording control to finish the take.

### Three axes and branching filters

1. Open **XYZ** and choose **Simulated accelerometer** for a first run. Other sources include UDP, ESP32 serial and STM32 serial. For a board, the **WorkbenchXYZ** examples send `seq,time_us,x,y,z`. The example ESP32 sketch samples three analog pins at 100 Hz and 115200 baud.
2. Under **Live branching pipeline**, choose the axis or upstream signal for each branch, select an operation and set its parameters. For example, low-pass X in one branch while retaining raw X for comparison. Set the input rate to the sensor rate and choose cutoffs below half that rate.
3. Select **Record XYZ**, move the sensor along one axis at a time and select **Stop**. Select the take, use **Replay XYZ**, then **Export XYZ CSV**. Compare the axis you moved with its branch output.

| XYZ analysis | How to use it |
|---|---|
| FFT, spectrogram and waterfall | Find dominant frequencies, then track when a vibration appears or changes. Compare the raw axis with its filtered branch. |
| Wavelet scalogram | Locate short transients, such as taps, across time and scale. |
| Cross-spectrum, coherence and phase | Choose a reference and response. Inspect coherence before interpreting phase at a frequency. |
| Transfer function, Bode and group delay | Estimate gain and phase versus frequency and how delay varies across the band. Excite the reference across the band you want to measure. |
| Impulse and step estimates | Inspect the time-domain response inferred from the measured pair. |
| Pole-zero, Nyquist and root locus | Inspect an estimated model, examine gain and phase margins, and vary feedback gain to study predicted closed-loop stability. These results depend on excitation, timing and model fit. |

### Six-axis MPU6050 over ESP32 serial

For the included classic ESP32 DevKit/WROOM-32 example, connect common ground, SDA to GPIO21, SCL to GPIO22 and power the breakout according to its board rating with 3.3 V-compatible I²C logic. Open **firmware/esp32/MPU6050_IMU6** in the Arduino IDE, install the Adafruit MPU6050 library and its dependencies, select the ESP32 board and upload. Close the serial monitor once the upload finishes.

Open **Devices**, give the board a unique device ID and choose the **Six-axis IMU** profile and serial transport. Refresh ports, select the board, set **115200 baud** and **100 Hz**. Enable **Low-pass each channel** if desired. Select **Record device**, tilt and rotate the board, then **Stop device → Replay device → Export device CSV**. Expect acceleration to respond to tilt and gravity, and gyroscope readings to respond while turning. Use the six-axis sketch with Devices. The XYZ serial parser expects five fields.

### Network devices, Bluetooth and synchronized replay

| Transport in Devices | Setup |
|---|---|
| MQTT | Start a broker and publisher. Enter broker host, port, topic and matching payload field order. Configure credentials and TLS as required by the broker. |
| ROS 2 | Start the workbench backend in the ROS 2 environment used by the publisher. Discover IMU topics, select one and choose compatible reliability, durability and queue depth. |
| Bluetooth Low Energy | Enable the host Bluetooth adapter, start the peripheral, scan, choose the device and its notification characteristic, then select the matching binary or CSV format. |
| UDP | Configure the receiving port and point the sender at the workbench host and that port. |

1. Configure the first source, profile, ID, rate and filter. Click **Add configured device**. Repeat for the second source with a distinct ID and its own sample rate. Click **Record session** and later **Stop session**.
2. Select the saved session. In **Clock alignment**, pick a reference clock. For shared-event calibration, enter one line per event in the order `device ID,reference sequence,device sequence,fit or check`. Use at least two separated fit events per non-reference device and reserve independent events for checking error.
3. Click **Calibrate clocks**, inspect the residuals and enable **Use aligned timeline for replay and CSV**. Choose **Replay session** or **Export session CSV**. The aligned timeline lets you compare devices while retaining original timestamps. Host-arrival estimates include transport jitter.
4. In the **Robotics and IoT lab**, choose two matching-unit channels with overlapping data. Compare overlays, coherence, phase, gain, delay and timing quality. Choose a channel ending in `_lp` to inspect a configured low-pass output. Large timing residuals make phase estimates less reliable, especially at high frequencies.

## Engineering, code and deployment

- **Sensor fusion.** Run the simulated IMU or import a CSV with header `time_s,ax_g,ay_g,az_g,gx_dps,gy_dps,gz_dps`. Inspect orientation and relative yaw. Convert units before importing a device take if it uses m/s² and rad/s.
- **Control systems.** Set plant frequency, damping and PID gains, then run the experiment. Compare step response, poles, Bode, Nyquist and root locus.
- **Communications.** Choose a modulation and noise level. Inspect the constellation, eye diagram, BER or recovered analog message as applicable.
- **Motor vibration.** Run the simulation or select a compatible single-channel recording. Enter the shaft speed and inspect orders, envelope spectrum, crest factor and kurtosis.
- **Engines and Code.** Use Python/SciPy or the available native C++ engine for the applied single-channel chain. Benchmark the same input across installed runtimes. MATLAB requires a licensed installation and matching Engine package, and Octave requires its executable. In **Code**, download the selected language bundle and run its included verification example.
- **Deploy.** Use **Capture window** and compare Q15 or Q31 processing with floating point. Inspect saturation and pole radius before exporting board firmware. The Plugins panel runs measurement extensions. The Assistant offers offline measurements and optional local Ollama replies.

## Troubleshooting

| Symptom | Check |
|---|---|
| Microphone permission fails | Open the workbench on localhost or HTTPS. Allow microphone access in both browser and OS settings, then start the microphone again. |
| Raw peak moves but headphones are silent | Check **Monitor in headphones**, monitor volume, browser mute and the system output device. Try raw playback after finishing a take to check the output independently. |
| Raw and filtered voice sound identical | Turn bypass off and briefly lower the low-pass to 1000 Hz while speaking. For recorded playback, make a new take after changing the settings. |
| Voice take disappears | Download both WAVs before the next take or leaving Audio DSP. Voice clips live in the browser session. |
| Board is missing or receives no samples | Close other serial clients, refresh ports, check Linux serial access, and match baud and line format to the selected workspace. |
| Replay signals look shifted | Check device IDs, sample rates, sequence gaps, calibration events and whether aligned replay is enabled. |
| An external engine is unavailable | Use Engines to inspect availability. Follow the project README for the native build, MATLAB Engine or GNU Octave setup. |

For API schemas, firmware build commands, plugin details and the storage format of single-channel recordings, see the project [README](../README.md).

## Phase 26 · Wireless phone microphone and six-axis IMU

**One-time phone setup.** Connect the Linux computer and phone to the same Wi-Fi network. On Linux, run `ip -br -4 addr` to find the Wi-Fi interface's IPv4 address. From the workbench directory, run the following using your actual address.

```bash
bash acquisition/phone/setup.sh 192.168.1.42
./run.sh
```

Transfer only `~/.config/eie-dsp/phone/ca.crt` to your own phone and install it as a trusted CA. Keep the .key files private. On Android, search Settings for **Install a certificate** and choose **CA certificate**. On iPhone, install the downloaded profile and enable full trust under **Settings → General → About → Certificate Trust Settings**. Rerun the script if the computer's Wi-Fi address changes or the 180-day server certificate expires. It reuses your local CA. The pairing page listens on TCP 8766 during a session. The desktop UI stays on localhost. The Wi-Fi network must permit devices to reach each other and WebRTC media to pass between them. [Apple certificate instructions](https://support.apple.com/en-ie/102390)

**Voice to a desktop call**

1. On the desktop, open **Labs → Audio DSP → Live voice**. Choose **Wireless phone** and **Start voice microphone**. Transfer the entire pairing link, including its fragment, to your phone. An unclaimed link expires after three minutes.
2. Open it in the phone browser, tap **Send microphone**, allow microphone access and keep the page visible. Speak and check **Raw peak** on the desktop. Start with a 100 Hz high-pass and 4000 Hz low-pass.
3. Leave bypass off. Click **Start call microphone** and select **EIE_Filtered_Voice** inside the Linux calling app. Use headphones for the app's speaker output. You can monitor and record the phone input with the same controls as a local microphone.
4. Choose **Disconnect** on the phone or **Stop microphone** on the desktop to end the route. A temporary phone connection loss triggers automatic retries while both pages stay open. After an intentional stop, request a fresh link.

**Phone IMU to Devices**

1. Open **Devices**, choose **Six-axis IMU**, transport **udp**, a device ID such as `phone-imu`, and an unused UDP port (default 9100). For a first rate measurement turn off **Low-pass each channel**. Click **Record device → Pair phone IMU**.
2. Open the new pairing link on the phone, tap **Send motion** and grant motion access if prompted. Rest it flat, tilt it, then rotate it around one axis at a time. The six fields are acceleration including gravity in m/s² and rotations about device X/Y/Z in rad/s. A phone and browser that expose both motion sensors are required.
3. Click **Stop device**, select the take, then **Replay device** or **Export device CSV**. Estimate the actual rate from the recorded device timestamps, e.g. a median interval of 16,667 µs means about 60 Hz. For a filtered capture, use that rate and a cutoff below half of it. The phone controls its sensor cadence. The paired companion forwards samples to the existing recorder on the workstation.

**MATLAB voice analysis**

Finish a voice take and click **Download MATLAB take**. The MAT file contains the sample rate `Fs` in Hz and synchronized mono column vectors `raw` and `filtered`, in normalized PCM units. Put the file in MATLAB's current folder. The included helper returns duration, RMS and peak level and plots the two waveforms.

```matlab
addpath('/home/vivin-kumar/DSP_WORKSPACE/eie-dsp-workbench/matlab_engine/analysis')
metrics = voice_take('voice-take.mat')
```

Use **Code** for existing MATLAB pipeline exports and **Engines** for benchmark comparison where a licensed MATLAB installation and compatible Engine for Python are available.

## Phase 27 · Pair once for voice and motion

1. Open **Labs → Audio DSP → Live voice**, choose **Wireless phone**, check **Record six-axis IMU with voice**, and click **Start voice microphone**. Scan the QR code with the phone camera, or use the link below it. Use the same local certificate setup as Phase 26.
2. Tap **Send microphone**, grant microphone and motion access, and keep the page open. Six-axis recording begins with the first valid motion sample. **Start call microphone** routes filtered audio to the Linux call input. Select **Record voice take** for a paired raw/filtered voice clip during the IMU recording.
3. **Link RTT** measures desktop-to-phone signaling round-trip latency in milliseconds. **Audio jitter** is the WebRTC receiver’s estimate of variation in packet arrival times. Both update about once per second. End-to-end acoustic latency also includes device, codec and call-app buffering.
4. During a temporary phone link loss, leave the desktop session, call input and phone page open. The phone retries with increasing delays up to eight seconds. The existing call input and IMU recording survive reconnect. Sequence gaps in the CSV identify motion events that the phone observed but could not deliver. Entire periods when the handset suspends sensor events can only be seen from timestamps.
5. Finish and download the voice clip before ending the session. Click **Stop microphone** to finish joint capture. Use **Export phone IMU CSV**, or open **Devices**, select the saved take and click **Replay device**. Audio clips have the existing 60-second limit. Motion recording runs for the session. The recordings use separate audio and sensor clocks.
6. For motion alone, **Devices → Record device → Pair phone IMU** also offers QR pairing and automatic phone reconnect.

## Phase 28 · MATLAB IMU recording exchange

1. In **Devices**, finish or select a recording. Under **MATLAB data exchange**, click **Export device MAT**. In MATLAB use `s = load('your-file.mat')` to read the named channel vectors, `s.channel_units`, `s.device_time_us` and `s.host_arrival_us`. Workbench exports use the Level 5 MAT format. Counters and populated clocks are integer columns. Low-pass channels have the suffix `_lp`.
2. To restore the take, select the file under **Import MAT file**. Workbench exports preselect their channels, timestamp and units. For an external six-axis file, choose a variable or a sample-by-channel matrix column for each axis. Vectors can be rows or columns. Check the physical units for each selection. The unit field labels the stored values and performs no amplitude conversion.
3. Select the **Device timestamp variable** and its unit (µs, ms or s). Every channel must have the same number of samples as the timestamp vector. Timestamps must resolve to whole microseconds. Existing `seq`, `host_arrival_us` and `missing_before` vectors are carried through. With no host clock, that field stays empty. Files without sequence counters or gap counts receive sequential indices and zero gap counts.
4. Click **Import as device recording** and then **Replay device**. The workbench creates a new take. You can compare its CSV or export it to MAT again. Workbench files retain per-channel units, acquisition metadata and original timestamps.
5. The importer accepts files up to 64 MiB. It supports real top-level numeric vectors and matrices in classic MAT files and numeric datasets in MATLAB v7.3/HDF5 files. For nested structs, timetables or objects, save the needed time and channel arrays as top-level variables first.

## Phase 29 · Reusable MATLAB sessions and node comparisons

**Session controls.** Open **Engines → MATLAB session**. Start the engine to check that the local installation and license work. The workbench owns one MATLAB process and serializes node requests. Eligible nodes can start it on demand. Repeated graph evaluations and Devices comparisons reuse it until you close it, the worker fails or the server exits. The legacy synthetic multi-engine benchmark has its own isolated worker.

**Per-node processing.** In **Pipeline → Branching graph study**, select a filter, gain, offset or rectify node. Set **Block engine** to **MATLAB**, connect the graph, and click **Evaluate capture**. Other nodes can use Python or the available C++ engine. Each captured window starts with zero filter state. MATLAB receives the same SOS coefficients as SciPy and applies base MATLAB's filter function section by section.

**Six-axis recording.** In **Devices**, finish or select an IMU take, expand **Six-axis engine comparison**, enter the low-pass cutoff, choose the engine for each axis, and click **Compare recording with SciPy**. The comparison runs a second-order Butterworth low-pass on the saved six raw channels. It uses the stored sample rate when available or estimates it from contiguous device timestamps. Filters restart at recorded gaps and non-increasing device times. Results cover the full selected take (2 to 100,000 samples per axis).

The table gives median and 95th-percentile elapsed time from five runs after one warm-up per node. MATLAB node timing includes Python/Engine transfer and dispatch. Session startup, database reads and UI rendering are excluded. Maximum absolute and RMS differences compare MATLAB outputs with SciPy in each channel's units. If MATLAB cannot launch, the table retains the SciPy measurements and reports the cause. The installed runtime and a compatible MATLAB Engine for Python are both required for actual MATLAB measurements.

To repeat the end-to-end test, use the existing Chrome/Playwright test environment and run `.venv/bin/python tests/browser/xyz_serial.py --matlab-nodes`. The test records six UDP channels and one sequence gap. On a licensed installation it checks real Engine results and session reuse. When bundled Octave is available it also executes the same .m kernel in Octave and checks its output against SciPy.

## Phase 30 · Multichannel waveforms and live adaptive filtering

Open **Waveforms**, or choose **Signal generator → Open multichannel waveforms**. This workspace runs its own stream. Each row of a block represents the same sample time across all channels.

1. Choose **Generator**. Add up to 16 channels and choose a waveform, frequency, amplitude and phase for each. All channels share a sampling clock. The seed makes runs repeatable. **Reference interference gain** mixes a known independent noise reference into each channel. Set it to zero to inspect the generated waveform alone.
2. For measured data, choose **Waveform file** and select a WAV or numeric CSV up to 8 MiB. WAV keeps its native sampling rate and channel order. Integer PCM is normalized to full scale. CSV uses one distinct heading per channel and one sample per row; enter its sample rate. Supply only signal columns.
3. Optionally supply a reference WAV or CSV with the same rate and number of samples. A mono reference is shared across channels; a multichannel reference is paired by column position. Without an imported reference, each channel uses its own previous sample. The output in that mode is the prediction error. For noise cancellation, supply a reference correlated with the unwanted interference.
4. Choose **LMS**, **NLMS** or **RLS** and set the filter length. LMS and NLMS use the adaptation step; RLS uses the forgetting factor. **Bypass** passes the input through unchanged. Each channel maintains independent coefficients and history between blocks.
5. Click **Start waveform stream**. Select any **Displayed channel** to inspect its raw input and adaptive residual while all channels keep processing. File playback finishes after the last sample, including a partial final block. Stop and restart to apply new settings or reset adaptation. The scope retains the latest 512 samples; heavy configurations can run slower than the nominal signal clock.

The repeatable browser test is `.venv/bin/python tests/browser/xyz_serial.py --waveforms` using the existing Chrome/Playwright test environment. It compares every streamed sample from six generated, WAV and CSV channels against independent single-channel batch calculations.

## Phase 31 · SDR and DAQ acquisition

Open **Devices** and select the transport that matches your instrument. Choose a unique device ID. Use **Record device** to start, **Stop device** to finish and **Replay device** to see the saved samples on their recorded timeline.

| Transport | Hardware and settings | Sample time |
|---|---|---|
| **SDR · rtl_tcp** | Use an RTL-SDR receiver with an rtl_tcp server. Enter its host and port (normally 1234), centre frequency and a hardware-supported RF rate. The **Sample rate (Hz)** control sets the output rate, which must divide the RF rate and be between 1 Hz and 20 kHz. For example, 1,024,000 RF samples/s and 1,000 output samples/s average 1,024 I/Q pairs per output. | The centre of each averaging window on the nominal RF clock, in integer microseconds. The protocol does not return hardware timestamps or acknowledge the actual tuned rate. |
| **DAQ · Modbus TCP** | Use a network DAQ exposing one 16-bit register per channel. Enter the host, port (normally 502), Modbus unit ID, input or holding register table, zero-based first address and 1–8 contiguous channels. Match the signedness to the instrument manual. The workbench reads the entire scan in one request at up to 200 requested scans/s. | Host monotonic time at response completion, relative to the start of polling. Each row also stores wall-clock arrival time. Late scans skip elapsed slots and record the count in `missing_before`. Internal ADC conversion times depend on the instrument. |

**Sensor calibration.** Enter a gain, offset and output unit for each channel. The workbench applies `calibrated = gain × raw + offset`. With two known reference points, select **Two-point calibration**, choose the channel, enter both raw readings and their known physical values, and click **Calculate gain and offset**. For example, readings of 20 and 40 counts at 0 V and 5 V give gain 0.25 V/count and offset −5 V. A voltage or pressure calibration needs references from your instrument.

**Data products.** DAQ `_raw` columns contain unscaled register counts. SDR `_raw` columns contain window-averaged unsigned I/Q counts. SDR capture uses boxcar averaging and is intended for decimated baseband inspection; its rejection of out-of-band energy depends on frequency. The default I/Q calibration centres raw values at 127.5 counts and scales by 1/128. Enable **Low-pass each channel** for additional `_lp` columns. These operate on calibrated output-rate samples and reset at known gaps.

Select the saved take to **Export device CSV** or **Export device MAT**. Both contain sequence, timing, gap counts, raw and calibrated readings, and optional filtered values. Units appear in the CSV headings and the MAT channel-unit list. The MAT variable `workbench_info` also carries calibration coefficients, instrument settings and timestamp basis. Recording runs independently of plot refresh; the live preview retains the most recent 512 scans. A network disconnect ends the take and leaves completed scans available for replay.

Run `.venv/bin/python tests/browser/xyz_serial.py --instruments` in the existing Chrome/Playwright test environment to repeat the TCP fixture, calibration, timing, replay and export checks. These tests exercise software protocol behavior; RF oscillator accuracy, analog sensor uncertainty and instrument conversion latency require physical measurements.

### Phase 32 · Professional workflows

1. On **Workspace** or **Analysis**, open **Workspace layout**. Dock the inspector on the left, right or bottom and optionally put the spectrum first. **Save layout** restores this arrangement on the next visit in this browser. Narrow screens stack the panels.
2. In **Experiments → Portable project**, enter a title and notes. The example analysis doubles each of `[-1, 0, 1]`, takes absolute values and averages them, producing `1.3333333333333333`. Select **Use live raw window** to replace the example input with the current oscilloscope samples. Run the script explicitly after editing or opening a project. The isolated worker supports `gain N`, `offset N`, `rectify`, `mean` and `rms`, one operation per line, with `#` comments.
3. **Export project** saves a `.eie.json` file containing the applied single-channel settings and pipeline, current layout, notes, analysis script and input window. **Open project** validates and restores these fields together. It also reads version 1 project files and the experiment library’s older revision JSON. Full recordings use the Recordings and Devices export controls. A hardware-backed project requires the selected source and engine on the receiving machine.
4. To distribute the workbench, run `python3 desktop/build_portable.py` from the source directory after building the frontend. The archive includes setup instructions in `desktop/PORTABLE.md` for Windows, macOS and Linux.

For the mixed-device recording and replay qualification results and instructions, see [Phase 33 streaming qualification](PHASE-33.md).

### Remaining work and proposed next phases

These items combine outstanding original-specification coverage and extensions to the phone workflow. The earlier five-phase acceptance audit predates XYZ branching, multi-device acquisition and the robotics lab.

| Proposed phase | Deliverable | Acceptance target |
|---|---|---|
| Phone field qualification | Validate installed joint capture across mobile power states and different Wi-Fi networks | Measure dropout, reconnect time and acoustic latency on physical Android and iOS handsets |
| MATLAB qualification | Exercise the implemented MAT interchange in licensed MATLAB with physical recordings | Confirm sample values, time bases and units across supported MATLAB releases |
| MATLAB expansion and qualification | Toolbox-specific nodes and in-flight cancellation | Measure the implemented Engine workflow on a licensed installation |
| DSP and instruments expansion | Native adaptive-filter implementations, symbolic math and additional instrument controls | Benchmark high-rate native processing and exercise physical stream interruptions |
| Engineering and hardware qualification | Physical SDR, DAQ and embedded validation, and estimator expansion | Verify calibrated hardware with known inputs, oscillator references and documented uncertainty |
| Field qualification | Physical mixed-device endurance, phone battery and background behavior, and call-app compatibility | Measure latency, loss and resource use on target hardware |

Separate platform work is needed for Windows/macOS virtual microphones and for calls running on the phone itself. The current call output device belongs to the Linux host. Physical handset, licensed MATLAB and specific conferencing-app tests remain distinct from adding software features.
