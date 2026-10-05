"""Backward-compatible import surface for the SecureHub application.

New service entrypoints use ``securehub.app_factory.create_service_app``.
This module remains temporarily so existing local tooling and integrations can
continue importing ``securehub_app.app`` while the domain handlers move out of
``securehub.legacy_app`` one vertical slice at a time.
"""

from securehub.legacy_app import *  # noqa: F401,F403
