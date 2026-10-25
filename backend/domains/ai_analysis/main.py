import os
os.environ.setdefault("SERVICE_NAME","ai-analysis")
from backend.shared.securehub.app_factory import create_service_app
from routes import register_routes

app = create_service_app("ai-analysis", register_routes)
