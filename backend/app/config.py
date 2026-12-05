from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_host: str = "127.0.0.1"
    app_port: int = 8000
    log_level: str = "INFO"

    database_url: str = "sqlite:///./drainage.db"

    default_baud_rate: int = 9600
    hello_timeout_s: float = 4.0
    ack_timeout_s: float = 2.0

    # Hardware defaults (match Arduino firmware drainage_monitor.ino)
    default_watch_cm: float = 12.0
    default_critical_cm: float = 5.0
    default_hysteresis_cm: float = 0.5
    default_persist_interval_s: float = 1.0
    default_stale_after_s: float = 3.0
    default_rapid_rise_enabled: bool = True
    default_rapid_rise_cm_per_min: float = 10.0

    # Simulation DEMO defaults (preserved separately from hardware config)
    sim_default_watch_cm: float = 18.0
    sim_default_critical_cm: float = 10.0
    sim_default_sensor_height_cm: float = 45.0

    model_config = SettingsConfigDict(
        env_file=str(Path(__file__).resolve().parents[2] / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )


settings = Settings()
