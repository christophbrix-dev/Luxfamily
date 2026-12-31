"""Signing in with Google, with nobody in between.

It used to go through the service of the app builder this project started
with, which saw the name and address of everybody who signed in. Now:

1. The app asks this server to begin. It gets Google's address to open, and a
   key that stays in the app.
2. Google sends the reader back here with a code, which this server exchanges
   for their identity. No browser and no phone ever sees that exchange.
3. The reader is sent on to the app with a one-time code. Only the app that
   began can redeem it: it needs the key from step 1.
"""
from __future__ import annotations

import base64
import binascii
import hashlib
import json
import time
from dataclasses import dataclass
from typing import Any, Dict, Iterable, Optional
from urllib.parse import quote, urlencode, urlsplit

import httpx

AUTHORIZE = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN = "https://oauth2.googleapis.com/token"
ISSUERS = {"https://accounts.google.com", "accounts.google.com"}
# As in frontend/app.json.
APP_SCHEME = "frontend"
_HERE = {"localhost", "127.0.0.1"}


class LoginRefused(Exception):
    """Not signed in. The text is for the log and names no person."""


@dataclass(frozen=True)
class Identity:
    sub: str
    email: str
    name: str


def hashed(secret: str) -> str:
    """What the database keeps of a one-time secret."""
    return hashlib.sha256(secret.encode()).hexdigest()


def may_return_to(url: str, origins: Iterable[str]) -> bool:
    """Whether a reader may be sent there: our app, our web pages, this machine."""
    try:
        parts = urlsplit(url)
        host = parts.hostname
        parts.port  # raises on nonsense
    except ValueError:
        return False
    if any(c.isspace() or c == "\\" or not c.isprintable() for c in url) or "@" in parts.netloc:
        return False
    if parts.scheme == APP_SCHEME:
        return True
    if parts.scheme == "http" and host in _HERE:
        return True
    return parts.scheme == "https" and f"{parts.scheme}://{parts.netloc}" in set(origins)


def authorize_url(client_id: str, redirect_uri: str, state: str, nonce: str, verifier: str) -> str:
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    return f"{AUTHORIZE}?" + urlencode({
        "client_id": client_id, "redirect_uri": redirect_uri, "response_type": "code",
        # Name and address, nothing else of the account.
        "scope": "openid email profile", "state": state, "nonce": nonce,
        "code_challenge": challenge, "code_challenge_method": "S256",
        # A family shares a tablet: ask which account.
        "prompt": "select_account",
    })


def with_answer(return_to: str, name: str, value: str) -> str:
    """The app's address with the answer. On the web behind a #, which is sent to no server."""
    base = return_to.split("#")[0]
    if urlsplit(base).scheme == APP_SCHEME:
        return f"{base}{'&' if '?' in base else '?'}{name}={quote(value, safe='')}"
    return f"{base}#{name}={quote(value, safe='')}"


def read_identity(id_token: str, client_id: str, nonce: str, now: Optional[float] = None) -> Identity:
    """Who it is. The token came straight from Google over TLS, which is what
    vouches for it (OpenID Connect Core, 3.1.3.7); every claim is still checked."""
    try:
        body = id_token.split(".")[1]
        claims: Dict[str, Any] = json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)))
        fresh = float(claims["exp"]) > (time.time() if now is None else now)
    except (IndexError, KeyError, TypeError, ValueError, AttributeError, binascii.Error) as exc:
        raise LoginRefused("unreadable identity") from exc
    if claims.get("iss") not in ISSUERS or claims.get("aud") != client_id:
        raise LoginRefused("identity for somebody else")
    if not fresh:
        raise LoginRefused("identity expired")
    if not nonce or claims.get("nonce") != nonce:
        raise LoginRefused("identity from another sign-in")
    email = str(claims.get("email") or "").strip().lower()
    if not claims.get("sub") or not email or claims.get("email_verified") is not True:
        raise LoginRefused("address not verified")
    return Identity(str(claims["sub"]), email, str(claims.get("name") or "")[:100])


async def fetch_identity(code: str, verifier: str, nonce: str, *, client_id: str, client_secret: str, redirect_uri: str) -> Identity:
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            answer = await client.post(TOKEN, data={
                "code": code, "client_id": client_id, "client_secret": client_secret,
                "redirect_uri": redirect_uri, "grant_type": "authorization_code", "code_verifier": verifier,
            })
        if answer.status_code != 200:
            # Google's word for it ("invalid_client") helps; the rest stays out of the log.
            try:
                why = str(answer.json().get("error"))[:40]
            except (ValueError, AttributeError):
                why = "no reason given"
            raise LoginRefused(f"Google answered {answer.status_code}: {why}")
        token = answer.json().get("id_token")
    except (httpx.HTTPError, ValueError, AttributeError) as exc:
        raise LoginRefused(f"Google not reached ({type(exc).__name__})") from exc
    return read_identity(token or "", client_id, nonce)
