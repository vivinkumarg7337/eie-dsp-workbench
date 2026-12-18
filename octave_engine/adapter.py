"""Locate an optional Octave runtime for Phase 3 integration."""
from shutil import which
from pathlib import Path
import os

def executable():
    return which(os.getenv("EIE_OCTAVE","octave-cli")) or which("octave") or which(str(Path(__file__).resolve().parents[1]/"runtimes/octave/bin/octave-cli"))
