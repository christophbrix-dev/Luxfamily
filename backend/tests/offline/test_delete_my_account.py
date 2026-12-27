"""Deleting an account deletes it, and a refusal leaves everything as it was."""


def _with_session(app_module, run, email):
    async def seed():
        await app_module.db.users.insert_one({"id": "u-del", "email": email, "role": "user"})
        await app_module.db.user_sessions.insert_one({"user_id": "u-del", "session_token": "x"})

    run(seed())
    return {"Authorization": "Bearer " + app_module.create_access_token("u-del", "user")}


def _left(app_module, run):
    async def count():
        return (await app_module.db.users.count_documents({"id": "u-del"}),
                await app_module.db.user_sessions.count_documents({"user_id": "u-del"}))

    return run(count())


def test_the_account_and_its_sessions_are_gone(app_module, client, run):
    headers = _with_session(app_module, run, "parent@example.com")
    assert run(client.delete("/api/auth/me", headers=headers)).status_code == 204
    assert _left(app_module, run) == (0, 0)


def test_a_refused_deletion_changes_nothing(app_module, client, run, monkeypatch):
    """The app tells the reader that nothing was deleted, so nothing may be."""
    monkeypatch.setattr(app_module, "ADMIN_EMAIL", "chief@example.com")
    headers = _with_session(app_module, run, "chief@example.com")
    assert run(client.delete("/api/auth/me", headers=headers)).status_code == 400
    assert _left(app_module, run) == (1, 1)
