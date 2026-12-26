"""The check has to notice what nobody noticed over Christmas 2026."""
from datetime import datetime

from healthcheck import crawler_report, data_report, finished_runs

LOG = """\
2026-12-18 05:07:00 INFO    run_importers: Done in 7.0 min: events=1 (±0)
2026-12-25 18:00:05 INFO    run_importers: Start: events=3516, upcoming=805
2026-12-25 18:07:49 INFO    run_importers: Done in 7.7 min: events=3516 (±0)
2026-12-26 08:16:16 WARNING run_importers: Stopped after 1.3 min of work (183.8 min wall clock)
2026-12-26 08:16:16 INFO    run_importers: Up to then: events=3516 (±0)
""".splitlines()


def test_only_the_end_of_a_run_counts_and_only_this_week():
    assert finished_runs(LOG, "2026-12-19") == [
        ("2026-12-25 18:07", True), ("2026-12-26 08:16", False)]


def test_an_interrupted_run_is_named():
    report = crawler_report(finished_runs(LOG, "2026-12-19"), datetime(2026, 12, 26, 9))
    assert report == ["1 von 2 Läufen vollständig", "  abgebrochen: 2026-12-26 08:16"]


def test_a_day_without_a_full_run_is_a_warning():
    report = crawler_report(finished_runs(LOG, "2026-12-19"), datetime(2026, 12, 26, 20))
    assert report[-1].startswith("WARNUNG: letzter vollständiger Lauf 2026-12-25 18:07")


def test_no_run_at_all_is_a_warning_not_silence():
    assert crawler_report([], datetime(2026, 12, 26))[0].startswith("WARNUNG")


def test_only_interrupted_runs_is_a_warning():
    assert "WARNUNG: kein Lauf kam durch" in crawler_report(
        [("2026-12-26 08:16", False)], datetime(2026, 12, 26, 9))


def test_a_run_that_was_killed_leaves_no_last_line():
    log = ["2026-10-30 18:00:05 INFO    run_importers: Start: events=1",
           "2026-10-31 05:00:06 INFO    run_importers: Start: events=1",
           "2026-10-31 05:07:00 INFO    run_importers: Done in 7.0 min",
           "2026-10-31 12:00:09 ERROR   run_importers: Database not reachable (X) — nothing was crawled.",
           "2026-10-31 18:00:05 INFO    run_importers: Start: events=1"]
    assert finished_runs(log, "2026-10-30") == [
        ("2026-10-30 18:00", False), ("2026-10-31 05:07", True), ("2026-10-31 12:00", False)]


class _Table:
    def __init__(self, rows):
        self.rows = rows

    def find(self, _query):
        return iter(self.rows)

    def count_documents(self, _query):
        return len(self.rows)


class _Db:
    events = _Table([{"title": {"de": "Konzert"}, "time": "", "image": "p.jpg", "category": ["Music"],
                      "lat": 49.6, "status": "gone"}])
    places = _Table([])
    sources = _Table([{"name": "A", "last_status": "ok"}, {"name": "B", "last_status": "no_events"},
                      {"name": "C", "last_status": "error"}])


def test_the_gaps_are_counted_and_an_empty_calendar_is_no_fault():
    report = data_report(_Db, "2026-12-26")
    assert "  ohne Uhrzeit: 1" in report and "  ohne Bild: 0" in report
    assert report[-3:] == ["Aktive Quellen ohne Events: 1", "Aktive Quellen mit Fehler: 1", "  C: error"]
