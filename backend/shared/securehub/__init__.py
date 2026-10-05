"""Shared SecureHub application primitives.

The initializer deliberately has no eager third-party imports. This lets the
API Gateway consume routing metadata without acquiring database or provider
dependencies; domain services import their required modules explicitly.
"""
