import asyncio
import json
import logging
from typing import Any, Dict, Optional, Set

from fastapi import WebSocket

logger = logging.getLogger(__name__)


class WebSocketManager:
    """Broadcasts typed JSON envelopes to all connected dashboard WebSocket clients."""

    def __init__(self) -> None:
        self._connections: Set[WebSocket] = set()
        self._loop: Optional[asyncio.AbstractEventLoop] = None

    def set_loop(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop

    @property
    def client_count(self) -> int:
        return len(self._connections)

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()
        self._connections.add(websocket)

    def disconnect(self, websocket: WebSocket) -> None:
        self._connections.discard(websocket)

    async def broadcast(self, msg_type: str, data: Dict[str, Any]) -> None:
        if not self._connections:
            return
        payload = json.dumps({"type": msg_type, "data": data}, default=str)
        stale_clients = []
        for ws in list(self._connections):
            try:
                await ws.send_text(payload)
            except Exception:
                stale_clients.append(ws)
        for ws in stale_clients:
            self._connections.discard(ws)

    def broadcast_threadsafe(self, msg_type: str, data: Dict[str, Any]) -> None:
        loop = self._loop
        if loop is None or loop.is_closed():
            return
        try:
            running = asyncio.get_running_loop()
            if running is loop:
                loop.create_task(self.broadcast(msg_type, data))
                return
        except RuntimeError:
            pass
        loop.call_soon_threadsafe(lambda: loop.create_task(self.broadcast(msg_type, data)))
