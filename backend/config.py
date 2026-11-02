"""Application configuration for the NASA microgravity fire dashboard."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class AppConfig:
    """Centralized application configuration values."""

    project_name: str = "Flame in Freefall"
    api_title: str = "Flame in Freefall API"
    data_file: Path = Path(__file__).resolve().parent.parent / "data" / "mock_telemetry.csv"
    default_material: str = "Nomex"


CONFIG = AppConfig()
