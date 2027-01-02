"""Looking again at what we already hold.

The danger is not missing a change but inventing one: a weekly event's page
shows its next date, a page under repair shows nothing, and an archive page
shows last year. None of those may move or hide an event.
"""
import asyncio
from collections import Counter
from datetime import datetime, timedelta, timezone

import httpx
import pytest

import refresh_events as again

NOW = datetime(2026, 12, 22, 12, tzinfo=timezone.utc)
TODAY = "2026-12-22"
# The scheduled pass reads the real clock.
SOON = (datetime.now(timezone.utc) + timedelta(days=30)).date().isoformat()
URL = "https://haus.test/shows/abba/"


def page(name="ABBA Gold", start="2027-01-16T16:30:00", end="2027-01-16T23:00:00", status="EventScheduled"):
    return ('<script type="application/ld+json">{"@type":"Event","name":"%s","startDate":"%s","endDate":"%s",'
            '"eventStatus":"https://schema.org/%s"}</script>' % (name, start, end, status))


def event(**over):
    return {"_id": 1, "id": "e", "title": {"de": "ABBA Gold"}, "start_date": "2027-01-16", "end_date": "2027-01-16",
            "time": "04:00 - 22:30", "external_id": URL, "source_name": "Haus", **over}


def look(docs, html):
    async def read(url):
        if isinstance(html, Exception):
            raise html
        return html
    return [new for _, new in asyncio.run(again.look_again(docs, read, NOW, Counter()))]


def answer(code):
    request = httpx.Request("GET", URL)
    return httpx.HTTPStatusError("x", request=request, response=httpx.Response(code, request=request))


class TestWhatChanges:
    def test_a_new_time(self):
        assert look([event()], page()) == [{"time": "16:30 - 23:00"}]

    def test_a_new_day(self):
        (new,) = look([event(time="16:30 - 23:00")], page(start="2027-02-20T16:30:00", end="2027-02-20T23:00:00"))
        assert new == {"start_date": "2027-02-20", "end_date": "2027-02-20"}

    @pytest.mark.parametrize("html,status", [
        (page(status="EventCancelled"), "cancelled"), (page(name="ANNULÉ – ABBA Gold"), "cancelled"),
        (page(name="ABBA Gold (ofgesot)"), "cancelled"), (page(status="EventPostponed"), "postponed"),
    ])
    def test_called_off(self, html, status):
        assert look([event(time="16:30 - 23:00")], html) == [{"status": status}]

    def test_the_last_seat_went(self):
        (new,) = look([event(time="16:30 - 23:00")], page(name="ABBA Gold (AUSGEBUCHT)"))
        assert new == {"title": {"de": "ABBA Gold (ausgebucht)"}, "seats_read": True}
        assert look([event(time="16:30 - 23:00", title={"de": "ABBA Gold (ausgebucht)"})], page(name="ABBA Gold (AUSGEBUCHT)")) == [{}]

    def test_each_language_keeps_its_words_and_seats_come_back(self):
        stored = {"de": "ABBA Gold", "fr": "ABBA en or"}
        (full,) = look([event(time="16:30 - 23:00", title=stored)], page(name="ABBA Gold - sold out"))
        assert full["title"] == {"de": "ABBA Gold (ausgebucht)", "fr": "ABBA en or (complet)"}
        assert look([event(time="16:30 - 23:00", title=full["title"], seats_read=True)], page()) == [{"title": stored, "seats_read": False}]
        # The calendar said it and the page does not: it stays.
        assert look([event(time="16:30 - 23:00", title=full["title"])], page()) == [{}]
        # Renamed: that is for a person to look at.
        assert look([event(time="16:30 - 23:00", title=stored)], page(name="Etwas anderes (ausgebucht)")) == [{}]

    def test_an_age_beside_the_text(self):
        html = page() + "<p>Alter: 3 bis 6 Jahre</p>"
        (new,) = look([event(time="16:30 - 23:00", age_source="source", age_min=6)], html)
        assert (new["age_min"], new["age_max"], new["age_source"]) == (3, 6, "event")
        assert look([event(time="16:30 - 23:00", age_source="event", age_min=5)], html) == [{}]

    def test_on_again(self):
        assert look([event(time="16:30 - 23:00", status="cancelled")], page()) == [{"status": ""}]


class TestWhatDoesNot:
    same = event(time="16:30 - 23:00")

    def test_the_same_page(self):
        assert look([self.same], page()) == [{}]

    def test_a_page_that_no_longer_mentions_a_time(self):
        assert look([self.same], page(start="2027-01-16", end="2027-01-16")) == [{}]

    def test_a_page_about_last_year(self):
        assert look([self.same], page(start="2026-01-16T20:00:00", end="2026-01-16T23:00:00")) == [{}]

    def test_a_weekly_event_showing_its_next_date(self):
        docs = [event(id="a", start_date="2027-01-16"), event(id="b", start_date="2027-01-23", end_date=None)]
        assert "start_date" not in look(docs, page())[1]

    def test_a_page_with_several_events(self):
        assert look([self.same], page(name="Queen") + page(name="Genesis")) == [{}]

    def test_but_ours_among_them_is_found(self):
        assert look([event()], page(name="Queen") + page()) == [{"time": "16:30 - 23:00"}]

    @pytest.mark.parametrize("html", ["<html></html>", answer(500), answer(403), OSError("timeout")])
    def test_a_page_that_says_nothing(self, html):
        assert all(new == {} for new in look([self.same], html))


class TestAPageThatIsGone:
    def test_once_is_not_enough(self):
        assert look([event()], answer(404)) == [{"page_gone_since": NOW.isoformat()}]

    def test_an_address_that_only_goes_in_circles_is_gone_too(self):
        loop = httpx.TooManyRedirects("x", request=httpx.Request("GET", URL))
        assert look([event()], loop) == [{"page_gone_since": NOW.isoformat()}]

    def test_a_day_later_it_is(self):
        since = (NOW - timedelta(days=2)).isoformat()
        assert look([event(page_gone_since=since)], answer(404)) == [{"status": "gone"}]

    def test_and_it_can_come_back(self):
        doc = event(time="16:30 - 23:00", page_gone_since="2026-12-01T00:00:00+00:00", status="gone")
        assert look([doc], page()) == [{"page_gone_since": None, "status": ""}]


class TestANewWebsite:
    """Most of a site changing at once is the site, not its events."""
    since = (NOW - timedelta(days=2)).isoformat()

    def docs(self, n):
        return [event(id=str(i), external_id=f"{URL}{i}", page_gone_since=self.since) for i in range(n)]

    def test_all_addresses_dead_hides_nothing(self):
        assert look(self.docs(5), answer(404)) == [{}] * 5

    def test_every_page_showing_one_day_moves_nothing(self):
        html = page(start="2027-02-20T16:30:00", end="2027-02-20T23:00:00")
        assert not any("start_date" in new for new in look(self.docs(5), html))

    def test_two_are_still_believed(self):
        assert look(self.docs(2), answer(404)) == [{"status": "gone"}] * 2


class TestTheScheduledPass:
    def seed(self, app_module, run, **over):
        run(app_module.db.events.insert_one({"published": True, **event(**over)}))

    def test_it_writes_the_change_and_what_it_replaced(self, app_module, run):
        self.seed(app_module, run, start_date=SOON, end_date=SOON,
                  time="16:30 - 23:00", checked_at="2026-01-01T00:00:00+00:00")

        async def read(url):
            return page(start=f"{SOON}T16:30:00", end=f"{SOON}T23:00:00", status="EventCancelled")
        assert run(again.refresh_due(app_module.db, read))["changed"] == 1
        row = run(app_module.db.events.find_one({"id": "e"}))
        assert row["status"] == "cancelled" and row["checked_at"]
        assert [(c["field"], c["old"]) for c in row["changes"]] == [("status", None)]

    def test_it_asks_for_a_limited_number_of_pages(self, app_module, run):
        for i in range(5):
            self.seed(app_module, run, _id=i, id=str(i), start_date=SOON, external_id=f"{URL}{i}",
                      checked_at="2026-01-01T00:00:00+00:00")
        asked = []

        async def read(url):
            asked.append(url)
            return page()
        run(again.refresh_due(app_module.db, read, limit=2))
        assert len(asked) == 2

    def test_it_waits_for_the_first_pass_somebody_looked_at(self, app_module, run):
        self.seed(app_module, run, start_date=SOON)

        async def read(url):
            raise AssertionError("must not ask anybody")
        assert not run(again.refresh_due(app_module.db, read))

    @pytest.mark.parametrize("day,hours,expected", [
        ("2026-12-24", 21, True), ("2026-12-24", 5, False), ("2027-01-03", 30, False),
        ("2027-01-03", 50, True), ("2027-05-01", 24 * 10, False), ("2027-05-01", 24 * 15, True),
    ])
    def test_the_sooner_the_more_often(self, day, hours, expected):
        checked = (NOW - timedelta(hours=hours)).isoformat()
        assert again.due({"start_date": day, "checked_at": checked}, NOW) is expected


def test_the_list_says_cancelled_and_drops_what_is_gone(app_module, client, run):
    from tests.offline.test_unknown_price_and_age import get, make_event
    for i, status in enumerate(("", "cancelled", "gone")):
        run(app_module.db.events.insert_one(make_event(
            id=str(i), status=status, title={k: f"T{i}" for k in ("en", "de", "fr")})))
    assert {e["id"]: e["status"] for e in get(client, run, "/api/events").json()} == {"0": "", "1": "cancelled"}
