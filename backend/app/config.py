import os
from dotenv import load_dotenv

load_dotenv()


class Config:
    APP_NAME = os.getenv("APP_NAME", "Ackord")
    _DEFAULT_SECRET = "change-me-in-production"
    SECRET_KEY = os.getenv("SECRET_KEY", _DEFAULT_SECRET)
    _ENV = (os.getenv("APP_ENV") or os.getenv("FLASK_ENV") or "").lower()
    if _ENV == "production" and (not SECRET_KEY or SECRET_KEY == _DEFAULT_SECRET):
        raise RuntimeError("SECRET_KEY must be set to a strong unique value in production.")
    JWT_HOURS = int(os.getenv("JWT_HOURS", "720"))  # 30 days

    # mysql+pymysql://user:pass@host:3306/ackord?charset=utf8mb4
    SQLALCHEMY_DATABASE_URI = os.getenv("DATABASE_URL", "sqlite:///ackord_dev.db")
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SQLALCHEMY_ENGINE_OPTIONS = {
        "pool_pre_ping": True,
        "pool_recycle": 280,
        **({"connect_args": {"timeout": 30}} if SQLALCHEMY_DATABASE_URI.startswith("sqlite") else {}),
    }

    REDIS_URL = os.getenv("REDIS_URL", "")  # enables multi-server realtime

    UPLOAD_DIR = os.getenv("UPLOAD_DIR", os.path.join(os.path.dirname(__file__), "..", "uploads"))
    MAX_UPLOAD_MB = int(os.getenv("MAX_UPLOAD_MB", "200"))

    PUBLIC_WEB_URL = os.getenv("PUBLIC_WEB_URL", "http://localhost:5173")
    CORS_ORIGINS = os.getenv("CORS_ORIGINS", "*")

    # Meetings / calls (LiveKit)
    LIVEKIT_URL = os.getenv("LIVEKIT_URL", "")          # wss://meet.yourdomain.com
    LIVEKIT_API_KEY = os.getenv("LIVEKIT_API_KEY", "")
    LIVEKIT_API_SECRET = os.getenv("LIVEKIT_API_SECRET", "")

    # AI assistant (optional)
    ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY", "")
    AI_MODEL = os.getenv("AI_MODEL", "claude-sonnet-5-5")

    # Email (optional, for invites)
    SMTP_HOST = os.getenv("SMTP_HOST", "")
    SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
    SMTP_USER = os.getenv("SMTP_USER", "")
    SMTP_PASSWORD = os.getenv("SMTP_PASSWORD", "")
    SMTP_FROM = os.getenv("SMTP_FROM", "Ackord <no-reply@acknowledgerfirst.com>")

    # Mobile push via Expo push service (optional)
    EXPO_PUSH_ENABLED = os.getenv("EXPO_PUSH_ENABLED", "true").lower() == "true"
