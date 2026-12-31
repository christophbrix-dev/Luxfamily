"""Bank holidays, boarding houses and the wrong canton: only what was found."""
import unicodedata

import mongomock
import pytest

from fix_wrong_entries import apply_plan, event_change, place_change
from duplicates import without_duplicates
from event_places import Venue
from importers import _build_event_doc, _extract_open_graph_event, is_bare_holiday
from price_hints import is_course_price, read_tariff


@pytest.mark.parametrize("title, text, bare", [
    ("Neijoerschdag / Nouvel An", "", True),
    ("Nationalfeierdag / Fête Nationale", "Nationalfeierdag / Fête Nationale", True),
    ("Chrëschtdag", "", True),
    ("Éischte Mee / Premier Mai", "", True),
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


def test_the_price_of_a_stored_course_is_named():
    def stored(text, price):
        return {"title": {"de": "Yoga"}, "description": {"de": text}, "external_id": "https://x.lu/1", "price_source": "event", "price_adult": price}
    assert event_change(stored("Ruhe. Tarif: Montant du cous 135€", 135.0)) == {"price_source": "course"}
    assert event_change(stored("Tarif: Plein Tarif 26€", 26.0)) is None


@pytest.mark.parametrize("tariff, amount, course", [
    ("Montant du cours 81€", 81.0, True), ("Montant 135€", 135.0, False), ("Plein Tarif 135€", 135.0, False),
    ("Tarif du cours 12€ par séance", 12.0, False), ("Prix du cours d'essai 10€", 10.0, False), ("Montant du cours", None, False),
])
def test_the_price_of_a_course(tariff, amount, course):
    assert is_course_price(tariff, amount) is course
    assert (read_tariff(tariff).source == "course") is course


@pytest.mark.parametrize("extra, day", [
    ("", None), ('<time datetime="2026-12-30T08:00:00">30.12.</time>', None),
    ("<p>Publié le 30 décembre 2026</p>", None), ('<time datetime="2027-01-20T19:00:00">x</time>', "2027-01-20"),
])
def test_the_day_an_article_was_written_is_not_the_day_it_happens(extra, day):
    html = ('<meta property="og:title" content="Late Bus">'
            '<meta property="article:published_time" content="2026-12-30T08:00:00">' + extra)
    found = _extract_open_graph_event(html, page_url="https://x.lu/actualites/late")
    assert (found or {}).get("startDate") == day


def test_a_sauna_and_a_schools_pool_are_no_place_to_swim():
    assert place_change({"kind": "swimming", "name": "Sentosa", "tags_raw": {"leisure": "sauna"}})["hidden"]
    assert place_change({"kind": "swimming", "name": "Piscine scolaire Harlange", "tags_raw": {"leisure": "swimming_pool"}})["hidden"]
    assert place_change({"kind": "swimming", "name": "Réidener Schwämm", "tags_raw": {"leisure": "swimming_pool"}}) is None


def test_hours_their_own_page_contradicts():
    assert place_change({"id": "osm:node/6321752112", "kind": "playground"}) == {"opening_hours": "Tu-Th 13:00-18:00; Sa-Su 10:00-18:00"}
    assert place_change({"id": "osm:way/460959054", "kind": "swimming", "name": "Piko"}) == {"opening_hours": ""}


def test_the_canton_is_the_towns_and_one_hour_is_a_beginning():
    doc = {"title": {"de": "Kurs"}, "town": "Heffingen", "canton": "Echternach", "time": "20:00 - 20:00"}
    assert event_change(doc) == {"canton": "Mersch", "time": "20:00"}
    assert event_change({"title": {"de": "Kurs"}, "town": "Kirchberg", "canton": "Luxembourg", "time": "20:00 - 22:00"}) is None
    source = {"id": "g", "name": "Geo-Expo (Musée)", "canton_default": "Echternach", "category_default": ["Workshops"]}
    made = _build_event_doc(source=source, external_id="x", title="Kurs", description="", start_date="2099-01-01", end_date=None,
                            time_str="20:00 - 20:00", town="Heffingen", lat=49.7, lng=6.2)
    assert (made["canton"], made["time"]) == ("Mersch", "20:00")


def test_one_evening_two_communes_announce():
    def row(i, town, **over):
        return {"id": i, "title": {"de": "Sauna-Event: Carnaval"}, "start_date": "2027-02-26", "time": "18:00 - 23:00", "town": town,
                "venue": "Réidener Schwämm", "venue_address": "2, rue du Stade, Redange", "source_id": i, "external_id": f"https://{town}.lu/e", **over}
    assert len(without_duplicates([row("a", "ell"), row("b", "wal")])) == 1
    assert len(without_duplicates([row("a", "ell"), row("b", "wal", venue="Kierch")])) == 2
    assert len(without_duplicates([row("a", "ell", time=""), row("b", "wal", time="")])) == 2
    assert len(without_duplicates([row("a", "contern", venue="Festhal", venue_address=""), row("b", "mamer", venue="Festhal", venue_address="")])) == 2
    assert len(without_duplicates([row("a", "mamer", venue="Festhal", venue_address=""), row("b", "mamer", venue="Festhal")])) == 1


def test_a_village_named_like_a_commune_elsewhere():
    assert event_change({"title": {"de": "X"}, "town": "Fischbach", "canton": "Clervaux"}) is None
    assert event_change({"title": {"de": "X"}, "town": "Fischbach", "canton": "Luxembourg"}) == {"canton": "Mersch"}
