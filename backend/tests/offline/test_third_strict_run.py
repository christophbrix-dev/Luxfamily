"""What the third strict test of 2 January 2027 found."""
from datetime import date

import pytest

import eltereforum
import importers
import pick_hours
from agenda_pages import french_page
from categorise import categorise
from fix_wrong_entries import place_change
from readable import readable
from tests.offline.test_agenda_pages import CLERVAUX

DE = "https://www.clervaux.lu/de/agenda/ficheevenement/2099-01-09/konzert-2099-01-09"
FR = "https://www.clervaux.lu/fr/agenda/ficheevenement/2099-01-09/concert-2099-01-09"


def test_open_every_day_by_their_own_page():
    page = "<p>The indoor playground is open daily from 10:00 AM - 8:00 PM.</p>"
    days = pick_hours.read_days("fuussekaul", page, date(2027, 4, 29))
    assert days["2027-04-29"] == "10:00-20:00" and "2027-05-01" not in days
    assert all(day not in pick_hours.daily(page, date.fromisoformat(day)) for day in ("2027-03-28", "2027-05-16", "2027-12-24", "2027-12-29"))
    assert pick_hours.read_days("fuussekaul", page + "<p>open daily from 11:00 AM - 6:00 PM</p>", date(2027, 4, 29)) is None
    assert pick_hours.read_days("fuussekaul", "<p>closed for works</p>", date(2027, 4, 29)) is None


@pytest.mark.parametrize("title, groups, ages", [
    ("Brunch (0-9 monate)", ["0-4"], (0, 0)), ("Bébés (0-12 mois)", ["0-4"], (0, 1)), ("Brunch (0-9 monate)", [], None)])
def test_months_in_the_title_count(monkeypatch, title, groups, ages):
    monkeypatch.setattr(eltereforum, "_AGES", {"0-4": (0, 4)})
    assert eltereforum._ages({"title": title, "audience": groups}) == ages


def test_the_french_page_is_the_one_the_page_names():
    def link(url):
        return f'<link rel="alternate" hreflang="fr" href="{url}">'
    assert french_page(link(FR), DE) == FR
    assert french_page(link("https://elsewhere.lu/fr/agenda/x/2099-01-09/concert"), DE) is None
    assert french_page(link(FR.replace("2099-01-09", "2099-01-10")), DE) is None
    assert french_page("<p>nix</p>", DE) is None


PROSE = ("Venez écouter le concert de la nouvelle année avec les enfants et la famille, dans la grande salle du village, "
         "et restez avec nous pour une boisson et un petit repas après la musique.")


def _french(monkeypatch, run, doc, page):
    async def fetch(url, timeout=30.0):
        return f'<link rel="alternate" hreflang="fr" href="{FR}">' if url == DE else page
    monkeypatch.setattr(importers, "_fetch_text", fetch)
    return run(importers.french_words({"external_id": DE, "start_date": "2099-01-09", **doc}))


def _page(title, text):
    return (f'<h1 id="icsTitle">{title}</h1><div class="wrapper-desc"><p><strong>Date et heure :</strong> 9 janvier 2099</p></div>'
            f'<div class="wrapper-desc"><p>{text}</p></div>')


def test_french_words_and_nothing_somebody_corrected(monkeypatch, run):
    same = {"title": {"de": "Konzert", "fr": "Konzert"}, "description": {"de": "Ein Konzert.", "fr": "Ein Konzert."}}
    new = _french(monkeypatch, run, same, _page("Concert annuel", PROSE))
    assert new["title.fr"] == "Concert annuel" and new["description.fr"].startswith("Venez") and len(new["short.fr"]) <= 120
    mended = {"title": {"de": "Konzert", "fr": "Grand concert"}, "description": {"de": "Ein Konzert.", "fr": "Un concert."}}
    assert _french(monkeypatch, run, mended, _page("Concert annuel", PROSE)) == {}
    # Wiltz often has the German text on the French page as well.
    assert _french(monkeypatch, run, same, _page("Konzert", "Ein Konzert.")) == {}


def test_the_importer_asks_for_the_french_page_once(app_module, run, monkeypatch):
    asked = []
    listing = f'<a href="{DE.replace("https://www.clervaux.lu", "")}">x</a>'

    async def fetch(url, timeout=30.0):
        asked.append(url)
        if url.endswith("/agenda"):
            return listing
        return _page("Concert annuel", PROSE) if url == FR else CLERVAUX + f'<link rel="alternate" hreflang="fr" href="{FR}">'
    monkeypatch.setattr(importers, "_fetch_text", fetch)
    source = {"id": "c", "name": "Clervaux", "kind": "agenda", "url": "https://www.clervaux.lu/de/agenda",
              "town_default": "Clervaux", "canton_default": "Clervaux", "category_default": ["Culture"]}
    for _ in range(2):
        run(importers._import_agenda(source, app_module.db))
    stored = run(app_module.db.events.find_one({"source_id": "c"}))
    assert stored["title"]["fr"] == "Concert annuel" and stored["title"]["de"] != "Concert annuel"
    assert asked.count(FR) == 1


@pytest.mark.parametrize("text, french", [
    ("Réveil musculaire • Étirements des chaînes musculaires • Relaxation (10 min.)", True),
    ("Les 35 mouvements avancés - Les enchaînements Umeldung / Anmeldung / Inscription Club Haus op der Heed", True),
    ("Un spectacle plein d'imagination et d'humour pour les enfants à partir de 6 ans. En allemand, avec des chansons pour toute la famille. "
     + "Tina und Theo sind zwei Geschwister, die immer alles besser wissen, und sie ziehen mit ihrer Familie in ein altes Haus. " * 4, True),
    ("Live DJ Battle a Gromperekichelcher vun der Jeunesse", False), ("Wintercup", False), (PROSE, True)])
def test_what_counts_as_french(text, french):
    assert importers._in_french(text) is french


def test_wiltz_writes_date_et_horaire():
    from agenda_pages import AgendaLink, read_agenda_page
    page = _page("Repair Café", PROSE).replace("Date et heure", "Date et horaire")
    assert read_agenda_page(page, AgendaLink(FR, "2099-01-09", "")).title == "Repair Café"


def test_a_cup_is_sport():
    assert categorise("Paint your own cup", "", default=["Culture"]) != ["Sports"]
    assert categorise("Wintercup", "Wintercup", default=["Culture"]) == ["Sports"]


def test_a_text_cut_in_a_word_and_one_about_the_house():
    def text(source, words):
        doc = {"title": {"de": "Workshop"}, "short": {"de": words[:120]}, "description": {"de": words}, "source_name": source}
        return readable(doc)["description"]["de"]
    cut = "Dans leur exposition The Hearth Room, les artistes Christoph Meier et Ute Müller explorent les po"
    assert text("Casino Luxembourg (Contemporary Art) — Sitemap", cut).endswith(" …")
    assert text("Mudam Luxembourg — Sitemap", "Through its collection, exhibitions, programmes and partnerships, Mudam Luxembourg aims to advance…") == ""


def test_places_that_are_none_for_a_family():
    assert place_change({"id": "1", "kind": "bowling_etc", "tags_raw": {"min_age": "18"}})["hidden"]
    assert place_change({"id": "2", "kind": "swimming", "tags_raw": {"website": "https://oa6.lu/"}})["hidden"]
    assert place_change({"id": "3", "kind": "bowling_etc", "tags_raw": {"min_age": "8"}}) is None


def test_a_lu_name_finds_the_village_and_a_trampoline_no_bowling_alley(app_module, client, run):
    place = {"family_score": 50, "lat": None, "lng": None, "group": "play"}
    run(app_module.db.places.insert_many([
        {**place, "id": "a", "name": "", "kind": "playground", "village": "Winseler", "commune": "Winseler"},
        {**place, "id": "b", "name": "Kegelbunn", "kind": "bowling_etc", "village": "Roost", "tags_raw": {"leisure": "bowling_alley"}},
        {**place, "id": "c", "name": "Jump", "kind": "bowling_etc", "village": "Roost", "tags_raw": {"leisure": "trampoline_park"}}]))

    def ids(**params):
        return sorted(p["id"] for p in run(client.get("/api/places", params=params)).json())
    assert (ids(q="Wanseler"), ids(q="Wanseler", town=["Winseler"])) == ([], ["a"])
    assert (ids(q="trampoline"), ids(q="bowling")) == (["c"], ["b"])
