"""Per-user limit on AI chat messages.

A user is the browser's random ID (``X-Client-Id`` header, kept in localStorage); the IP address
is a backstop so clearing site data does not reset the limit. IPs are stored only as salted hashes.

Settings:
- ``USER_MESSAGE_LIMIT`` (default 20): messages per browser ID.
- ``IP_MESSAGE_LIMIT`` (default 60, 0 = off): messages per IP; higher than the user limit because
  people on one network (a classroom, an office) share an IP.
- ``USAGE_STORE``: ``memory`` (default; resets when the server restarts or redeploys) or
  ``firestore`` (survives restarts; needs google-cloud-firestore and access to the project's Firestore).
- ``USAGE_SALT``: salt for the IP hashes.

A message is counted when it starts and refunded if every model fails, so errors do not use up the limit.
"""

from __future__ import annotations

import hashlib
import os
import re
import threading
from dataclasses import dataclass
from functools import lru_cache
from typing import Protocol

from fastapi import Request

_CLIENT_ID = re.compile(r"^[A-Za-z0-9_-]{8,64}$")


def user_limit() -> int:
    return int(os.getenv("USER_MESSAGE_LIMIT", "20"))


def ip_limit() -> int:
    return int(os.getenv("IP_MESSAGE_LIMIT", "60"))


@dataclass(frozen=True)
class Caller:
    client: str  # "c:<browser id>", or "i:<ip hash>" when the browser sent no ID
    ip: str      # "i:<ip hash>"


@dataclass(frozen=True)
class Usage:
    used_before: int  # this user's messages before the current one
    limit: int

    @property
    def remaining(self) -> int:
        return max(0, self.limit - self.used_before - 1)


class LimitReached(Exception):
    def __init__(self, limit: int, by_ip: bool):
        self.limit, self.by_ip = limit, by_ip
        where = " from this network" if by_ip else ""
        super().__init__(f"You have used all {limit} AI questions available{where} in this demo.")


def caller(request: Request) -> Caller:
    forwarded = request.headers.get("x-forwarded-for", "")
    ip = forwarded.split(",")[0].strip() or (request.client.host if request.client else "unknown")
    salt = os.getenv("USAGE_SALT", "prometheus-usage")
    ip_key = "i:" + hashlib.sha256(f"{salt}:{ip}".encode()).hexdigest()[:24]
    raw = request.headers.get("x-client-id", "")
    return Caller(client=f"c:{raw}" if _CLIENT_ID.match(raw) else ip_key, ip=ip_key)


class UsageStore(Protocol):
    def reserve(self, who: Caller) -> Usage: ...
    def release(self, who: Caller) -> None: ...


class MemoryStore:
    def __init__(self) -> None:
        self._counts: dict[str, int] = {}
        self._lock = threading.Lock()

    def reserve(self, who: Caller) -> Usage:
        u_limit, i_limit = user_limit(), ip_limit()
        with self._lock:
            used = self._counts.get(who.client, 0)
            if used >= u_limit:
                raise LimitReached(u_limit, by_ip=False)
            track_ip = i_limit > 0 and who.ip != who.client
            if track_ip and self._counts.get(who.ip, 0) >= i_limit:
                raise LimitReached(i_limit, by_ip=True)
            self._counts[who.client] = used + 1
            if track_ip:
                self._counts[who.ip] = self._counts.get(who.ip, 0) + 1
        return Usage(used_before=used, limit=u_limit)

    def release(self, who: Caller) -> None:
        with self._lock:
            for key in {who.client, who.ip}:
                if self._counts.get(key, 0) > 0:
                    self._counts[key] -= 1


class FirestoreStore:
    """Counts in the ``llm_usage`` collection, one document per browser ID and per IP hash."""

    def __init__(self) -> None:
        from google.cloud import firestore  # imported only when this store is selected
        self._firestore = firestore
        self._db = firestore.Client()
        self._col = self._db.collection(os.getenv("USAGE_COLLECTION", "llm_usage"))

    def _doc(self, key: str):
        return self._col.document(key.replace(":", "_"))

    def reserve(self, who: Caller) -> Usage:
        u_limit, i_limit = user_limit(), ip_limit()
        track_ip = i_limit > 0 and who.ip != who.client
        client_ref, ip_ref = self._doc(who.client), self._doc(who.ip)

        @self._firestore.transactional
        def run(tx) -> int:
            used = (client_ref.get(transaction=tx).to_dict() or {}).get("count", 0)
            if used >= u_limit:
                raise LimitReached(u_limit, by_ip=False)
            ip_used = (ip_ref.get(transaction=tx).to_dict() or {}).get("count", 0) if track_ip else 0
            if track_ip and ip_used >= i_limit:
                raise LimitReached(i_limit, by_ip=True)
            now = self._firestore.SERVER_TIMESTAMP
            tx.set(client_ref, {"count": used + 1, "updated": now}, merge=True)
            if track_ip:
                tx.set(ip_ref, {"count": ip_used + 1, "updated": now}, merge=True)
            return used

        return Usage(used_before=run(self._db.transaction()), limit=u_limit)

    def release(self, who: Caller) -> None:
        for key in {who.client, who.ip}:
            self._doc(key).set({"count": self._firestore.Increment(-1)}, merge=True)


@lru_cache(maxsize=1)
def store() -> UsageStore:
    kind = os.getenv("USAGE_STORE", "memory").lower()
    if kind == "firestore":
        return FirestoreStore()
    if kind != "memory":
        raise RuntimeError(f"Unknown USAGE_STORE '{kind}' (use memory or firestore).")
    return MemoryStore()
