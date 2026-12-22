"""An event starts when its page says it starts.

Three communes published 11:00 to machines and 10:00 to people, and the app
believed the machine half. The markup below is theirs, shortened.
"""
from datetime import date, timedelta

import pytest

import fix_event_times as fix
import importers
from event_times import declared_times, time_in_title, uses_mec, visible_time

# Computed: the importer refuses dates too far off to be meant.
SOON = (date.today() + timedelta(days=30)).isoformat()

MEC = ('<div class="mec-wrap"><div class="mec-single-event-time">'
       '<h3 class="mec-time">Heure</h3><dl><dd><abbr class="mec-events-abbr">'
       '{}</abbr></dd></dl></div></div>')
JSON_LD = ('<script type="application/ld+json">{{"@context":"https://schema.org",'
           '"@type":"Event","name":"Concert","url":"{url}",'
           '"startDate":"{day}{clock}","endDate":"{day}"}}</script>')


class TestTheVisibleTime:
    @pytest.mark.parametrize("shown,expected", [
        ("16:00", "16:00"),
        ("20:00 - 23:00", "20:00 - 23:00"),
        ("8:00 pm - 11:30 pm", "20:00 - 23:30"),
        ("12:00 am", "00:00"),
        ("Toute la journée", ""),
        ("08:00 - 18:00", ""),   # the calendar's own default: nobody set it
        ("08:00 - 17:00", "08:00 - 17:00"),
    ])
    def test_it_is_read_as_a_visitor_reads_it(self, shown, expected):
        assert visible_time(MEC.format(shown)) == expected

    def test_a_page_without_the_field_says_nothing(self):
        """Rockhal: doors 17:00, show 18:00. The 17:00 must not be picked up."""
        page = "<p>Sat 09 Jan 2027 - 17:00</p><p>Doors: 17:00</p>"
        assert visible_time(page) is None and not uses_mec(page)

    def test_the_calendar_is_recognised_by_its_markup(self):
        assert uses_mec(MEC.format("16:00"))


class TestATimeInTheTitle:
    def test_the_philharmonie_says_it_there(self):
        assert time_in_title("Chrëschtconcert | 22.12.2026 19:30", "2026-12-22") == "19:30"

    @pytest.mark.parametrize("title", [
        "Concert | 23.12.2026 19:30",   # another day
        "Lëtz sang!", "Marché 22.12.2026", "Score 22.12.2026 99:30", "",
    ])
    def test_anything_less_is_no_time(self, title):
        assert time_in_title(title, "2026-12-22") == ""


class TestDeclaredTimes:
    def test_an_ordinary_evening(self):
        assert declared_times("2027-01-09T18:00:00", "2027-01-09T20:30:00") == ("18:00 - 20:30", None)

    def test_a_night_past_midnight_is_not_all_day(self):
        assert declared_times("2027-01-16T21:00:00", "2027-01-17T02:00:00")[0] == "21:00 - 02:00"

    def test_midnight_to_midnight_has_no_time(self):
        text, last = declared_times("2026-12-24T00:00:00+01:00", "2026-12-24T23:59:59+01:00")
        assert text == "" and last.isoformat() == "2026-12-24"

    def test_a_shifted_day_ends_on_its_own_day(self):
        text, last = declared_times("2026-12-24T01:00:00+01:00", "2026-12-25T00:59:59+01:00")
        assert text == "" and last.isoformat() == "2026-12-24"

    def test_several_whole_days(self):
        text, last = declared_times("2027-01-01T00:00:00", "2027-01-03T23:59:00")
        assert text == "" and last.isoformat() == "2027-01-03"

    @pytest.mark.parametrize("start", [None, "2027-01-03", "kein DatumT"])
    def test_no_time_is_no_time(self, start):
        assert declared_times(start, None) == ("", None)


class TestTheImportersUseIt:
    SOURCE = {"id": "s", "name": "S", "url": "https://gemeng.test/events/"}
    PAGE = "https://gemeng.test/events/concert/"

    def import_with(self, app_module, run, monkeypatch, event_page, clock="T17:00:00+01:00"):
        async def fetch(url, timeout=30.0):
            if url == self.PAGE:
                if event_page is None:
                    raise RuntimeError("weg")
                return event_page
            return '<div class="mec-wrap"></div>' + JSON_LD.format(url=self.PAGE, day=SOON, clock=clock)
        monkeypatch.setattr(importers, "_fetch_text", fetch)
        run(importers._import_json_ld(self.SOURCE, app_module.db))
        return run(app_module.db.events.find_one({"external_id": self.PAGE}))

    def test_the_page_beats_its_json_ld(self, app_module, run, monkeypatch):
        doc = self.import_with(app_module, run, monkeypatch, MEC.format("16:00"))
        assert doc["time"] == "16:00"

    def test_a_page_fills_in_what_the_json_ld_leaves_out(self, app_module, run, monkeypatch):
        """Most communes declare only the day: 291 events had no time for it."""
        doc = self.import_with(app_module, run, monkeypatch, MEC.format("16:00"), clock="")
        assert doc["time"] == "16:00"

    def test_an_unreadable_page_means_no_time_not_the_wrong_one(
        self, app_module, run, monkeypatch
    ):
        assert self.import_with(app_module, run, monkeypatch, None)["time"] == ""


class TestTheRepair:
    def test_an_all_day_row_loses_its_time(self):
        row = {"time": "00:00 - 23:59", "start_date": "2027-01-01", "end_date": "2027-01-03"}
        assert fix.all_day_repair(row) == {"time": ""}

    def test_a_shifted_one_also_loses_the_extra_day(self):
        row = {"time": "02:00 - 01:59", "start_date": "2026-12-24", "end_date": "2026-12-25"}
        assert fix.all_day_repair(row) == {"time": "", "end_date": "2026-12-24"}

    @pytest.mark.parametrize("time", ["20:00 - 23:30", "21:00 - 02:00", "19:00", ""])
    def test_everything_else_is_left(self, time):
        row = {"time": time, "start_date": "2027-01-01", "end_date": "2027-01-01"}
        assert fix.all_day_repair(row) is None

    def test_a_title_fills_a_missing_time_but_never_replaces_one(self):
        row = {"title": {"de": "Concert | 22.12.2026 19:30"}, "start_date": "2026-12-22"}
        assert fix.title_repair({**row, "time": ""}) == {"time": "19:30"}
        assert fix.title_repair({**row, "time": "20:00"}) is None


class TestThePlanIsWhatGetsWritten:
    def db(self, *events):
        import mongomock
        db = mongomock.MongoClient().t
        db.events.insert_many([dict(e) for e in events])
        return db

    PLAN = [{"id": "a", "old": {"time": ""}, "new": {"time": "19:30"}}]

    def test_it_writes_the_time_and_keeps_the_old_value(self):
        db = self.db({"id": "a", "time": ""})
        assert fix.apply_plan(db, self.PLAN) == (1, 0)
        row = db.events.find_one({"id": "a"})
        assert row["time"] == "19:30" and row["time_before_visible"] == ""

    def test_an_earlier_original_is_not_overwritten(self):
        db = self.db({"id": "a", "time": "", "time_before_visible": "00:00 - 23:59"})
        fix.apply_plan(db, self.PLAN)
        assert db.events.find_one({"id": "a"})["time_before_visible"] == "00:00 - 23:59"

    def test_an_event_edited_since_is_left_alone(self):
        db = self.db({"id": "a", "time": "18:00"})
        assert fix.apply_plan(db, self.PLAN) == (0, 1)
        assert db.events.find_one({"id": "a"})["time"] == "18:00"

    def test_a_deleted_event_is_not_recreated(self):
        db = self.db({"id": "b", "time": ""})
        assert fix.apply_plan(db, self.PLAN) == (0, 1)
        assert db.events.count_documents({}) == 1
