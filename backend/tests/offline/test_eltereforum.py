"""The calendar of the parents' centres: what is taken, what is corrected."""
import json
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import pytest

import eltereforum as ef
import importers
import refresh_events

IDS = [f"0000000{n}-0000-4000-8000-000000000000" for n in range(10)]
MARNACH = {"type": "organisation", "name": "Eltereforum Marnach", "street": "2 Marbuergerstrooss", "postalCode": "L-9764",
           "city": "Marnach", "coords": {"lat": 50.049726, "lng": 6.0719682}}
TODAY = datetime.now(ZoneInfo("Europe/Luxembourg")).date()
SOON = TODAY + timedelta(days=5)


def activity(number=0, day=SOON, title="Elterntreff", subtitle="Krabbelgruppe (0-12Monate)", **over):
    # Half past eight and half past ten in Luxembourg, whatever the season.
    starts, ends = (datetime(day.year, day.month, day.day, h, 30, tzinfo=ZoneInfo("Europe/Luxembourg"))
                    .astimezone(timezone.utc).isoformat() for h in (9, 11))
    when = {"id": IDS[number], "startsAt": starts, "endsAt": ends, "status": "scheduled", "isFull": False, "location": None}
    when.update(over.pop("when", {}))
    return {"id": IDS[number], "slug": "EF-2026-ABC", "title": title, "subtitle": subtitle,
            "summary": "<p>Kommt vorbei.</p><p>Mit \"euren\" Kindern.</p>", "practicalInfo": "", "audience": ["pregnancy-1"],
            "spokenLanguages": ["lb", "fr"], "online": False, "pricing": "free", "registration": "none",
            "intervenants": [{"firstname": "Erika", "lastname": "Muster"}], "location": MARNACH, "dates": [when], **over}


def page(*activities):
    """As the site embeds it: one string in two pieces, cut anywhere."""
    data = "x:" + json.dumps({"activities": activities}, separators=(",", ":"), ensure_ascii=False)
    half = len(data) // 2
    return "".join(f"<script>self.__next_f.push([1,{json.dumps(part)}])</script>" for part in (data[:half], data[half:]))


def test_what_the_page_says():
    (found,) = ef.activities(page(activity()))
    (meeting,) = ef.meetings(found)
    assert (meeting.title, meeting.time, meeting.day) == ("Krabbelgruppe (0-12 Monate)", "09:30 - 11:30", SOON.isoformat())
    assert (meeting.ages, meeting.free, meeting.address) == ((0, 1), True, "2 Marbuergerstrooss, L-9764 Marnach")
    assert meeting.text == 'Kommt vorbei. Mit "euren" Kindern.\nKeine Anmeldung erforderlich.\nGesprochene Sprachen: LU/FR'
    assert "Muster" not in str(meeting)


@pytest.mark.parametrize("over, ages", [
    ({"audience": ["pregnancy-1", "1-4", "4-12"]}, (0, 1)), ({"audience": ["1-4", "4-12"], "subtitle": "Spielen"}, (1, 12)), ({"audience": []}, None), ({"audience": ["12-18"]}, (12, 18)),
])
def test_ages(over, ages):
    assert ef.meetings(activity(**over))[0].ages == ages


@pytest.mark.parametrize("over", [
    {"online": True}, {"subtitle": "Einführung in das Yoga während der Schwangerschaft"}, {"subtitle": "Wiedereinstieg ins Berufsleben"},
    {"subtitle": "Elterncafé für Eltern von Jugendlichen"}, {"subtitle": "Austauschkreis: Alleinerziehende"},
])
def test_not_for_children(over):
    assert ef.meetings(activity(**over)) == []


def test_a_long_text_stands_elsewhere_on_the_page():
    long = "<p>Für Eltern: spielen, reden, Kaffee.</p>"
    html = page(activity(summary="$2e")) + f"<script>self.__next_f.push([1,{json.dumps(f'2e:T{len(long.encode()):x},{long}3a:x')}])</script>"
    assert ef.meetings(ef.activities(html)[0])[0].text.startswith("Für Eltern: spielen, reden, Kaffee.\nKeine")
    assert ef.meetings(ef.activities(page(activity(summary="$2e")))[0])[0].text.startswith("Keine Anmeldung")


def test_a_date_with_a_place_in_words():
    (meeting,) = ef.meetings(activity(when={"location": "Beim Lift"}))
    assert meeting.venue == "Eltereforum Marnach" and meeting.text.endswith("\nTreffpunkt: Beim Lift")


def test_the_title_knows_the_ages_better_than_the_group():
    assert ef.meetings(activity(subtitle="Escape Room (2-4)", audience=["1-4"]))[0].ages == (2, 4)
    assert ef.meetings(activity(subtitle="Spillmoien (10-12)", audience=["1-4", "4-12"]))[0].ages == (1, 12)
    assert ef.meetings(activity(subtitle="Krabbelgruppe (0-12)", audience=["pregnancy-1"]))[0].ages == (0, 1)


def test_the_same_date_in_french():
    french = activity(title="Jeu", subtitle="Groupe parents-bébés", summary="<p>Venez.</p>", language="fr", when={"isFull": True})
    ((url, (title, text)),) = ef.translations(ef.activities(page(french)), "fr").items()
    assert url == f"{ef.PAGE}?activity-date={IDS[0]}" and title == "Groupe parents-bébés (complet)"
    assert text == "Venez.\nSans inscription.\nLangues parlées: LU/FR"
    assert ef.page_url(2, "fr").startswith("https://eltereforum.lu/fr/notre-agenda?")


def test_mothers_with_their_babies_are_not_without_children():
    assert ef.meetings(activity(subtitle="Einführung in das Yoga nach der Geburt"))
    assert ef.meetings(activity(subtitle="Brunch für zukünftige Eltern und Eltern mit Neugeborenen"))


def test_sign_up_full_and_called_off():
    assert "Anmeldung: über die Webseite" in ef.meetings(activity(registration="internal"))[0].text
    assert ef.meetings(activity(when={"isFull": True}))[0].title.endswith("(ausgebucht)")
    assert ef.meetings(activity(when={"status": "cancelled"}))[0].cancelled
    assert ef.meetings(activity(when={"startsAt": None})) == []


def test_the_commune():
    communes = [{"name": "Clervaux", "names": ["Klierf"], "lat": 50.0546, "lng": 6.0289, "canton": "Clervaux"},
                {"name": "Wiltz", "names": ["Wolz"], "lat": 49.9663, "lng": 5.9333, "canton": "Wiltz"}]
    (marnach,) = ef.meetings(activity())
    assert ef.commune_of(marnach, communes)["name"] == "Clervaux"
    assert ef.commune_of(marnach._replace(city="Wolz"), communes)["name"] == "Wiltz"
    assert ef.commune_of(marnach._replace(lat=None), communes) is None
    capital = {"name": "Luxembourg", "lat": 49.6, "lng": 6.1, "canton": "Luxembourg"}
    assert ef.commune_of(marnach._replace(address="Rue de Bridel, 1264 Rollengergronn"), [*communes, capital]) is capital


SOURCE = {"id": "ef", "name": "Eltereforum — Agenda", "kind": "eltereforum", "category_default": ["Culture"]}


@pytest.fixture
def calendar(app_module, monkeypatch, run):
    pages = {}

    async def fetch(url, timeout=30.0):
        return pages.get(url, "<p>leer</p>")
    monkeypatch.setattr(importers, "_fetch_text", fetch)

    def crawl(*contents):
        pages.clear()
        pages.update({ef.page_url(n): page(*c) for n, c in enumerate(contents, start=1)})
        return run(importers._import_eltereforum(SOURCE, app_module.db))

    def stored(number=0):
        return run(app_module.db.events.find_one({"external_id": f"{ef.PAGE}?activity-date={IDS[number]}"}))
    return crawl, stored


def test_stored_once_with_everything_known(calendar):
    crawl, stored = calendar
    assert crawl([activity()]) == (1, 0, 0) and crawl([activity()]) == (0, 1, 0)
    doc = stored()
    assert (doc["town"], doc["canton"], doc["venue"], doc["geocode_precision"]) == ("Clervaux", "Clervaux", "Eltereforum Marnach", "address")
    assert (doc["age_min"], doc["age_max"], doc["age_source"], doc["price_free"]) == (0, 1, "event", True)


def test_the_same_walk_entered_twice_and_a_meeting_point_elsewhere(calendar):
    crawl, stored = calendar
    walk = dict(summary="<p>Treffpunkt: oben am Lift.</p>")
    assert crawl([activity(0, subtitle="Spaziergang im Winter", **walk), activity(1, subtitle="Spaziergang im Herbst", **walk)]) == (1, 1, 0)
    assert (stored()["venue_address"], stored()["geocode_precision"]) == ("", "locality")


FAR = TODAY + timedelta(days=ef.NEXT_DAYS + 3)
# Behind the weeks ahead there is always more: only then has all of it been read.
MORE = [activity(9, day=FAR)]


def test_a_group_fills_up_moves_is_called_off_and_comes_back(calendar):
    crawl, stored = calendar
    crawl([activity()])
    crawl([activity(when={"isFull": True})])
    assert stored()["title"]["de"].endswith("(ausgebucht)")
    crawl([activity(when={"status": "cancelled"})])
    assert stored()["status"] == "cancelled"
    crawl([activity(pricing="", location={**MARNACH, "name": "Eltereforum Wiltz", "city": "Wiltz"})])
    now = stored()
    assert (now["status"], now["title"]["de"]) == ("", "Krabbelgruppe (0-12 Monate)")
    assert (now["town"], now["venue"], now["price_free"]) == ("Wiltz", "Eltereforum Wiltz", False)


@pytest.mark.parametrize("status", [None, "full", "SCHEDULED"])
def test_a_word_we_do_not_know_calls_nothing_off(calendar, status):
    crawl, stored = calendar
    crawl([activity()])
    crawl([activity(when={"status": status})])
    assert stored()["status"] == ""


def test_what_somebody_corrected_by_hand_stays(calendar, app_module, run):
    crawl, stored = calendar
    crawl([activity()])
    mine = {"de": "Krabbelgruppe", "lb": "Krabbelgrupp"}
    run(app_module.db.events.update_one({"external_id": stored()["external_id"]}, {"$set": {"title": mine, "published": False}}))
    crawl([activity(pricing="")])
    assert (stored()["title"], stored()["published"], stored()["price_free"]) == (mine, False, False)


def test_the_same_walk_stays_one_on_the_second_reading(calendar):
    crawl, stored = calendar
    twice = [activity(0, subtitle="Spaziergang im Winter"), activity(1, subtitle="Spaziergang im Herbst")]
    crawl(twice)
    assert crawl(twice) == (0, 2, 0) and stored(1) is None


def test_what_left_the_calendar_goes_the_second_time_it_is_missing(calendar):
    crawl, stored = calendar
    other = activity(1, summary="<p>Anders.</p>")
    crawl([activity(0), other], MORE)
    crawl([activity(0)], MORE)
    assert stored(1)["status"] == ""
    crawl([activity(0)], MORE)
    assert (stored(0)["status"], stored(1)["status"]) == ("", "gone")
    crawl([activity(0), other], MORE)
    assert (stored(1)["status"], stored(1)["not_listed"]) == ("", False)


def test_nothing_goes_after_a_broken_page(calendar):
    crawl, stored = calendar
    crawl([activity(0)], [activity(1, summary="<p>Anders.</p>")], MORE)
    unreadable = activity(1, when={"endsAt": None})
    for pages in ([], [[activity(0)]], [[activity(0)], [], MORE], [[activity(0)], [unreadable], MORE]):
        for _ in range(3):
            crawl(*pages)
        assert [stored(n)["status"] for n in (0, 1)] == ["", ""]


def test_nor_when_half_of_them_are_missing_at_once(calendar):
    crawl, stored = calendar
    crawl([activity(n, summary=f"<p>{n}</p>") for n in range(6)], MORE)
    for _ in range(3):
        crawl([activity(0, summary="<p>0</p>")], MORE)
    assert {stored(n)["status"] for n in range(6)} == {""}


def test_not_further_than_the_weeks_ahead(calendar):
    crawl, stored = calendar
    assert crawl([activity(0)], [activity(1, day=FAR)], [activity(2)]) == (1, 0, 0)
    assert stored(1) is None and stored(2) is None


def test_the_daily_look_leaves_them_alone(app_module, run):
    db, day = app_module.db, SOON.isoformat()
    run(db.events.insert_many([{"id": i, "published": True, "start_date": day, "external_id": u}
                               for i, u in (("a", f"{ef.PAGE}?activity-date=1"), ("b", "https://x.lu/1"))]))
    found = run(db.events.find(refresh_events._current(TODAY.isoformat())).to_list(length=9))
    assert [d["id"] for d in found] == ["b"]


def test_french_words_are_kept_when_the_french_page_fails_once(app_module, monkeypatch, run):
    german, french = activity(), activity(title="Jeu", subtitle="Groupe parents-bébés", summary="<p>Venez.</p>", language="fr")
    answers = {"/de/": page(german, *MORE), "/fr/": page(french, *MORE)}

    async def fetch(url, timeout=30.0):
        for part, html in answers.items():
            if part in url:
                return html
        raise OSError("down")
    monkeypatch.setattr(importers, "_fetch_text", fetch)

    def crawl():
        run(importers._import_eltereforum(SOURCE, app_module.db))
        return run(app_module.db.events.find_one({"external_id": f"{ef.PAGE}?activity-date={IDS[0]}"}))["title"]
    assert crawl() == {"de": "Krabbelgruppe (0-12 Monate)", "fr": "Groupe parents-bébés", "en": "Krabbelgruppe (0-12 Monate)"}
    del answers["/fr/"]
    assert crawl()["fr"] == "Groupe parents-bébés"
    # Somebody corrects the German, and then the French changes.
    run(app_module.db.events.update_many({}, {"$set": {"title.de": "Krabbelgruppe Marnach"}}))
    answers["/fr/"] = page({**french, "subtitle": "Groupe bébés"}, *MORE)
    assert crawl() == {"de": "Krabbelgruppe Marnach", "fr": "Groupe bébés", "en": "Krabbelgruppe (0-12 Monate)"}
