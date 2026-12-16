"""Compatibility entry point for existing Android release commands."""
import runpy
import sys
from pathlib import Path

sys.argv.insert(1, "android")
runpy.run_path(str(Path(__file__).with_name("pack-mobile-update.py")), run_name="__main__")
