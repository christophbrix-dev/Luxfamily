"""The calendar entry says what the event says, and nothing more."""
from icalendar import Calendar

from event_ics import event_ics

BASE = {"id": "e1", "title": {"de": "Wanterfeeling", "fr": "Promenade"}, "start_date": "2027-01-09",
        "end_date": None, "time": "13:30", "venue": "Renert", "town": "Wiltz", "external_id": "https://www.wiltz.lu/x"}


def _entry(lang="de", **over):
    return Calendar.from_ical(event_ics({**BASE, **over}, lang)).walk("VEVENT")[0]


def test_a_time_without_an_end():
    entry = _entry()
    assert entry["DTSTART"].dt.isoformat() == "2027-01-09T12:30:00+00:00"
    assert "DTEND" not in entry
    assert (str(entry["SUMMARY"]), str(entry["LOCATION"])) == ("Wanterfeeling", "Renert, Wiltz")
    assert str(_entry("fr")["SUMMARY"]) == "Promenade"


def test_summer_time_and_past_midnight():
    entry = _entry(start_date="2027-07-10", time="20:00 - 01:00")
    assert entry["DTSTART"].dt.isoformat() == "2027-07-10T18:00:00+00:00"
    assert entry["DTEND"].dt.isoformat() == "2027-07-10T23:00:00+00:00"


def test_no_time_is_a_whole_day_and_several_days_are_all_of_them():
    entry = _entry(time="")
    assert (str(entry["DTSTART"].dt), str(entry["DTEND"].dt)) == ("2027-01-09", "2027-01-10")
    entry = _entry(end_date="2027-01-11")
    assert (str(entry["DTSTART"].dt), str(entry["DTEND"].dt)) == ("2027-01-09", "2027-01-12")


def test_an_evening_that_ends_the_next_day_is_one_evening():
    entry = _entry(time="20:00 - 01:00", end_date="2027-01-10")
    assert entry["DTSTART"].dt.isoformat() == "2027-01-09T19:00:00+00:00"
    assert entry["DTEND"].dt.isoformat() == "2027-01-10T00:00:00+00:00"


def test_no_end_is_made_up():
    assert "DTEND" not in _entry(time="20:00 - 20:00")
    doors = _entry(time="Doors 19:00, start 20:00")
    assert (str(doors["DTSTART"].dt), str(doors["DESCRIPTION"])) == ("2027-01-09", "Doors 19:00, start 20:00")
    assert str(_entry(end_date="2027-01-12", time="10:00 - 18:00")["DESCRIPTION"]) == "10:00 - 18:00"


def test_what_is_called_off_says_so():
    entry = _entry(status="cancelled")
    assert str(entry["STATUS"]) == "CANCELLED" and "Annulé" in str(entry["SUMMARY"])
    assert "Promenade" == str(_entry("pt")["SUMMARY"])


def test_the_route(app_module, client, run):
    run(app_module.db.events.insert_one({**BASE, "published": True}))
    run(app_module.db.events.insert_one({**BASE, "id": "hidden", "published": False}))

    async def ask():
        async with client as c:
            return await c.get("/api/events/e1/calendar.ics?lang=fr"), await c.get("/api/events/hidden/calendar.ics")

    good, hidden = run(ask())
    assert good.status_code == 200 and good.headers["content-type"].startswith("text/calendar")
    assert b"Promenade" in good.content and hidden.status_code == 404
