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
| Inspect a raw signal | Workspace and Source | Raw waveform, FFT, RMS, peak-to-peak, filter response, window CSV |
| Process one analog sensor | Hardware, Pipeline and Recordings | Continuous serial takes with raw samples, processed values, timestamps and gap counts |
| Compare three-axis signals or multiple filter outputs | XYZ | Branching pipelines, multichannel recordings, replay and CSV |
| Estimate dynamics from two measured signals | XYZ pair-analysis instruments | Coherence, phase, Bode, delay, response estimates, stability and gain studies |
| Capture a six-axis IMU or combine sensors | Devices | Per-device and multi-device takes, aligned replay, cross-device overlays and CSV |
| Explore a model or analyze a clip | Labs | Sensor fusion, controls, communications, audio and vibration measurements |
| Compare implementations or take a design to hardware | Engines, Code and Deploy | Runtime benchmarks, source bundles, fixed-point analysis and firmware |
| Preserve an experiment setup | Experiment library | Named revisions, notes, comparison, reload and JSON |

## First experiment without hardware

1. Select **Simulation** in the header, then click **Start simulation** to run the ORION_IMU simulated signal. Observe the time-domain scope and the frequency-domain FFT. The simulation contains slow 6 Hz motion plus 60 Hz and 120 Hz interference.
2. Workspace displays the raw waveform and FFT. The initial signal chain is empty.
3. Choose Filter designer for a design preview. Use Devices for saved IMU processing.
4. Pause on a window of interest. Export CSV for that window. For a longer acquisition, start a recording, let it run, finish it and open Recordings.

## Six-axis IMU single shot

Open **Devices**, select **Six-axis IMU**, and configure your transport. Under **IMU single-shot trigger**, choose the raw axis, rising or falling edge, threshold, and the number of samples before and after the crossing (0–4096 each). Click **Arm IMU shot** before sending motion data. For a hardware-free trial, use **Simulation → Devices** with a threshold of zero.

A completed shot stores all six channels and their timestamps together, including the crossing row and any enabled low-pass outputs. Packet gaps restart the trigger window. **Stop device** cancels an unfinished shot. Under **Replay → Devices**, select the saved recording and click **Replay device** to see the trigger details and synchronized signals.

After capture or replay, open **IMU shot measurements** and select a measurement axis. The vertical trigger line stays at zero milliseconds on every axis. Set cursor A and B by sample index to read signed time and amplitude differences. The FFT uses the complete shot, removes the mean, and applies a Hann window on a uniform grid derived from device timestamps. The harmonic fit uses the original timestamps and up to ten orders below Nyquist. Leave **IMU fundamental (Hz)** blank for the strongest FFT bin, or enter a known frequency and click **Analyze IMU harmonics**. Short or discontinuously timed shots still support cursor measurements.

Under **IMU cross-spectrum, coherence and phase**, select a reference and response axis. The same panel is available immediately after capture and in replay. The one-sided cross-spectrum magnitude uses the product of the two axes’ units per Hz. Coherence ranges from 0 to 1. Positive phase means the response leads the reference. The frequency selector starts at the largest cross-spectrum magnitude. Choose another bin to inspect it. A dash indicates insufficient power for that measurement. The window selector trades frequency resolution for more averages; at least two 50%-overlapping Hann windows must fit in the shot.

Expand **Transfer function, Bode and group delay** inside the IMU pair panel. The H1 estimate divides the reference–response cross-spectrum by the reference power spectrum. Use **Inspect frequency (Hz)** to select a bin and read gain in response units per reference unit, magnitude in dB, unwrapped phase and group delay. Positive delay means the response lags. The Bode plots use logarithmic frequency. Bins with reference power more than 80 dB below its peak are excluded. Phase unwraps independently across coherent bands (coherence ≥ 0.5); group delay uses the local phase slope within each band. Use broadband excitation to estimate delay across a frequency range.

Under **Impulse and step response estimates**, inspect the response to a unit impulse or step for the selected axis pair. **Response samples** lists the lag in milliseconds and both amplitudes. The estimate spans one circular Welch window. Negative lags wrap to the end, and limited excitation or missing DC can distort the step plateau.

Under **Pole–zero estimation and stability**, choose the reference as the model input and the response as its output. The second-order ARX fit uses the complete shot. Read the roots in the table or compare the poles with the unit circle. Poles inside indicate a stable fitted model. Reversing the axes fits the opposite direction. The residual is the one-step prediction error in response units. Use broadband excitation; a fit alone cannot establish physical causation.

Under **Nyquist plot and stability margins**, select the axis pair and minimum coherence. Inspect the measured positive-frequency locus and its conjugate mirror around −1. The crossover table gives gain margin in dB at negative-real-axis crossings and phase margin in degrees at unity gain. Interpret these as feedback margins only when the measured ratio represents a dimensionless open-loop transfer for unity negative feedback. Missing crossings are reported over the usable measured band.

Within the fitted pole–zero panel, open **Root locus and closed-loop stability**. Adjust **Gain K** with the slider or number field. The plot sweeps 201 gains from zero to the sweep limit and marks the poles at the selected gain. Read their radii and the stability classification against the unit circle. This models unity negative feedback around the fitted axis relationship; changing gain here only changes the analysis.

## Single-shot oscilloscope

Connect a single-channel board under **Workspace**, or select **Simulation** and start the generator. In **Single-shot trigger**, choose a rising or falling raw-input edge and enter the threshold in input units. Set the pre-trigger and post-trigger sample counts (0–4096 each) and click **Arm single shot**. Acquisition waits for sufficient pre-trigger history. A crossing at or through the level captures one extra sample, so total length is pre + 1 + post. A sequence gap discards the partial shot and starts the search again. Cancel an armed trigger to change its settings. Stop or changing the acquisition configuration ends an unfinished shot.

The completed shot freezes in the review panel and saves automatically in **Recordings**. The normal scope continues streaming. Select raw or pipeline output, place cursors A and B by sample index and read their amplitudes, trigger-relative times and signed differences. Select **Replay** on the saved recording to reopen the shot and play the recorded window.

Enter the known fundamental frequency and click **Analyze harmonics**. The analyzer fits a DC term and sine/cosine pairs to the recorded timestamps and reports peak amplitudes for orders 1–10 strictly below nominal Nyquist. THD is the root-sum-square of the fitted higher harmonic amplitudes divided by the fundamental amplitude, expressed as a percentage. Choose a capture containing several cycles. A zero fundamental or insufficient capture produces an explanatory message.

## Model Studio

1. Under **Hardware → Devices**, record a six-axis IMU take. Stop recording, select **Replay** in the header and open **Model Studio**.
2. The starter model connects ax, ay, az, gx, gy and gz to six scopes. A seventh scope shows ax multiplied by two. Drag an axis, gain, offset, rectify, sum or scope block from the palette onto the canvas. Clicking the palette button also adds a block. Select an axis to map it to a recorded channel, or select a gain or offset to edit its parameter.
3. Drag from an output handle to an input handle. One output can feed several blocks. Sum takes two distinct inputs. Select a wire or block to delete it. **Undo** and **Redo** cover wiring, block parameters, movement and deletion. **Save model** downloads a JSON file. **Load model** restores its blocks, parameters, positions and wires. Recordings stay in the device library.
4. Select **IMU recording → Run model replay**. Playback uses the recorded device timestamps. Inspect scope values, pause, or scrub individual samples. The chart shows up to 256 recent samples. Disconnected required inputs or cycles are reported. Models support up to 64 blocks and takes of up to 250,000 samples.

## Acquisition modes and USB reconnection

The header starts in **Hardware** on every page load. Select a serial port, or configure a network receiver. Run and Space stay idle until a hardware source is configured. The USB list refreshes automatically. A single available port is preselected. When multiple interfaces appear, select your board by its port and USB description. Generic USB bridges may report the adapter name.

Choose **Simulation** to run a generator. Choose **Replay** to open the saved device library. Select a take and click **Replay device** to play all recorded channels on their original timeline. **Recordings** also provides single-channel playback.

For a six-axis serial capture, open **Devices**, choose the IMU profile and press **Record device**. A disconnect saves the first take. Keep Devices open and reconnect the board. Recording resumes in a separate take, preserving the new sequence and clock origin. **Stop device** ends recording or cancels a pending retry. Identification uses the USB serial number and interface when available, with the port path as fallback. An adapter without a unique USB identity must return on the same path. Workspace also reopens its configured serial stream after a disconnect. Its single-channel recorder requires a new recording command.

## Board workspace

1. The scope, FFT and measurements stay idle until one complete sample window arrives. Stop returns the instruments to idle. In **Workspace**, the Devices column shows the active source, link status, newest sample and hardware counters. Choose a board preset, select the port, match the sample rate and channel, and click **Connect board** or **Start receiver**. A preset identifies the board you select. The received count confirms that data is arriving.
2. The default path sends raw input directly to the scope and FFT. Select **Filter** in **Block type**, click **Add block**, then **Apply pipeline**. Choose the design and cutoff in the inspector and click **Apply settings**. The scope compares input and output in time. The frequency spectrum overlays both FFTs. Gold is raw time data, purple is raw FFT and cyan is processed output.
3. Add gain, offset or rectifier blocks and drag them to change order. Apply the pipeline before starting a recording. Select a block and use the trash button to remove it. Apply the empty chain to return to raw input.
4. **Export CSV** saves the displayed window. Use **Start recording** and **Finish recording** for longer takes. Open **Recordings** to replay them. For six-axis capture and 3D replay use **Multichannel devices**.

## Connect and record sensors

### MPU6050 orientation and board presets

1. In **Devices → Board preset**, select a serial board (ESP32 variants, ESP8266, STM32, Pico, Arduino or Teensy) or a Linux board (Raspberry Pi, Jetson or BeagleBone). This fills the transport, initial device ID and 100 Hz six-axis profile. Give each board a unique ID. Choose the serial port or UDP port.
2. For USB serial, upload [the MPU6050 sketch](../firmware/esp32/MPU6050_IMU6/MPU6050_IMU6.ino) with the correct Arduino board core, Adafruit MPU6050 and its dependencies. Wire to the selected board's default I²C pins. Close the serial monitor and use 115200 baud. Check that your board has enough memory for the library.
3. For Linux, enable I²C and install smbus2 in the board's Python environment. Copy [the UDP sender](../firmware/linux/mpu6050_udp.py) to the board. On the workstation set EIE_SENSOR_BIND to its LAN IP before starting the workbench, for example `EIE_SENSOR_BIND=192.168.1.20 ./run.sh`. Choose **Record device**, then run `python3 mpu6050_udp.py 192.168.1.20 --bus 1` on the board. Substitute your workstation address and actual I²C bus. Use `--address 0x69` for AD0 high. The default UDP port is 9100.
4. Start stationary, then rotate the board. Click **Stop device**. Select the saved take and expand **Kalman & EKF · saved recording**. Select **MPU6050 · 3D EKF** and **Estimate recording**. Use **Replay orientation** or scrub the time slider. **Export orientation CSV** saves device microseconds, ZYX Euler angles in degrees, quaternion components in x,y,z,w order, missing counts and reset flags.
5. The quaternion EKF integrates body rates in rad/s and corrects tilt using normalized acceleration near 1 g. Yaw starts at zero and drifts with gyro bias. Each gap, non-increasing timestamp or interval over one second starts a new segment. Roll and yaw can jump near vertical pitch. The quaternion remains usable there.

The presets configure common packet formats. Actual board pin assignments, USB support and I²C buses depend on the board and installed firmware. Hardware accepts 100, 200, 500, 1000, 2000, 4000 or 8000 Hz. XYZ expects three measurements per packet. Use Devices for the full six-axis packet.

### Kalman and extended Kalman filters

In **Devices**, stop capture and select a saved device recording. Expand **Kalman & EKF · saved recording**. Choose a single channel for scalar Kalman smoothing or **EKF · roll** for a six-axis IMU with ay, az and gx in rad/s for the gyroscope. The roll model assumes rotation around X with gravity dominating acceleration. Increasing measurement variance favors prediction. Increasing process variance makes the estimate follow measurements more closely.

Click **Estimate recording** to process up to 250,000 samples. The chart previews the last 1,024. **Export estimates CSV** includes all processed measurements, estimates, device timestamps and gaps.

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
| Board is missing or receives no samples | Close other serial clients, refresh ports, check Linux serial access, and match baud and line format to the selected workspace. |
| Replay signals look shifted | Check device IDs, sample rates, sequence gaps, calibration events and whether aligned replay is enabled. |
| An external engine is unavailable | Use Engines to inspect availability. Follow the project README for the native build, MATLAB Engine or GNU Octave setup. |

For API schemas, firmware build commands, plugin details and the storage format of single-channel recordings, see the project [README](../README.md).

## Wireless phone IMU

**One-time phone setup.** Connect the Linux computer and phone to the same Wi-Fi network. On Linux, run `ip -br -4 addr` to find the Wi-Fi interface's IPv4 address. From the workbench directory, run the following using your actual address.

```bash
bash acquisition/phone/setup.sh 192.168.1.42
./run.sh
```

Transfer only `~/.config/eie-dsp/phone/ca.crt` to your own phone and install it as a trusted CA. Keep the .key files private. On Android, search Settings for **Install a certificate** and choose **CA certificate**. On iPhone, install the downloaded profile and enable full trust under **Settings → General → About → Certificate Trust Settings**. Rerun the script if the computer's Wi-Fi address changes or the 180-day server certificate expires. It reuses your local CA. The pairing page listens on TCP 8766 during a session. The desktop UI stays on localhost. The Wi-Fi network must permit devices to reach each other. [Apple certificate instructions](https://support.apple.com/en-ie/102390)

### Phone sensors and OpenCV

Select **Devices → Phone sensors → Record device → Pair phone IMU**. Scan the QR code on the same Wi-Fi network. The phone can send acceleration including gravity (X/Y/Z in m/s²) and angular velocity (X/Y/Z in rad/s) when the browser exposes both. Keep the phone page open.

- Tap **Send motion** to share IMU readings. After **Stop device**, select the recording and open **OpenCV · sensor smoothing**. Choose a channel, Gaussian or moving average, and an odd window size. **Smooth recording** processes up to 250,000 readings, restarting at gaps. **Export smoothed CSV** saves device timestamps, input, output and gap counts.
- Tap **Open camera**, then **Send snapshot**. Only requested snapshots are transmitted. **OpenCV · camera and images** also accepts a local image file. Select Gaussian blur, median filtering, edge detection or grayscale and download the 320 × 240 PNG before leaving Devices. Snapshots stay separate from the saved sensor recording.
- For full orientation use **Kalman & EKF → MPU6050 · 3D EKF** with a compatible six-axis recording. Phone axis conventions and sample intervals depend on the handset.

**Manual UDP configuration**

1. Open **Devices**, choose **Six-axis IMU**, transport **udp**, a device ID such as `phone-imu`, and an unused UDP port (default 9100). For a first rate measurement turn off **Low-pass each channel**. Click **Record device → Pair phone IMU**.
2. Open the new pairing link on the phone, tap **Send motion** and grant motion access if prompted. Rest it flat, tilt it, then rotate it around one axis at a time. The six fields are acceleration including gravity in m/s² and rotations about device X/Y/Z in rad/s. A phone and browser that expose both motion sensors are required.
3. Click **Stop device**, select the take, then **Replay device** or **Export device CSV**. Estimate the actual rate from the recorded device timestamps, e.g. a median interval of 16,667 µs means about 60 Hz. For a filtered capture, use that rate and a cutoff below half of it. The phone controls its sensor cadence. The paired companion forwards samples to the existing recorder on the workstation.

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

1. On **Workspace** or **Analysis**, open **Workspace layout**. Dock the inspector on the left, right or bottom and optionally put the spectrum first. **Save layout** restores this arrangement on the next visit in this browser. Narrow screens stack the panels. Drag a plot’s **Move** handle onto the other plot to swap them. Adjust **Height** below each instrument and **Left plot width (%)** under **Workspace layout**. **Detach** opens a live plot window. Close it or click **Dock** to return it. **Load layout** recalls your saved arrangement. Portable project files also carry these dimensions.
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
| Field qualification | Physical mixed-device endurance, phone battery and background behavior, and network reliability | Measure latency, loss and resource use on target hardware |

