from pydantic_settings import BaseSettings
from pathlib import Path

REPO_ROOT = Path(__file__).parent.parent.parent


class Settings(BaseSettings):
    FRED_API_KEY: str = ""
    DB_PATH: str = str(REPO_ROOT / "market_resilience.db")
    SPEC_PATH: str = str(REPO_ROOT / "specs" / "frozen_spec_v6.yaml")
    SPEC_HASH: str = "517fb517b1e1dff67382d365168364068c184199fffb66fd6f9f4c838ad382eb"

    model_config = {"env_file": str(REPO_ROOT / ".env"), "env_file_encoding": "utf-8"}


settings = Settings()
