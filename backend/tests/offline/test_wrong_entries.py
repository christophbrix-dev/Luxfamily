"""Bank holidays, boarding houses and the wrong canton: only what was found."""
import unicodedata

import mongomock
import pytest

from fix_wrong_entries import apply_plan, event_change, place_change
from event_places import Venue
from importers import _build_event_doc, is_bare_holiday


@pytest.mark.parametrize("title, text, bare", [
    ("Neijoerschdag / Nouvel An", "", True),
    ("Nationalfeierdag / Fête Nationale", "Nationalfeierdag / Fête Nationale", True),
    ("Chrëschtdag", "", True),
    (unicodedata.normalize("NFD", "Chrëschtdag / Noël"), "", True),
    ("Jour de l’An", "", True),
    ("Nationalfeierdag / Fête Nationale", "Cortège um 10 Auer, duerno Concert vun der Musek.", False),
    ("Neijoerschconcert / Concert de Nouvel An", "", False),
    ("Virowend vun Nationalfeierdag", "", False),
    ("Pot de Nouvel An", "", False),
])
def test_a_holiday_alone_is_no_event(title, text, bare):
    assert is_bare_holiday(title, text) is bare


def test_the_importer_does_not_take_it():
    source = {"id": "b", "name": "Beaufort (Gemeng) — Events", "canton_default": "Echternach", "category_default": ["Culture"]}
    common = dict(source=source, external_id="x", start_date="2099-01-01", end_date=None, time_str="",
                  town="Beaufort", lat=49.8, lng=6.2)
    assert _build_event_doc(title="Neijoerschdag / Nouvel An", description="", **common) is None
    assert _build_event_doc(title="Neijoerschconcert", description="", **common) is not None
    # A time or a place is somebody having planned something.
    assert _build_event_doc(title="Nationalfeierdag", description="", **{**common, "time_str": "10:00"}) is not None
    assert _build_event_doc(title="Nationalfeierdag", description="", venue=Venue("Centre culturel"), **common) is not None


def test_the_stored_holiday_is_found_as_the_importer_wrote_it():
    name = "Neijoerschdag / Nouvel An"
    stored = {"title": {"de": name}, "description": {"de": name, "fr": name, "en": name}, "time": "", "venue": None}
    assert event_change(stored)["published"] is False
    assert event_change({**stored, "time": "10:00"}) is None
    assert event_change({**stored, "description": {"de": name, "fr": "Cortège à dix heures"}}) is None


def test_what_is_changed_and_what_is_not():
    assert place_change({"tags_raw": {"amenity": "animal_boarding"}})["hidden"] is True
    assert place_change({"tags_raw": {"amenity": "animal_boarding", "shop": "farm"}}) is None
    assert event_change({"title": {"de": "Concert"}, "external_id": "https://x.lu/1"}) is None


def test_an_entry_that_changed_since_is_skipped():
    db = mongomock.MongoClient().db
    db.events.insert_many([{"id": "a", "canton": "Echternach"}, {"id": "b", "canton": "Mersch"}])
    plan = [{"collection": "events", "id": i, "old": {"canton": "Echternach"}, "new": {"canton": "Mersch"}} for i in "ab"]
    assert apply_plan(db, plan) == (1, 1)
    assert db.events.find_one({"id": "a"})["wrong_before"] == {"canton": "Echternach"}


def test_a_hidden_place_is_in_no_list(app_module, client, run):
    for i, hidden in (("cats", True), ("farm", False)):
        run(app_module.db.places.insert_one({"id": i, "name": i, "kind": "farm", "group": "animals", "family_score": 80,
                                             "lat": 49.6, "lng": 6.1, **({"hidden": True} if hidden else {})}))

    async def ask():
        async with client as c:
            return [await c.get(u) for u in ("/api/places", "/api/places?near_lat=49.6&near_lng=6.1&radius_km=5")]

    for answer in run(ask()):
        assert [p["id"] for p in answer.json()] == ["farm"]
