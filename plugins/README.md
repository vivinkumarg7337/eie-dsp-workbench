# Measurement plugin SDK v1

A plugin computes scalar measurements from one captured raw channel. Put its two files in a directory named after its ID, either under the workspace plugins directory or the directory selected by EIE_PLUGIN_DIR. The packaged desktop also checks its user-data plugins directory by default. Select **Deploy → Plugins → Refresh** after installing or updating a plugin. Capture a window, select the plugin and click **Run plugin**.

Example directory `peak_range/`:

```json
{"api":1,"id":"peak_range","name":"Peak range","description":"Peak-to-peak amplitude of the captured channel."}
```

Save the JSON as plugin.json and the following Python as analysis.py:

```python
def analyze(samples, fs):
    return [{"name": "Peak to peak", "value": float(samples.max()-samples.min()), "unit": "a.u."}]
```

samples is a one-dimensional float64 NumPy array of 2–4096 values. fs is the sample rate in Hz. Return 1–32 finite numerical measurements. The metadata ID must match the folder and use lowercase ASCII letters, digits or underscores. The bundled spectral_centroid plugin demonstrates frequency-domain analysis.

Plugins are trusted local Python programs with the user's permissions. Discovery reads JSON manifests. Code runs on explicit invocation in a separate worker with a ten-second execution timeout. Additional Python dependencies must exist in the worker environment. The desktop bundle includes NumPy and SciPy; use the source workspace for custom dependency installations.
