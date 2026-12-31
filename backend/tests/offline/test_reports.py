"""Readers say what is wrong; nobody asks them who they are."""
import mongomock
import pytest

from healthcheck import reports_report


@pytest.fixture
def event(app_module, run):
    run(app_module.db.events.insert_one({"id": "e1", "published": True, "title": {"de": "Buergbrennen"}, "start_date": "2027-02-14"}))


def _send(client, run, **body):
    return run(client.post("/api/reports", json={"event_id": "e1", "reason": "date", **body}))


def test_a_report_is_kept_without_anything_about_the_sender(app_module, client, run, event):
    assert _send(client, run, note=" 18:00 ", lang="fr").status_code == 201
    kept = run(app_module.db.reports.find_one({}, {"_id": 0}))
    assert set(kept) == {"id", "event_id", "reason", "note", "lang", "event", "status", "created_at"}
    assert (kept["note"], kept["event"]["title"], kept["status"]) == ("18:00", "Buergbrennen", "open")


@pytest.mark.parametrize("body, code", [
    ({"event_id": "nope"}, 404), ({"reason": "hack"}, 422), ({"note": "x" * 501}, 422), ({"lang": "xx"}, 422), ({"event_id": {"$ne": ""}}, 422),
])
def test_what_is_refused(client, run, event, body, code):
    assert _send(client, run, **body).status_code == code


def test_only_the_admin_reads_and_closes(client, run, event, admin_headers):
    _send(client, run)
    assert run(client.get("/api/admin/reports")).status_code in (401, 403)
    row = run(client.get("/api/admin/reports", headers=admin_headers)).json()[0]
    url = f"/api/admin/reports/{row['id']}"
    assert run(client.patch(url, json={"status": "done"})).status_code in (401, 403)
    assert run(client.patch(url, json={"status": "gone"}, headers=admin_headers)).status_code == 422
    assert run(client.patch(url, json={"status": "done"}, headers=admin_headers)).json()["status"] == "done"


def test_the_healthcheck_names_what_waits():
    db = mongomock.MongoClient().db
    db.reports.insert_many([
        {"reason": "over", "note": "abgesagt\nsiehe Seite", "status": "open", "created_at": "2026-12-31T10", "event": {"title": "Fest", "start_date": "2027-01-02"}},
        {"reason": "date", "status": "done", "created_at": "2026-12-30T10"}])
    lines = reports_report(db)
    assert lines[0].endswith("1 offen") and len(lines) == 2
    assert "findet nicht statt: Fest" in lines[1] and "abgesagt siehe Seite" in lines[1]
