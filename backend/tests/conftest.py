import queue
from typing import Generator

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import init_db


class FakeSerialPort:
    def __init__(self, lines: list[bytes], fail_after_lines: bool = False) -> None:
        self._rx = queue.Queue()
        for line in lines:
            self._rx.put(line)
        self._fail_after_lines = fail_after_lines
        self.written: list[bytes] = []
        self.is_open = True
        self._closed = False

    def push(self, line: bytes) -> None:
        self._rx.put(line)

    def readline(self) -> bytes:
        if self._closed:
            raise OSError("Port closed")
        try:
            item = self._rx.get(timeout=0.05)
            if isinstance(item, Exception):
                raise item
            return item
        except queue.Empty:
            if self._fail_after_lines:
                raise OSError("Device unplugged")
            return b""

    def write(self, data: bytes) -> int:
        self.written.append(data)
        return len(data)

    def flush(self) -> None:
        pass

    def close(self) -> None:
        self._closed = True
        self.is_open = False


@pytest.fixture()
def fake_serial_cls():
    return FakeSerialPort


@pytest.fixture()
def db_engine():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
        future=True,
    )
    init_db(target_engine=engine)
    yield engine
    engine.dispose()


@pytest.fixture()
def session_factory(db_engine):
    return sessionmaker(bind=db_engine, autoflush=False, autocommit=False, expire_on_commit=False)


@pytest.fixture()
def db_session(session_factory) -> Generator[Session, None, None]:
    with session_factory() as session:
        yield session
