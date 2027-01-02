"""What two invented families found on the afternoon of 2 January 2027."""
from datetime import date, timedelta

import pytest

import importers
import prabbeli
from duplicates import without_duplicates
from page_facts import facts_to_store, sign_up_link, stated_facts
from readable import readable
from tests.offline.test_unknown_price_and_age import TODAY, make_event

LIST = """<main>- Tout -<ul><li><span>janvier</span>
<span>08</span>
<span>17:00</span>
<span>-----</span>
<span><a href="/de/programme-culturel/3397/vendredi">VENDREDI SOIR</a></span>
<span>Event</span></li><li><span>avril</span>
<span>23</span>
<span>20:00</span>
<span>-----</span>
<span><a href="/de/programme-culturel/3387/schmerz">WIE SCHMERZ GEHT</a></span>
<span>Spectacle</span></li></ul></main>"""


SHOW = """<h1>VENDREDI SOIR</h1><p>Mat Musek fir grouss a kleng.</p>
<div class="views-field-field-prices"><strong>Tarif</strong><ul><li><div class="double-field-first">Adultes</div>
<div class="double-field-second">20.00</div></li></ul></div>
<div class="views-field-field-lieu"><strong>Lieu: </strong><span class="field-content">Brandbau</span></div>
<div class="views-field-field-adresse"><p><span class="address-line1">2 Gruberbeerig</span> <span class="locality">Wiltz</span></p></div>
<a>Ticket</a> Programme CULTUREL - Alle - Concert Event Expo Jeune public"""


def test_the_programme_of_the_prabbeli():
    first, second = prabbeli.shows(LIST, date(2027, 1, 2))
    assert (first.title, first.day, first.time, first.kind) == ("VENDREDI SOIR", "2027-01-08", "17:00", "Event")
    assert second.url == "https://www.prabbeli.lu/de/programme-culturel/3387/schmerz" and second.day == "2027-04-23"
    # In December January is next year's, and in May last April's is over.
    assert prabbeli.next_such_day(1, 8, date(2026, 12, 20)) == "2027-01-08"
    assert prabbeli.next_such_day(12, 30, date(2027, 1, 2)) is None and prabbeli.next_such_day(1, 8, date(2027, 1, 13)) is None
    assert prabbeli.next_such_day(1, 2, date(2027, 1, 2)) == "2027-01-02"
    twice = LIST.replace("WIE SCHMERZ GEHT", "VENDREDI SOIR")
    assert [s.url[-15:] for s in prabbeli.shows(twice, date(2027, 1, 2))] == ["l/3397/vendredi", "el/3387/schmerz"]
    assert prabbeli.next_such_day(2, 30, date(2027, 1, 1)) is None


def test_the_importer_stores_them_once(app_module, monkeypatch, run):
    soon = TODAY + timedelta(days=20)
    months = "januar februar märz april mai juni juli august september oktober november dezember".split()
    html = LIST.replace("janvier", months[soon.month - 1]).replace("<span>08</span>", f"<span>{soon.day}</span>")

    async def fetch(url, timeout=30.0):
        return html if url == prabbeli.PAGE else SHOW
    monkeypatch.setattr(importers, "_fetch_text", fetch)
    source = {"id": "p", "name": "Prabbeli — Programm", "kind": "prabbeli", "category_default": ["Culture"], "lat_default": 49.98, "lng_default": 5.93}
    assert run(importers._import_prabbeli(source, app_module.db))[0] == 2
    assert run(importers._import_prabbeli(source, app_module.db)) == (0, 2, 0)
    doc = run(app_module.db.events.find_one({"start_date": soon.isoformat()}))
    assert (doc["venue"], doc["venue_address"], doc["town"], doc["description"]["de"], doc["geocode_precision"]) == (
        "Brandbau", "2 Gruberbeerig", "Wiltz", "Mat Musek fir grouss a kleng.", "address")
    assert doc["price_adult"] == 20.0


def test_what_the_page_of_a_show_says():
    page = prabbeli.show_page(SHOW, "VENDREDI SOIR")
    assert page == ("Mat Musek fir grouss a kleng.", "Brandbau", "2 Gruberbeerig", "Wiltz", "20.00 €")
    assert prabbeli.show_page(SHOW.replace("Adultes", "Combi Ticket Adultes (09 + 10.04) -"), "VENDREDI SOIR").tariff == ""
    assert prabbeli.show_page(SHOW.replace("Adultes", "Gratis").replace("20.00", "0.00"), "VENDREDI SOIR").tariff == "Gratis"
    assert prabbeli.show_page("<h1>VENDREDI SOIR</h1>", "VENDREDI SOIR") == ("", "", "", "", "")


def test_the_house_and_the_commune_announce_one_evening():
    def row(ident, title, source, venue, **more):
        return {"id": ident, "title": {"de": title}, "start_date": "2027-04-09", "time": "18:00", "town": "Wiltz", "source_id": source, "venue": venue, **more}
    house = row("a", "Jazzorwhatever!? - Day 1", "p", "Brandbau")
    assert len(without_duplicates([house, row("b", "Jazz or whatever!?", "w", "Brandbau, 2 Gruberbeerig Wiltz")])) == 1
    for other in (row("b", "Jazz or whatever!?", "w", "Centre culturel"), row("b", "Jazz fir Kanner", "w", "Brandbau"),
                  row("b", "Jazz or whatever!?", "w", "Brandbau", time="20:00"), row("b", "Jazzorwhatever!? - Day 1", "w", "Brandbaustuff"),
                  row("b", "Jazzorwhatever!? - Day 2", "w", "Brandbau")):
        assert len(without_duplicates([house, other])) == 2


BUTTON = '<main><p>Kinder malen.</p><p><a href="https://casino.lu/formular"><strong>Anmelden</strong></a></p></main>'


@pytest.mark.parametrize("html, link", [
    (BUTTON, "https://casino.lu/formular"),
    ('<header><a href="https://x.lu/form">Anmelden</a></header><main>Text</main>', ""),
    ('<main><a href="https://x.lu/login">Anmelden</a></main>', ""),
    ('<main><a href="https://x.lu/nl">Newsletter abonnieren</a></main>', ""),
    ('<main><a href="/formular">Anmelden</a></main>', ""),
    ('<main><a href="https://x.us1.list-manage.com/subscribe?u=1">S\'inscrire</a></main>', ""),
    ('<main><a href="https://x.lu/user/register">Register</a></main>', ""),
])
def test_the_button(html, link):
    assert sign_up_link(html) == link


def test_the_button_is_stored_and_shown(app_module, client, run):
    assert facts_to_store({}, stated_facts(BUTTON)) == {"sign_up_url": "https://casino.lu/formular"}
    assert facts_to_store({"sign_up_url": "x"}, stated_facts("<p>weg</p>")) == {"sign_up_url": ""}
    run(app_module.db.events.insert_one(make_event(id="w", sign_up_url="https://casino.lu/formular")))

    async def both():
        async with client as c:
            return [(await c.get(path)).json() for path in ("/api/events", "/api/events/w")]
    (row,), page = run(both())
    assert row["sign_up_url"] == page["sign_up_url"] == "https://casino.lu/formular"


def row(id, title, **over):
    return {"id": id, "title": {"de": title}, "start_date": "2027-03-13", "time": "14:00 - 16:00", "town": "Ell", "venue": "",
            "source_id": id, "external_id": f"https://{id}.lu/x", "description": {"de": title}, **over}


def kept(*rows):
    return [r["id"] for r in without_duplicates(rows)]


def test_two_communes_announce_one_carnival():
    house = {"venue": "Réidener-Schwämm"}
    assert kept(row("a", "Kids Club: Carnaval", time="14:00 - 17:00", venue="Réidener Schwämm"),
                row("b", "Kids Club Carnaval", town="Groussbus-Wal", **house)) == ["b"]
    # Every village has a hall, and another hour is another event.
    hall = {"venue": "Centre culturel"}
    assert len(kept(row("a", "Kannerfuesbal", **hall), row("b", "Kannerfuesbal", town="Wiltz", **hall))) == 2
    assert len(kept(row("a", "Kids Club", **house), row("b", "Kids Club", town="Wiltz", time="10:00 - 12:00", **house))) == 2


def test_a_slip_of_the_pen_and_two_halves_of_one_commune():
    assert kept(row("a", "Yasmine Hamdan", town="Luxembourg"), row("b", "Yasmine Hamdam", town="Luxembourg")) == ["a"]
    assert len(kept(row("a", "Kannertheater 1", town="Luxembourg"), row("b", "Kannertheater 2", town="Luxembourg"))) == 2
    for one, two in (("Babymassage Gruppe A", "Babymassage Gruppe B"), ("Le Petit Prince (VF)", "Le Petit Prince (VO)"),
                     ("Schwimmkurs für Anfänger Stufe I", "Schwimmkurs für Anfänger Stufe II")):
        assert len(kept(row("a", one), row("b", two))) == 2
    assert len(kept(row("a", "Yasmine Hamdan", venue="Philharmonie"), row("b", "Yasmine Hamdam", venue="Rotondes"))) == 2
    same = {"source_id": "k", "external_id": "https://kaerjeng.lu/a"}
    assert len(kept(row("a", "Sproochecafé", town="Bascharage", **same), row("b", "Sproochecafé", town="Käerjeng", **{**same, "external_id": "https://kaerjeng.lu/b"}))) == 1


def test_a_teaser_that_stops_in_the_middle_says_so():
    text = "In ihrer Ausstellung The Hearth Room machen die Künstler Christoph Meier und Ute Müller Lehm zum"
    doc = {"title": {"de": "Lehm"}, "short": {"de": text}, "description": {"de": text + " Mittelpunkt."}}
    assert readable(doc)["short"]["de"] == text + " …"
    mail = "Inscription obligatoire auprès de la responsable du club jusqu'au dernier jour du mois : flora@pt.lu"
    assert readable({"title": {"de": "x"}, "short": {"de": mail}})["short"]["de"] == mail


def test_the_shortest_walk_and_the_kind_of_a_place(app_module, client, run):
    two = {k: "Geführte Wanderung, 6 und 12 km, Start um 14 Uhr." for k in ("de", "fr", "en")}
    run(app_module.db.events.insert_one(make_event(id="w", category=["Nature"], description=two)))
    run(app_module.db.places.insert_one({"id": "osm:way/1", "name": "AquaNat'Our", "kind": "swimming", "group": "sport", "family_score": 50, "lat": 50.0, "lng": 6.1}))

    async def ask():
        async with client as c:
            return (await c.get("/api/events")).json()[0]["walk_km"], [[p["name"] for p in (await c.get("/api/places", params={"q": q})).json()] for q in ("piscine", "Schwämmen", "aqua", "Haus", "Schwimmbäder", "Park")]
    walk, found = run(ask())
    assert walk == 6.0 and found == [["AquaNat'Our"], ["AquaNat'Our"], ["AquaNat'Our"], [], ["AquaNat'Our"], []]


@pytest.mark.parametrize("text, km", [
    ("Der Hof liegt 15 km nördlich der Stadt. Basteln für Kinder.", None), ("Wanderung 12 km. Parkplatz 2 km entfernt.", 12.0),
    ("Wanderung über 12 km von Esch nach Lultzhausen.", 12.0), ("Randonnée de 5 et 8 km", 5.0), ("Gartenmarkt mit 12 km Stau", None)])
def test_a_distance_is_no_walk(app_module, text, km):
    assert app_module._shortest_walk({"category": ["Nature"], "title": {}, "description": {"de": text}}) == km


def test_no_button_beside_without_registration(app_module, client, run):
    text = {k: "Ohne Anmeldung, kommt einfach vorbei." for k in ("de", "fr", "en")}
    run(app_module.db.events.insert_one(make_event(id="w", description=text, sign_up_url="https://x.lu/f")))

    async def both():
        async with client as c:
            return [(await c.get(path)).json() for path in ("/api/events", "/api/events/w")]
    (row_,), page = run(both())
    assert (row_["sign_up_url"], page["sign_up_url"]) == ("", "")
    assert app_module._sign_up_url({"title": {"fr": "Accueillir les oiseaux (COMPLET)"}, "sign_up_url": "https://x.lu/f"}) == ""
