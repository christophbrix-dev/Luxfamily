"""Signing in with Google, the whole way, with a Google that never leaves this file."""
import base64
import json
import time
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qs, urlsplit

import pytest

import google_login as g

ORIGINS = ["https://watelo.example", "*", ""]


def _token(**over):
    claims = {"iss": "https://accounts.google.com", "aud": "offline-client", "exp": time.time() + 600, "nonce": "n",
              "sub": "42", "email": "Mia@Example.com", "email_verified": True, "name": "Mia", **over}
    return "x." + base64.urlsafe_b64encode(json.dumps(claims).encode()).rstrip(b"=").decode() + ".y"


@pytest.mark.parametrize("url, ok", [
    ("frontend://", True), ("frontend:///", True), ("http://localhost:8081/", True), ("http://127.0.0.1:8081/", True),
    ("https://watelo.example/", True), ("https://evil.example/", False), ("http://watelo.example/", False),
    ("https://watelo.example.evil.example/", False), ("https://watelo.example@evil.example/", False), ("http://localhost@evil.example/", False),
    ("http://localhost.evil.example/", False), ("javascript:alert(1)", False), ("//evil.example", False), ("*", False), ("", False),
    ("http://localhost:abc/", False), ("https://watelo.example\\@evil.example/", False), ("http://localhost/\r\nX: y", False),
])
def test_where_a_reader_may_be_sent(url, ok):
    assert g.may_return_to(url, ORIGINS) is ok


def test_a_good_identity():
    assert g.read_identity(_token(), "offline-client", "n") == g.Identity("42", "mia@example.com", "Mia")


@pytest.mark.parametrize("token", [
    _token(aud="somebody-else"), _token(iss="https://evil.example"), _token(exp=time.time() - 1), _token(nonce="other"), _token(nonce=None),
    _token(email_verified=False), _token(email_verified="false"), _token(email_verified=None), _token(email=""), _token(sub=""), _token(exp=None),
    "", "a", "a.b.c", "a.bnVsbA.c", "a.W10.c",
])
def test_an_identity_that_is_none(token):
    with pytest.raises(g.LoginRefused):
        g.read_identity(token, "offline-client", "n")


def test_the_answer_goes_behind_the_hash_on_the_web():
    assert g.with_answer("http://localhost:8081/", "session_id", "a&b") == "http://localhost:8081/#session_id=a%26b"
    assert g.with_answer("frontend://", "session_id", "ab") == "frontend://?session_id=ab"


@pytest.fixture
def google(monkeypatch):
    """Google's side: remembers what it was asked and says who it is."""
    seen = {"email": "mia@example.com", "sub": "42"}

    async def fetch(code, verifier, nonce, **kw):
        seen.update(code=code, verifier=verifier, nonce=nonce, **kw)
        if code == "bad":
            raise g.LoginRefused("Google answered 400")
        return g.Identity(seen["sub"], seen["email"], "Mia")

    monkeypatch.setattr(g, "fetch_identity", fetch)
    return seen


def _begin(client, run, return_to="http://localhost:8081/"):
    body = run(client.post("/api/auth/google/start", json={"return_to": return_to})).json()
    query = {k: v[0] for k, v in parse_qs(urlsplit(body["url"]).query).items()}
    return body["key"], query


def _callback(client, run, **params):
    return run(client.get("/api/auth/google/callback", params=params))


def _sign_in(client, run):
    key, query = _begin(client, run)
    there = _callback(client, run, state=query["state"], code="c").headers["location"]
    return key, there.split("#session_id=")[1]


def _redeem(client, run, session_id, key):
    return run(client.post("/api/auth/session", json={"session_id": session_id, "key": key}))


def test_the_whole_way(app_module, client, run, google):
    key, query = _begin(client, run)
    assert (query["client_id"], query["scope"], query["code_challenge_method"]) == ("offline-client", "openid email profile", "S256")
    answer = _callback(client, run, state=query["state"], code="c")
    assert answer.status_code == 303 and answer.headers["cache-control"] == "no-store"
    assert google["nonce"] == query["nonce"]
    session_id = answer.headers["location"].split("#session_id=")[1]
    res = _redeem(client, run, session_id, key)
    assert res.status_code == 200
    assert res.json()["user"] == {"id": res.json()["user"]["id"], "email": "mia@example.com", "name": "Mia", "role": "user"}
    headers = {"Authorization": f"Bearer {res.json()['session_token']}"}
    assert run(client.get("/api/auth/me", headers=headers)).json()["email"] == "mia@example.com"
    # Once only, and nothing of the way is left behind.
    assert _redeem(client, run, session_id, key).status_code == 401
    assert _callback(client, run, state=query["state"], code="c").status_code == 400
    assert run(app_module.db.google_logins.count_documents({})) == 0
    # A second visit is the same reader, and deleting takes everything.
    key, session_id = _sign_in(client, run)
    assert _redeem(client, run, session_id, key).json()["user"]["id"] == res.json()["user"]["id"]
    assert run(client.delete("/api/auth/me", headers=headers)).status_code == 204
    assert run(app_module.db.users.count_documents({"email": "mia@example.com"})) == 0
    assert run(client.get("/api/auth/me", headers=headers)).status_code == 401


def test_a_stolen_code_is_worth_nothing(client, run, google):
    _, session_id = _sign_in(client, run)
    other_key, _ = _begin(client, run)
    assert _redeem(client, run, session_id, other_key).status_code == 401


def test_too_late(app_module, client, run, google):
    key, session_id = _sign_in(client, run)
    run(app_module.db.google_logins.update_many({}, {"$set": {"expires_at": datetime.now(timezone.utc) - timedelta(seconds=1)}}))
    assert _redeem(client, run, session_id, key).status_code == 401


def test_cancelled_failed_or_unknown(client, run, google):
    _, query = _begin(client, run)
    assert _callback(client, run, state=query["state"], error="access_denied").headers["location"].endswith("#login_error=cancelled")
    for bad in ({"code": "bad"}, {}):
        _, query = _begin(client, run, "frontend://")
        assert _callback(client, run, state=query["state"], **bad).headers["location"] == "frontend://?login_error=failed"
    assert _callback(client, run, state="nobody", code="c").status_code == 400
    assert run(client.post("/api/auth/google/start", json={"return_to": "https://evil.example/"})).status_code == 400


def test_the_admin_account_is_not_opened_by_google(app_module, client, run, google, admin_headers):
    for email in ("a@example.com", app_module.ADMIN_EMAIL.lower()):
        google["email"] = email
        key, session_id = _sign_in(client, run)
        assert _redeem(client, run, session_id, key).status_code == 403
    assert run(app_module.db.user_sessions.count_documents({})) == 0


def test_an_address_that_changed_hands(client, run, google):
    key, session_id = _sign_in(client, run)
    _redeem(client, run, session_id, key)
    google["sub"] = "43"
    key, session_id = _sign_in(client, run)
    assert _redeem(client, run, session_id, key).status_code == 409


def test_what_google_is_asked(run, monkeypatch):
    sent = {}

    class Client:
        def __init__(self, **_): pass
        async def __aenter__(self): return self
        async def __aexit__(self, *_): return False

        async def post(self, url, data):
            sent.update(data, url=url)
            return g.httpx.Response(200 if data["code"] == "c" else 400, json={"id_token": _token(), "error": "invalid_grant"})

    monkeypatch.setattr(g.httpx, "AsyncClient", Client)
    ask = {"client_id": "offline-client", "client_secret": "s", "redirect_uri": "http://localhost:8001/x"}
    assert run(g.fetch_identity("c", "v", "n", **ask)).sub == "42"
    assert (sent["url"], sent["code_verifier"], sent["grant_type"]) == (g.TOKEN, "v", "authorization_code")
    with pytest.raises(g.LoginRefused, match="400: invalid_grant"):
        run(g.fetch_identity("d", "v", "n", **ask))
