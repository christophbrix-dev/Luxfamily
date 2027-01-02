"""Calendars that label their facts instead of declaring them (Wiltz, Clervaux)."""
from datetime import date

import pytest

import importers
from agenda_pages import AgendaLink, agenda_links, read_agenda_page, split_place, worth_reading

WILTZ = """<html><head><meta property="og:title" content="Wanterfeeling"/></head><body>
<nav><b>Ort :</b> Menü</nav>
<picture><source data-srcset="/thumbs/a.webp"/><source data-srcset="/thumbs/a.jpg"/>
<img class="cover-image" src="/thumbs/a-lowRes.jpg"/></picture>
<div class="wrapper-desc"><p><b>Datum und Uhrzeit :</b> Samstag, 09 Januar 2027 <i></i> 13:30</p>
<p><b>Ort :</b> Veräinscafé Renert, 3 place des Tilleuls, Wiltz</p><p><b>Tarif :</b> 1,50</p></div>
<div class="wrapper-desc"><p>Promenade guidée.</p><p>E-mail: [email&#160;protected]</p></div></body></html>"""
CLERVAUX = """<html><body><h1 id="icsTitle">Jahreskonzert</h1>
<div class="wrapper-desc"><span><span class="fw-bold">Datum und Uhrzeit: <br></span> Samstag le 09 Januar 2027
von 20:00 - 23:45 </span></div>
<div class="wrapper-desc"><p><strong>Localisation :</strong> Centre Culturel Lieler</p></div>
<div class="wrapper-desc"><p>Konzert der Fanfare.</p></div></body></html>"""


def _link(day="2027-01-09", series="x"):
    return AgendaLink(f"https://www.wiltz.lu/de/agenda/detail-event/{day}/{series}", day, series)


def test_the_labelled_facts_of_wiltz():
    page = read_agenda_page(WILTZ, _link())
    assert (page.title, page.time, page.end_date) == ("Wanterfeeling", "13:30", None)
    assert page.place == "Veräinscafé Renert, 3 place des Tilleuls, Wiltz"
    assert "Promenade guidée." in page.text and "Tarif: 1,50 €" in page.text
    assert "protected" not in page.text
    assert page.image == "https://www.wiltz.lu/thumbs/a.jpg"


@pytest.mark.parametrize("name", ["a.jpeg", "a.png", "a.JPG"])
def test_a_picture_need_not_end_in_jpg(name):
    page = read_agenda_page(WILTZ.replace('"/thumbs/a.jpg"', f'"/thumbs/{name}"'), _link())
    assert page.image == f"https://www.wiltz.lu/thumbs/{name}"


def test_the_labelled_facts_of_clervaux():
    page = read_agenda_page(CLERVAUX, _link())
    assert (page.title, page.time, page.place) == ("Jahreskonzert", "20:00 - 23:45", "Centre Culturel Lieler")
    assert page.text == "Konzert der Fanfare." and page.image == ""


@pytest.mark.parametrize("when, time, end", [
    ("Samstag, 09 Januar 2027 00:00 - 23:59", "", None),
    ("09 Januar 2027 - 11 Januar 2027", "", "2027-01-11"),
    ("samedi 09 janvier 2027 10h00", "10:00", None),
])
def test_when(when, time, end):
    page = read_agenda_page(CLERVAUX.replace("Samstag le 09 Januar 2027\nvon 20:00 - 23:45", when), _link())
    assert (page.time, page.end_date) == (time, end)


def test_a_page_without_the_labels_is_not_guessed_at():
    assert read_agenda_page("<h1>Neues aus der Gemeinde</h1><p>09 Januar 2027</p>", _link()) is None


def test_links_carry_the_day_and_foreign_ones_are_left_alone():
    html = """<a href="/de/agenda/ficheevenement/2027-01-11/cornhole-ng8-cornhole-2027-01-11-15-15">a</a>
    <a href="/de/agenda/ficheevenement/2027-01-11/cornhole-ng8-cornhole-2027-01-11-15-15">again</a>
    <a href="https://facebook.com/share?u=https://www.clervaux.lu/de/agenda/ficheevenement/2027-01-11/x">f</a>
    <a href="/de/agenda">all</a>"""
    links = agenda_links(html, "https://www.clervaux.lu/de/agenda")
    assert [(link.day, link.series) for link in links] == [("2027-01-11", "cornhole-ng8-cornhole")]


def test_a_weekly_course_does_not_fill_the_list():
    weekly = [_link(f"2027-01-{d:02d}", "yoga") for d in (4, 11, 18, 25)]
    daily = [_link(f"2027-01-0{d}", "wanterzauber") for d in (1, 2, 3)]
    past = [_link("2026-12-01", "past")]
    kept = worth_reading(weekly + daily + past, date(2027, 1, 1))
    assert [(k.series, k.day[-2:]) for k in kept] == [
        ("wanterzauber", "01"), ("wanterzauber", "02"), ("wanterzauber", "03"), ("yoga", "04")]
    # Nothing this week: the next one, so that it is not missing altogether.
    assert [k.day for k in worth_reading(weekly, date(2026, 12, 1))] == ["2027-01-04"]


def test_a_name_and_where_it_stands():
    assert split_place("Transition Nord (10, Campingstrooss L-9560 Wiltz)") == {
        "name": "Transition Nord", "address": "10, Campingstrooss L-9560 Wiltz"}
    assert split_place("Salle des Chevaliers, Château de Wiltz") == {"name": "Salle des Chevaliers, Château de Wiltz"}


def test_the_importer_stores_once_and_says_when_the_calendar_is_empty(app_module, run, monkeypatch):
    listing = '<a href="/de/agenda/detail-event/2099-01-09/wanterfeeling">x</a>'
    pages = {"https://www.wiltz.lu/de/agenda": listing}

    async def fetch(url, timeout=30.0):
        return pages.get(url, WILTZ)

    monkeypatch.setattr(importers, "_fetch_text", fetch)
    source = {"id": "w", "name": "Wiltz", "kind": "agenda", "url": "https://www.wiltz.lu/de/agenda",
              "town_default": "Wiltz", "canton_default": "Wiltz", "category_default": ["Culture"]}
    assert run(importers._import_agenda(source, app_module.db)) == (1, 0, 0)
    assert run(importers._import_agenda(source, app_module.db)) == (0, 1, 0)
    stored = run(app_module.db.events.find_one({"source_id": "w"}))
    assert (stored["start_date"], stored["price_adult"]) == ("2099-01-09", 1.5)
    pages["https://www.wiltz.lu/de/agenda"] = "<p>nix</p>"
    assert run(importers._import_agenda(source, app_module.db)) == (0, 0, 0)


def _one(app_module, run, monkeypatch, listing, page):
    async def fetch(url, timeout=30.0):
        return listing if url.endswith("/agenda") else page

    monkeypatch.setattr(importers, "_fetch_text", fetch)
    source = {"id": "s", "name": "S", "kind": "agenda", "url": "https://www.wiltz.lu/de/agenda",
              "town_default": "Wiltz", "canton_default": "Wiltz", "category_default": ["Culture"]}
    result = run(importers.run_source(source, app_module.db))
    return result, run(app_module.db.events.find_one({"source_id": "s"}))


LISTING = '<a href="/de/agenda/detail-event/2099-01-09/fest">x</a>'


@pytest.mark.parametrize("tariff, prose, adult, free", [
    ("Plein Tarif 26€, Cube Card 21€", "Abo: 80€ für 4 Termine", 26.0, False),
    ("gratuit", "Repair Café", 0.0, True),
    ("30€ par équipe", "30€ pro Team", None, False),
])
def test_the_labelled_price_counts(app_module, run, monkeypatch, tariff, prose, adult, free):
    page = WILTZ.replace("1,50", tariff).replace("Promenade guidée.", prose)
    _, stored = _one(app_module, run, monkeypatch, LISTING, page)
    assert (stored["price_adult"], stored["price_free"]) == (adult, free)


def test_a_redesigned_page_is_an_error_not_a_quiet_week(app_module, run, monkeypatch):
    result, stored = _one(app_module, run, monkeypatch, LISTING, "<h1>Neues Design</h1>")
    assert result["last_status"] == "error" and stored is None


def test_a_calendar_that_links_each_day_gets_no_end_dates(app_module, run, monkeypatch):
    page = WILTZ.replace("Samstag, 09 Januar 2027", "09 Januar 2099 - 11 Januar 2099")
    _, stored = _one(app_module, run, monkeypatch, LISTING, page)
    assert stored["end_date"] == "2099-01-11"
    run(app_module.db.events.delete_many({}))
    _, stored = _one(app_module, run, monkeypatch, LISTING + LISTING.replace("01-09", "01-10"), page)
    assert stored["end_date"] is None


def test_the_sources_are_created_once():
    import mongomock

    from seed_agenda_sources import create, sources
    db = mongomock.MongoClient().db
    rows = sources()
    assert [(r["town_default"], r["canton_default"]) for r in rows] == [
        ("Wiltz", "Wiltz"), ("Clervaux", "Clervaux"), ("Winseler", "Wiltz"), ("Luxembourg", "Luxembourg"), ("Wiltz", "Wiltz")]
    assert all(r["kind"] in importers.IMPORTERS for r in rows)
    assert len(create(db, rows)) == 5 and create(db, rows) == []
