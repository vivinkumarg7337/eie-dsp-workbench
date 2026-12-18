"""Independent adaptive FIR noise estimators, with state retained between blocks."""
import numpy as np


class AdaptiveBank:
    def __init__(self, channels, taps, method, step, forgetting):
        self.method, self.step, self.forgetting = method, step, forgetting
        self.weights = np.zeros((channels, taps))
        self.history = np.zeros_like(self.weights)
        self.covariance = np.tile(100*np.eye(taps), (channels,1,1)) if method=="RLS" else None

    def process(self, primary, reference):
        if self.method=="Bypass":
            return primary.copy()
        out = np.empty_like(primary)
        h, w = self.history, self.weights
        with np.errstate(over="ignore", invalid="ignore"):
            for i,(sample,ref) in enumerate(zip(primary,reference)):
                h[:,1:] = h[:,:-1].copy()
                h[:,0] = ref
                error = sample - np.einsum("ij,ij->i", w, h)
                out[i] = error
                if self.method=="RLS":
                    p = self.covariance
                    ph = np.einsum("cij,cj->ci",p,h)
                    gain = ph/(self.forgetting + np.sum(h*ph,axis=1))[:,None]
                    hp = np.einsum("ci,cij->cj",h,p)
                    p -= gain[:,:,None]*hp[:,None,:]
                    p /= self.forgetting
                    w += gain*error[:,None]
                else:
                    scale = self.step*error
                    if self.method=="NLMS":
                        scale /= .001 + np.sum(h*h,axis=1)
                    w += scale[:,None]*h
        if not np.isfinite(out).all() or not np.isfinite(w).all():
            raise ValueError("Adaptive filter diverged. Reduce the step size or scale the input.")
        return out
