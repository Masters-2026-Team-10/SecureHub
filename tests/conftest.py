"""Shared pytest import setup for the backend packages."""

from pathlib import Path
import sys


SHARED_PACKAGE_ROOT = Path(__file__).resolve().parents[1] / "backend" / "shared"

if str(SHARED_PACKAGE_ROOT) not in sys.path:
    sys.path.insert(0, str(SHARED_PACKAGE_ROOT))
