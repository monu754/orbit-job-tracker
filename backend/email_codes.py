"""Short-lived email challenges for Orbit's single-worker server."""

import logging
import os
import re
import secrets
import threading
import time
from collections import deque
from dataclasses import dataclass

import httpx
from fastapi import HTTPException

log = logging.getLogger("uvicorn.error")
INVALID = "Invalid or expired code. Try again or request a new code."
UNAVAILABLE = "Email verification is unavailable. Please try again later."


@dataclass
class Challenge:
    ticket: str
    purpose: str
    issued: float
    attempts: int = 0
    ready: bool = False


_lock = threading.Lock()
_pending: dict[str, Challenge] = {}
_sends = deque()


def configured():
    return os.getenv("ORBIT_AUTH_URL", "").startswith("https://")


def reserve(email, purpose, host):
    now = time.monotonic()
    with _lock:
        while _sends and _sends[0][0] <= now - 300:
            _sends.popleft()
        for key, entry in list(_pending.items()):
            if entry.issued <= now - 300:
                del _pending[key]
        if any(addr == email and t > now - 60 for t, addr, _ in _sends):
            raise HTTPException(429, "Wait a minute before requesting another code.")
        if len(_sends) >= 100 or sum(ip == host for _, _, ip in _sends) >= 10:
            raise HTTPException(429, "Too many requests. Try again in five minutes.")
        _sends.append((now, email, host))
        entry = Challenge(secrets.token_urlsafe(32), purpose, now)
        _pending[email] = entry
        return entry


def client():
    return httpx.Client(
        base_url=os.environ["ORBIT_AUTH_URL"].rstrip("/") + "/",
        headers={"Origin": os.environ["ORIGINS"].split(",")[0]},
        timeout=12,
    )


def deliver(email, entry):
    # Never log addresses, provider payloads, session tokens or codes.
    try:
        with client() as api:
            res = api.post("email-otp/send-verification-otp",
                           json={"email": email, "type": "sign-in"})
            if res.is_success and res.json().get("success") is True:
                with _lock:
                    entry.ready = True
                log.info("Orbit %s code accepted by email provider", entry.purpose)
                return
            log.warning("Orbit email provider declined request (HTTP %d)", res.status_code)
    except (httpx.HTTPError, ValueError, AttributeError):
        log.warning("Orbit email provider unavailable")


def verify_identity(email, code):
    # Consume the OTP. The temporary provider session never goes to the browser.
    try:
        with client() as api:
            res = api.post("sign-in/email-otp", json={"email": email, "otp": code})
            if res.status_code in (400, 401, 403, 422):
                return False
            res.raise_for_status()
            user = res.json()["user"]
            if api.cookies:
                try:
                    api.post("sign-out", json={})
                except httpx.HTTPError:
                    log.warning("Temporary provider session cleanup unavailable")
            return user.get("emailVerified") is True and user.get("email", "").lower() == email
    except (httpx.HTTPError, ValueError, AttributeError, KeyError, TypeError):
        raise HTTPException(503, UNAVAILABLE) from None


def consume(email, purpose, ticket, code):
    if not configured():
        raise HTTPException(503, UNAVAILABLE)
    with _lock:
        entry = _pending.get(email)
        if (not entry or entry.purpose != purpose or entry.ticket != ticket
                or not entry.ready or entry.attempts >= 5
                or time.monotonic() >= entry.issued + 300
                or not re.fullmatch(r"[0-9]{6}", code)):
            raise HTTPException(400, INVALID)
        entry.attempts += 1
        entry.ready = False
    ok = False
    try:
        ok = verify_identity(email, code)
    finally:
        with _lock:
            ok = ok and _pending.get(email) is entry
            if ok:
                del _pending[email]
            else:
                entry.ready = True
    if not ok or time.monotonic() >= entry.issued + 300:
        raise HTTPException(400, INVALID)
