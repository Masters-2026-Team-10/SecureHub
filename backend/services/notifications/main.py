import os
os.environ.setdefault("SERVICE_NAME","notifications")
from securehub.app_factory import create_service_app

app = create_service_app("notifications")
