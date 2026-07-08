"""
Application configuration helpers for the backend.
"""

from __future__ import annotations

import os
from pathlib import Path


def load_local_env() -> None:
    """Load simple KEY=VALUE pairs from backend/.env if present."""
    env_path = Path(__file__).with_name(".env")
    if not env_path.exists():
        return

    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue

        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def get_backend_port() -> int:
    load_local_env()
    return int(os.getenv("BACKEND_PORT", "9801"))


def get_frontend_origins() -> list[str]:
    load_local_env()

    explicit_origins = os.getenv("FRONTEND_ORIGINS", "").strip()
    if explicit_origins:
        return [origin.strip() for origin in explicit_origins.split(",") if origin.strip()]

    frontend_port = os.getenv("FRONTEND_PORT", "6801")
    return [
        f"http://localhost:{frontend_port}",
        f"http://127.0.0.1:{frontend_port}",
    ]


def get_frontend_origin_regex() -> str:
    """Allow local-network frontend origins on the configured port."""
    load_local_env()
    frontend_port = os.getenv("FRONTEND_PORT", "6801")
    return rf"http://[\d.]+:{frontend_port}"
