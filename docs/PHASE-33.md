# Phase 33 mixed-device streaming qualification

The Linux browser test opens **Devices → Multi-device session**, configures a 100 Hz ESP32-compatible virtual serial source and a 50 Hz loopback UDP source, then records both through the normal six-axis acquisition pipeline. After a page reload it reopens the saved session, replays both tracks on their recorded timeline, and downloads the session CSV. It checks every sequence number, device timestamp, gap count and raw axis value against the generated input. Each run uses a temporary recording library.

## Verified run · 18 December 2026

Ubuntu 24.04.5 LTS x86-64, kernel 7.0.0-44-generic, headless Chrome 157.0.8103.78. Ten minutes of simultaneous capture followed by ten minutes of timed replay. All 60,000 serial and 30,000 UDP samples passed the CSV checks, with zero lost samples.

| Capture measurement | Median | 95th percentile | Maximum |
|---|---:|---:|---:|
| Serial arrival latency (ms) | 9.68 | 17.99 | 74.58 |
| UDP arrival latency (ms) | 9.36 | 17.45 | 78.50 |
| Server CPU (%) | 14.00 | 19.00 | 24.01 |
| Server resident memory (MiB) | 147.05 | 147.44 | 147.50 |

Mean browser animation rate was 59.99 frames/s.

## Repeat the test

From the workspace root, with Chrome and Playwright Core installed, run:

```bash
export EIE_CHROME=/opt/google/chrome/chrome
export EIE_PLAYWRIGHT_MODULE=/home/vivin-kumar/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core
export EIE_NODE=/usr/lib/chatgpt/resources/cua_node/bin/node
EIE_SOAK_SECONDS=600 .venv/bin/python tests/browser/xyz_serial.py --soak
```

Recording and replay each take approximately the specified duration. The default is ten minutes. Longer runs require proportionally more temporary disk space and test-runner memory for CSV verification.

## Measurement scope

- Latency measures the time between the fixture issuing each write and the recorder assigning its host arrival timestamp. Both use the same host clock. The sender timestamps have millisecond resolution.
- CPU and resident memory are sampled once per second during capture for the workbench server process. CPU uses 100% per fully occupied logical core.
- Frame rate counts browser animation callbacks per second on the visible Devices tab during capture. Plot redraws and physical display refresh can differ.
- The test qualifies local software paths. Physical sensor latency, network conditions, client CPU and memory, and overnight endurance require separate measurements.
