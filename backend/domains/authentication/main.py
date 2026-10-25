import os
os.environ.setdefault("SERVICE_NAME","authentication")
from backend.shared.securehub.app_factory import create_service_app
from routes import register_routes

app = create_service_app("authentication", register_routes)
