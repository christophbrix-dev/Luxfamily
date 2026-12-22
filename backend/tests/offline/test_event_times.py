"""An event starts when its page says it starts.

Three communes published 11:00 to machines and 10:00 to people, and the app
believed the machine half. The markup below is theirs, shortened.
"""
from datetime import date, timedelta

import pytest

import fix_event_times as fix
import importers
from event_times import declared_times, uses_mec, visible_time

# Computed: the importer refuses dates too far off to be meant.
SOON = (date.today() + timedelta(days=30)).isoformat()

MEC = ('<div class="mec-wrap"><div class="mec-single-event-time">'
       '<h3 class="mec-time">Heure</h3><dl><dd><abbr class="mec-events-abbr">'
       '{}</abbr></dd></dl></div></div>')
JSON_LD = ('<script type="application/ld+json">{{"@context":"https://schema.org",'
           '"@type":"Event","name":"Concert","url":"{url}",'
           '"startDate":"{day}T17:00:00+01:00","endDate":"{day}"}}</script>')


class TestTheVisibleTime:
    @pytest.mark.parametrize("shown,expected", [
        ("16:00", "16:00"),
        ("20:00 - 23:00", "20:00 - 23:00"),
        ("8:00 pm - 11:30 pm", "20:00 - 23:30"),
        ("12:00 am", "00:00"),
        ("Toute la journée", ""),
    ])
    def test_it_is_read_as_a_visitor_reads_it(self, shown, expected):
        assert visible_time(MEC.format(shown)) == expected

    def test_a_page_without_the_field_says_nothing(self):
        """Rockhal: doors 17:00, show 18:00. The 17:00 must not be picked up."""
        page = "<p>Sat 09 Jan 2027 - 17:00</p><p>Doors: 17:00</p>"
        assert visible_time(page) is None and not uses_mec(page)

    def test_the_calendar_is_recognised_by_its_markup(self):
        assert uses_mec(MEC.format("16:00"))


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

    def import_with(self, app_module, run, monkeypatch, event_page):
        async def fetch(url, timeout=30.0):
            if url == self.PAGE:
                if event_page is None:
                    raise RuntimeError("weg")
                return event_page
            return '<div class="mec-wrap"></div>' + JSON_LD.format(url=self.PAGE, day=SOON)
        monkeypatch.setattr(importers, "_fetch_text", fetch)
        run(importers._import_json_ld(self.SOURCE, app_module.db))
        return run(app_module.db.events.find_one({"external_id": self.PAGE}))

    def test_the_page_beats_its_json_ld(self, app_module, run, monkeypatch):
        doc = self.import_with(app_module, run, monkeypatch, MEC.format("16:00"))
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
