from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    app_name: str = "YT2Poster"
    environment: str = "development"
    public_base_path: str = "/yt"
    allowed_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    dashscope_api_key: str = ""
    dashscope_base_url: str = (
        "https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1"
    )
    dashscope_model: str = "qwen3.8-flash"
    youtube_api_key: str = ""
    transcript_cache_dir: Path = ROOT_DIR / ".transcript-cache"
    artifact_storage: Literal["local", "tos"] = "local"
    artifact_local_dir: Path = ROOT_DIR / ".artifacts"
    tos_endpoint: str = ""
    tos_region: str = ""
    tos_bucket: str = ""
    tos_access_key_id: str = ""
    tos_secret_access_key: str = ""
    tos_artifact_prefix: str = "yt2poster"

    request_timeout_seconds: float = 30.0
    ai_timeout_seconds: float = 180.0
    max_transcript_chars: int = 160_000

    model_config = SettingsConfigDict(
        env_file=ROOT_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origins(self) -> list[str]:
        return [origin.strip() for origin in self.allowed_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
