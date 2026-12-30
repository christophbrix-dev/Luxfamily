"""Bank holidays, boarding houses and the wrong canton: only what was found."""
import unicodedata

import mongomock
import pytest

from fix_wrong_entries import apply_plan, event_change, place_change
from event_places import Venue
from importers import _build_event_doc, _extract_open_graph_event, is_bare_holiday, is_not_an_event, is_notice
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


@pytest.mark.parametrize("title", [
    "Déchets encombrants – Sperrmüll", "Déchets électriques – Elektroschrott", "Biooffäll – Biodéchets", "Reschtoffäll – Déchets ménagers",
    "Valorlux", "Asammele vun de Chrëschtbeemercher | Collecte des sapins de Noël", "Amicale Carpe Vitam – Beemercher asammelen",
    "Fermeture ECO-CENTER – 31.12.2026", "Fermeture de fin d’année", "Fermeture exceptionnelle des services communaux (après-midi)",
    "Late Night Bus pour la nuit du 31 décembre 2026 au 1er janvier 2027", "Silvester / Late Night Bus",
    "Conseil communal – Séance publique", "Generalversammlung", "Assemblée générale – Harmonie Clemency",
    "Versammlung für die lokalen Vereine", unicodedata.normalize("NFD", "Déchets ménagers"),
])
def test_a_notice_is_no_event(title):
    assert is_notice(title)


@pytest.mark.parametrize("title", [
    "Upcycling-Atelier: aus Offall gëtt Konscht", "Grouss Botz – Ëmweltkommissioun", "Fermeture du festival: grand concert",
    "Bal mat Late Night Bus", "Conseil communal des enfants", "Generalversammlung mat Concert", "Silvester 2026", "Een Tour duerch d’Natur",
    "Chrëschtbeemverbrennen", "Repair Café",
])
def test_and_these_are(title):
    assert not is_notice(title)


def test_the_zoos_programmes_for_classes_and_its_news_page():
    assert is_notice("Programm Zooschule Sommersaison - C1", "https://www.parc-merveilleux.lu/zooschule/programm-c1")
    assert is_not_an_event("Veranstaltungen | Parc Merveilleux Bettembourg")
    assert not is_not_an_event("Een Tour duerch d’Natur | Balades nature")


def test_the_stored_ones_are_hidden_and_the_course_is_named():
    def stored(title, text="", **over):
        return {"title": {"de": title}, "description": {"de": text or title}, "external_id": "https://x.lu/1", "price_source": "event", **over}
    assert event_change(stored("Valorlux"))["published"] is False
    assert event_change(stored("Yoga", "Ruhe. Tarif: Montant du cous 135€", price_adult=135.0)) == {"price_source": "course"}
    assert event_change(stored("Theater", "Tarif: Plein Tarif 26€", price_adult=26.0)) is None


@pytest.mark.parametrize("tariff, amount, course", [
    ("Montant du cours 81€", 81.0, True), ("Montant 135€", 135.0, True), ("Beitrag 150€", 150.0, True),
    ("Montant 55€", 55.0, False), ("Plein Tarif 135€", 135.0, False), ("Prix 50€", 50.0, False), ("Montant du cours", None, False),
])
def test_the_price_of_a_course(tariff, amount, course):
    assert is_course_price(tariff, amount) is course
    assert (read_tariff(tariff).source == "course") is course


def test_the_day_an_article_was_written_is_not_the_day_it_happens():
    html = '<meta property="og:title" content="Late Bus"><meta property="article:published_time" content="2026-12-30T08:00:00">'
    assert _extract_open_graph_event(html, page_url="https://x.lu/actualites/late") is None
