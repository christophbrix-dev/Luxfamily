"""One card for a house's German, French and English page, in everybody's words."""
from datetime import timedelta

from duplicates import folded, without_duplicates
from sign_up import must_sign_up
from tests.offline.test_unknown_price_and_age import TODAY, get, make_event

SOON = (TODAY + timedelta(days=3)).isoformat()
PAGES = {"de": ("Wintervögel", "Die Kinder bauen mit ihren Eltern eine Futterstelle für die Vögel und hängen sie im Garten auf."),
         "fr": ("Les oiseaux d'hiver", "Les enfants fabriquent avec leurs parents une mangeoire pour les oiseaux et la mettent dans le jardin.")}
SOLD = {"de": "ausgebucht", "fr": "complet"}


def page(lang, full=False):
    title, text = PAGES[lang]
    mark = SOLD[lang]
    same = lambda s: {k: s for k in ("en", "de", "fr")}  # noqa: E731
    return make_event(id=f"{lang}-{full}", source_id="c", start_date=SOON, time="11:00 - 12:00", image="p.jpg",
                      external_id=f"https://casino.lu/{lang}/agenda/{title[:4].strip().lower()}{'-' + mark if full else ''}",
                      title=same(f"{title} ({mark.upper()})" if full else title), short=same(text[:120]), description=same(text))


def test_sold_out_in_two_languages_is_one_event():
    rows = [page("fr"), page("de"), page("fr", True), page("de", True)]
    (kept,) = without_duplicates(rows)
    assert kept["id"] == "de-True"


def test_another_showing_is_not_drawn_in():
    later = {**page("de", True), "id": "later", "time": "15:00 - 16:00"}
    assert len(without_duplicates([page("fr"), page("de"), later])) == 2


def test_the_pages_by_language():
    ((best, pages),) = folded([page("fr"), page("de")])
    assert best["id"] == "de-False" and {lang: row["id"] for lang, row in pages.items()} == {"de": "de-False", "fr": "fr-False"}
    ((_, alone),) = folded([page("de")])
    assert alone == {}


def test_list_and_page_speak_french(app_module, client, run):
    for lang in PAGES:
        run(app_module.db.events.insert_one(page(lang)))
    (row,) = get(client, run, "/api/events").json()
    assert (row["title"]["fr"], row["title"]["de"], row["title"]["en"]) == ("Les oiseaux d'hiver", "Wintervögel", "Wintervögel")
    assert row["short"]["fr"].startswith("Les enfants") and row["field_langs"] == {"de": "de", "fr": "fr", "en": "de"}


def test_the_events_own_page_too(app_module, run, client):
    for lang in PAGES:
        run(app_module.db.events.insert_one(page(lang)))
    event = get(client, run, "/api/events/de-False").json()
    assert event["description"]["fr"].startswith("Les enfants") and event["description"]["de"].startswith("Die Kinder")


def test_sign_up():
    assert must_sign_up("Vorherige Anmeldung erforderlich.") and must_sign_up("Uniquement sur inscription") and must_sign_up("Anmeldung ist obligatorisch") and must_sign_up("Voranmeldung erforderlich")
    assert must_sign_up("Entrée gratuite sur réservation") and must_sign_up("Anmeldung erforderlich. Gruppen bitte anrufen.")
    for text in ("Anmeldung nicht erforderlich", "Keine Anmeldung nötig", "Sans inscription.", "Anmeldung: 12 34 56", "", None,
                 "Keine Voranmeldung nötig", "Eintritt frei, keine Voranmeldung erforderlich", "Keine Platzreservierung erforderlich",
                 "No pre-registration required", "Réservation obligatoire pour les groupes.", "Anmeldung für Gruppen erforderlich",
                 "Eintritt frei. Visite guidée sur réservation."):
        assert not must_sign_up(text)


def test_list_and_page_name_the_same_village(app_module, client, run):
    run(app_module.db.events.insert_one(make_event(id="farm", town="Clervaux", village="Munshausen")))
    assert get(client, run, "/api/events").json()[0]["village"] == "Munshausen"


def test_the_page_names_the_village(app_module, client, run):
    run(app_module.db.events.insert_one(make_event(id="farm", town="Clervaux", village="Munshausen")))
    assert get(client, run, "/api/events/farm").json()["village"] == "Munshausen"
