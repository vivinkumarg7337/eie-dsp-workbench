function metrics = voice_take(filename, show_plot)
% Compare synchronized workbench voice samples using base MATLAB.
if nargin < 2
    show_plot = true;
end
s = load(filename, 'raw', 'filtered', 'Fs');
assert(isscalar(s.Fs) && s.Fs > 0 && ~isempty(s.raw) && isequal(size(s.raw),size(s.filtered)), 'Invalid voice take');
metrics.duration_s = numel(s.raw) / s.Fs;
metrics.rms = sqrt(mean([s.raw, s.filtered].^2, 1));
metrics.peak = max(abs([s.raw, s.filtered]), [], 1);
if show_plot
    time = (0:numel(s.raw)-1)' / s.Fs;
    plot(time, s.raw, time, s.filtered);
    xlabel('Time (s)'); ylabel('Amplitude'); legend('Raw', 'Filtered'); grid on;
end
end
