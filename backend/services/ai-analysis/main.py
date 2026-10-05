import os
os.environ.setdefault("SERVICE_NAME","ai-analysis")
from securehub.app_factory import create_service_app

app = create_service_app("ai-analysis")
