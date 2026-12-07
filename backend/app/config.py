from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    ADMIN_PIN: str = "1234"
    JWT_SECRET: str = "change-me-in-production-fiesta-secret-key"
    DATABASE_URL: str = "sqlite:///./data/fiesta.db"
    PUBLIC_APP_URL: str = "http://localhost:5173"
    CORS_ORIGINS: str = ""
    TZ: str = "Asia/Kolkata"
    UPLOAD_DIR: str = "./uploads"
    VAPID_PUBLIC_KEY: str = ""
    VAPID_PRIVATE_KEY: str = ""
    VAPID_SUBJECT: str = "mailto:admin@example.com"

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


settings = Settings()

Path(settings.UPLOAD_DIR).mkdir(parents=True, exist_ok=True)
if settings.DATABASE_URL.startswith("sqlite:///"):
    db_path = Path(settings.DATABASE_URL.replace("sqlite:///", "", 1))
    db_path.parent.mkdir(parents=True, exist_ok=True)
