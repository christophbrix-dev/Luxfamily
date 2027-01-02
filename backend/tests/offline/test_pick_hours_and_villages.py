"""Hours by the day for the rain list, and the village behind a commune."""
from datetime import date, datetime, timezone

import httpx
import pytest

import pick_hours
import villages
from tests.offline.test_unknown_price_and_age import get

WEEK = """<h3>Opening hours</h3><p>Please check them before your visit in order to be sure.</p>
<li>Saturday 02.01.2027 : 10:00 - 20:00</li><li>Sunday Closed</li><li>Monday 04.01.2027 : 12:15 - 13:45 , 16:00 - 01:00</li><li>Tuesday Closed</li>"""


def test_a_week():
    assert pick_hours.days_on_page(WEEK, date(2027, 1, 2)) == {"2027-01-02": "10:00-20:00", "2027-01-03": "", "2027-01-04": "12:15-13:45,16:00-01:00", "2027-01-05": ""}
    # Nothing about Saturday: unknown, and not closed.
    assert "2027-01-02" not in pick_hours.days_on_page("<li>Sunday Closed</li><li>Monday 04.01.2027 : 10:00 - 12:00</li>", date(2027, 1, 2))


MIGO = """HEURES D'OUVERTURE VACANCES 21.12.-23.12.2026 - 10h00 -18h00 25.12.2026 - FERMÉ 31.12.2026 - 10h00-14h00
01.01.2027 - FERMÉ 02.01.-03.01.2027 - 10h00-18h00 17.12.2026 Heures d’ouverture habituelles Mardi, Mercredi &amp; Jeudi 13h00 - 18h00
Samedi &amp; Dimanche 10h00 - 18h00 En collaboration"""


def test_the_bowling_is_open_longer_than_the_play_area():
    days = pick_hours.read_days("all-in", "<li>Monday 04.01.2027 : 16:00 - 01:00</li><li>Saturday 09.01.2027 : 10:00 - 01:00</li>", date(2027, 1, 4))
    assert (days["2027-01-04"], days["2027-01-09"]) == ("16:00-20:00", "10:00-01:00")
    early = pick_hours.read_days("all-in", "<li>Thursday 31.12.2026 : 10:00 - 17:00</li><li>Monday 04.01.2027 : 10:00 - 12:00, 14:00 - 23:00</li>", date(2026, 12, 31))
    assert (early["2026-12-31"], early["2027-01-04"]) == ("10:00-17:00", "10:00-12:00,14:00-20:00")


def test_migo():
    days = pick_hours.migo_days(MIGO, date(2027, 1, 2))
    assert list(days.values()) == ["10:00-18:00", "10:00-18:00", "", "13:00-18:00", "13:00-18:00", "13:00-18:00", ""]
    assert pick_hours.migo_days(MIGO, date(2026, 12, 31))["2026-12-31"] == "10:00-14:00"
    # Whit Monday: nobody says, so nothing is said.
    assert "2027-05-17" not in pick_hours.migo_days(MIGO, date(2027, 5, 15))
    # Another way of writing it: the usual hours are no answer then.
    odd = pick_hours.migo_days(MIGO.replace("17.12.2026", "05.01.2027 – Fermé"), date(2027, 1, 2))
    assert odd == {"2027-01-02": "10:00-18:00", "2027-01-03": "10:00-18:00"}
    assert pick_hours.migo_days("<p>neue Seite</p>", date(2027, 1, 2)) is None


def test_what_is_over_or_empty_says_nothing():
    assert pick_hours.days_on_page(WEEK, date(2027, 2, 1)) is None
    # Closed on all seven days: so it stood for a pool that was open.
    assert pick_hours.days_on_page("<li>Saturday Closed</li><li>Sunday Closed</li>", date(2027, 1, 2)) is None


def test_read_once_in_half_a_day_and_a_failure_keeps_what_was(app_module, monkeypatch, run, client):
    asked = []

    async def fetch(url, **_):
        asked.append(url)
        if "aquasud" in url:
            raise httpx.ConnectError("down")
        return type("Page", (), {"text": WEEK})
    monkeypatch.setattr(pick_hours, "polite_get", fetch)
    monkeypatch.setattr(pick_hours, "PAGES", {"arkadium": "https://v.lu/arkadium", "aquasud": "https://v.lu/aquasud"})
    now = datetime(2027, 1, 2, 11, tzinfo=timezone.utc)
    run(app_module.db.pick_hours.insert_one({"id": "aquasud", "days": {"2027-01-02": "09:30-19:00"}, "source_url": "x", "read_at": "2027-01-01T00:00:00+00:00"}))
    assert run(pick_hours.read_pick_hours(app_module.db, now)) == {"read": 1, "without": 0, "unread": 1}
    run(pick_hours.read_pick_hours(app_module.db, now))
    assert [u for u in asked if "arkadium" in u] == ["https://v.lu/arkadium"]
    monkeypatch.setattr(app_module, "today_here", lambda: "2027-01-03")
    rows = {row["id"]: row for row in get(client, run, "/api/pick-hours").json()}
    assert set(rows["arkadium"]["days"]) == {"2027-01-02", "2027-01-03", "2027-01-04", "2027-01-05"} and rows["aquasud"]["days"] == {"2027-01-02": "09:30-19:00"}


def answer(**hit):
    return httpx.Client(transport=httpx.MockTransport(lambda request: httpx.Response(200, json={"results": [hit] if hit else []})))


@pytest.mark.parametrize("hit, expected", [
    ({"locality": "Munshausen", "commune": "Clervaux", "street": "Duerefstrooss", "distance": 20.8}, {"village": "Munshausen", "near_street": "Duerefstrooss"}),
    ({"locality": "Knaphoscheid", "commune": "Wiltz", "street": "X", "distance": 600}, {}),
    ({"locality": "Marnach", "commune": "Clervaux", "street": "X", "distance": 600}, {"village": "Marnach", "near_street": ""}),
    ({"locality": "Marnach", "commune": "Clervaux", "street": "X", "distance": 4000}, {}), ({}, {}),
])
def test_the_village(hit, expected):
    assert villages.village_at(50.03, 6.04, "Clervaux", answer(**hit)) == expected


def test_nobody_answers():
    down = httpx.Client(transport=httpx.MockTransport(lambda request: httpx.Response(503)))
    assert villages.village_at(50.03, 6.04, "Clervaux", down) is None


class TestPlaces:
    def seed(self, app_module, run):
        for n, (name, village) in enumerate((("Réidener Schwämm", "Redange"), ("Spielplatz, Wiltz", "Erpeldange"), ("Zoo (klein)", ""))):
            run(app_module.db.places.insert_one({"id": f"osm:node/{n}", "name": name, "village": village, "commune": "Wiltz", "kind": "playground", "group": "play",
                                                 "family_score": 50, "lat": 49.96 + n / 1000, "lng": 5.93, "source_ref": "https://osm.org/1"}))

    def test_search(self, app_module, run, client):
        self.seed(app_module, run)

        async def ask(*questions):
            async with client as c:
                return [[p["name"] for p in (await c.get("/api/places", params=q)).json()] for q in questions]
        near = {"near_lat": 49.96, "near_lng": 5.93, "radius_km": 50}
        assert run(ask({"q": "reidener"}, {"q": "erpeld"}, {"q": "zoo ("}, {"q": "(.*)"}, {"q": "erpeld", **near})) == [
            # With a position as well, which brings an $or of its own.
            ["Réidener Schwämm"], ["Spielplatz, Wiltz"], ["Zoo (klein)"], [], ["Spielplatz, Wiltz"]]

    def test_a_place_can_be_reported(self, app_module, run, client):
        self.seed(app_module, run)

        async def send(what):
            async with client as c:
                return (await c.post("/api/reports", json={"event_id": what, "reason": "hours"})).status_code
        assert run(send("osm:node/1")) == 201
        assert run(app_module.db.reports.find_one({}))["event"]["title"] == "Spielplatz, Wiltz"


def test_the_old_village_goes_when_only_the_commune_is_known(monkeypatch):
    import mongomock
    db = mongomock.MongoClient().x
    db.events.insert_many([{"_id": n, "village": "Marnach", "village_of": "1,1", "geocode_precision": p} for n, p in enumerate(("locality", "address"))])
    monkeypatch.setattr(villages, "village_at", lambda *_: None)
    assert villages.name_villages(db) == (0, 0)
    assert [e["village"] for e in db.events.find().sort("_id", 1)] == ["", "Marnach"]
