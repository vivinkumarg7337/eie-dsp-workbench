"""Analysis of complete, timestamped single-shot waveforms."""
import numpy as np
from scipy.signal import csd, welch
from scipy.signal.windows import hann


def harmonic_fit(t, y, fundamental, nyquist):
    harmonics = [h for h in range(1,11) if h*fundamental < nyquist]
    if not harmonics or t[-1]*fundamental < 1 or len(t)<2*len(harmonics)+1:
        raise ValueError("Capture at least one cycle and enough samples below Nyquist")
    columns = [np.ones_like(t)]
    for h in harmonics:
        phase = 2*np.pi*h*fundamental*t
        columns.extend((np.cos(phase), np.sin(phase)))
    coeff, _, rank, singular = np.linalg.lstsq(np.column_stack(columns), y, rcond=None)
    if rank<len(columns) or singular[-1]<singular[0]*1e-10:
        raise ValueError("Capture cannot resolve the selected harmonics")
    amplitudes=np.hypot(coeff[1::2], coeff[2::2])
    if amplitudes[0]<=max(1e-14, np.max(np.abs(y))*1e-10):
        raise ValueError("Fundamental amplitude is too small for THD")
    return dict(amplitudes=amplitudes.tolist(), thd=100*np.linalg.norm(amplitudes[1:])/amplitudes[0] if len(amplitudes)>1 else None)


def imu_analysis(time_us, values, crossing, fundamental):
    t = (np.asarray(time_us, dtype=np.int64) - time_us[0]) / 1e6
    y = np.asarray(values, dtype=float)
    result = dict(time_ms=((t-t[crossing])*1000).tolist(), values=values, crossing=crossing)
    if len(y) < 4:
        return dict(**result, notice="At least four samples are needed for an FFT.")
    dt = np.diff(t)
    if np.any(dt <= 0) or np.max(dt) > 1.5*np.median(dt):
        return dict(**result, notice="Device timing is discontinuous. Frequency analysis is unavailable.")
    # Use the measured duration and interpolate timestamp jitter onto the FFT grid.
    grid = np.linspace(0, t[-1], len(t))
    fs = (len(t)-1)/t[-1]
    uniform = np.interp(grid, t, y)
    window = hann(len(t), sym=False)
    magnitude = np.abs(np.fft.rfft((uniform-uniform.mean())*window))/window.sum()
    magnitude[1:(-1 if len(t)%2==0 else None)] *= 2
    frequencies = np.fft.rfftfreq(len(t), d=1/fs)
    peak = int(np.argmax(magnitude[1:]))+1
    detected = float(frequencies[peak]) if magnitude[peak]>max(1e-14,np.max(np.abs(y))*1e-10) else None
    result.update(frequency=frequencies.tolist(), amplitude=magnitude.tolist(), peak=detected, rate=fs)
    hz = fundamental if fundamental is not None else detected
    if hz is None:
        return dict(**result, notice="No measurable AC peak on this axis.")
    result["fundamental"] = hz
    try:
        result.update(harmonic_fit(t, y, hz, fs/2))
    except ValueError as exc:
        result["notice"] = str(exc)
    return result


def transfer_bins(frequency, xy, xx, coherence):
    """Estimate H1 and differentiate phase only within contiguous supported bands."""
    excited = xx > xx.max()*1e-8
    h = np.divide(xy, xx, out=np.zeros_like(xy), where=excited)
    gain = np.abs(h)
    usable = excited & (gain > 0) & (coherence >= 0.5)
    phase = np.full(len(frequency), np.nan)
    delay = np.full(len(frequency), np.nan)
    indices = np.flatnonzero(usable)
    for band in np.split(indices, np.where(np.diff(indices) != 1)[0]+1):
        if not len(band):
            continue
        radians = np.unwrap(np.angle(h[band]))
        phase[band] = np.rad2deg(radians)
        if len(band) >= 2:
            delay[band] = -1000*np.gradient(radians, 2*np.pi*frequency[band])
    return [[float(f), float(z.real) if active else None, float(z.imag) if active else None,
             float(20*np.log10(g)) if active and g > 0 else None,
             float(p) if np.isfinite(p) else None, float(d) if np.isfinite(d) else None]
            for f,z,g,active,p,d in zip(frequency,h,gain,excited,phase,delay)]


def imu_pair_spectrum(time_us, reference, response, window):
    n = len(time_us)
    if not window:
        window = next((w for w in (256,128,64,32,16,8) if n >= w+w//2), 8)
    if n < window+window//2:
        return dict(notice=f"Two overlapping windows require {window+window//2} samples. This shot has {n}.")
    t = (np.asarray(time_us, dtype=np.int64)-time_us[0])/1e6
    dt = np.diff(t)
    if np.any(dt <= 0) or np.max(dt) > 1.5*np.median(dt):
        return dict(notice="Device timing is discontinuous. Pair analysis is unavailable.")
    grid = np.linspace(0,t[-1],n)
    x = np.interp(grid,t,reference)
    y = np.interp(grid,t,response)
    opts = dict(fs=(n-1)/t[-1], window="hann", nperseg=window, noverlap=window//2,
                detrend="constant", scaling="density")
    f, xy = csd(x,y,**opts)
    _, xx = welch(x,**opts)
    _, yy = welch(y,**opts)
    magnitude = np.abs(xy)
    powered = (xx > xx.max()*1e-20) & (yy > yy.max()*1e-20)
    scale = np.sqrt(xx)*np.sqrt(yy)
    coherence = np.clip(np.divide(magnitude,scale,out=np.zeros_like(xx),where=powered)**2,0,1)
    angle = np.angle(xy,deg=True)
    return dict(frequency=f.tolist(), magnitude=magnitude.tolist(),
                transfer=transfer_bins(f, xy, xx, coherence),
                coherence=[float(v) if ok else None for v,ok in zip(coherence,powered)],
                phase=[float(v) if ok else None for v,ok in zip(angle,powered & (magnitude>scale*1e-12))],
                window=window, windows=1+(n-window)//(window//2), rate=opts["fs"])
