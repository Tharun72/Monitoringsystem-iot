"""Production entry point for the DrainGuard service."""

import uvicorn

from app.config import settings


def main() -> None:
    """Run the API and bundled production frontend using environment settings."""
    uvicorn.run(
        "app.main:app",
        host=settings.app_host,
        port=settings.app_port,
        log_level=settings.log_level.lower(),
        proxy_headers=True,
    )


if __name__ == "__main__":
    main()
