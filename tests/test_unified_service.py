"""Test that the unified service main module can be imported and creates an app."""

import pytest

from backend.main import create_unified_app


def test_unified_service_imports():
    app = create_unified_app()
    assert app is not None
    assert app.title == "SecureHub platform"