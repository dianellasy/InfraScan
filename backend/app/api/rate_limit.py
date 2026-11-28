"""A small in-memory sliding-window limiter for sign-in and sign-up.

The API runs as one process on one server, so memory is enough. Behind Caddy
the client address comes from X-Forwarded-For (uvicorn --proxy-headers).
"""

from __future__ import annotations

import threading
import time
from collections import deque
from collections.abc import Callable


class RateLimiter:
    def __init__(
        self, limit: int, window_seconds: float, clock: Callable[[], float] = time.monotonic
    ) -> None:
        self._limit = limit
        self._window = window_seconds
        self._clock = clock
        self._hits: dict[str, deque[float]] = {}
        self._lock = threading.Lock()

    def allow(self, key: str) -> bool:
        """Record one attempt for `key`; False when it is over the limit."""
        now = self._clock()
        with self._lock:
            hits = self._hits.setdefault(key, deque())
            while hits and now - hits[0] >= self._window:
                hits.popleft()
            if len(hits) >= self._limit:
                return False
            hits.append(now)
            if len(self._hits) > 50_000:  # bound memory under a flood of keys
                self._hits = {k: v for k, v in self._hits.items() if v}
            return True

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


# Per client address, and per address + email, over 10 minutes.
sign_in_by_address = RateLimiter(limit=30, window_seconds=600)
sign_in_by_account = RateLimiter(limit=10, window_seconds=600)
sign_up_by_address = RateLimiter(limit=10, window_seconds=3600)


def reset_all() -> None:
    for limiter in (sign_in_by_address, sign_in_by_account, sign_up_by_address):
        limiter.reset()
