"""A run that outlives its slot stops instead of swallowing the next ones.

launchd will not start a second copy of a job while the first is alive, and a
laptop suspends a process rather than killing it. So a run that began at 05:00
and fell asleep at 05:08 is still "running" at noon, and the noon slot is
simply skipped.

Measured over 164 completed runs: 60 of them (36 %) lived longer than ninety
minutes of wall clock, 34 lived longer than six hours, and one lived 55.9
hours and swallowed seven scheduled runs. The median run does 6.8 minutes of
actual work.

The subtlety worth a test of its own is which clock is read. asyncio.wait_for,
and anything else built on time.monotonic, measures a clock that does not
advance while a Mac is asleep — a run that slept eleven hours would show two
minutes elapsed and never trip, which is exactly the case the limit exists
for.
"""
from datetime import datetime, timedelta, timezone

import run_importers


NOW = datetime(2026, 12, 21, 12, 0, tzinfo=timezone.utc)


def ago(**kwargs) -> datetime:
    return NOW - timedelta(**kwargs)


class TestWhenTheSlotIsGivenBack:
    def test_a_fresh_run_carries_on(self):
        assert run_importers.past_deadline(NOW, NOW, 90) is False

    def test_a_typical_run_is_nowhere_near_it(self):
        """6.8 minutes is the median."""
        assert run_importers.past_deadline(ago(minutes=7), NOW, 90) is False

    def test_a_long_but_allowed_run_carries_on(self):
        assert run_importers.past_deadline(ago(minutes=89), NOW, 90) is False

    def test_one_minute_past_the_limit_stops(self):
        assert run_importers.past_deadline(ago(minutes=91), NOW, 90) is True

    def test_the_fifty_six_hour_run_stops(self):
        """The worst one in the log. It cost seven scheduled runs."""
        assert run_importers.past_deadline(ago(hours=56), NOW, 90) is True


class TestItReadsTheWallClock:
    def test_the_limit_is_ninety_minutes(self):
        assert run_importers.WALL_CLOCK_LIMIT_MINUTES == 90.0

    def test_the_check_compares_two_datetimes_not_a_monotonic_counter(self):
        """time.monotonic() is still used elsewhere — for how long the run
        *worked*, which is a different question and must not be confused with
        this one.

        Read with the docstring removed. The prose there names the clock it
        rejects, on purpose; matching the raw source would make that
        explanation a failure and teach the next person to delete it.
        """
        import ast
        import inspect
        tree = ast.parse(inspect.getsource(run_importers.past_deadline).strip())
        fn = tree.body[0]
        if (fn.body and isinstance(fn.body[0], ast.Expr)
                and isinstance(fn.body[0].value, ast.Constant)):
            fn.body = fn.body[1:]
        body = ast.unparse(fn)
        assert "monotonic" not in body
        assert "now - started" in body

    def test_the_watchdog_asks_with_the_wall_clock_too(self):
        import inspect
        src = inspect.getsource(run_importers._run_with_deadline)
        assert "datetime.now(timezone.utc)" in src
        assert "asyncio.wait_for" not in src

    def test_it_wakes_often_enough_to_notice(self):
        """Suspended with the machine, it wakes when the machine does."""
        import inspect
        assert "timeout=30" in inspect.getsource(run_importers._run_with_deadline)


class TestStoppingIsSafe:
    def test_the_lease_is_released_on_the_way_out(self):
        """run_once releases in a finally, which a cancellation runs through."""
        import importer_run
        import inspect
        src = inspect.getsource(importer_run.run_once)
        assert "finally:" in src
        assert "release_lease" in src.split("finally:")[1]

    def test_the_run_reports_that_it_gave_up_rather_than_finished(self):
        """A truncated run logged as "Done" would read as a healthy crawl that
        found almost nothing — the sort of quiet wrong answer this project
        keeps collecting."""
        import inspect
        src = inspect.getsource(run_importers.main_async)
        assert "gave_up" in src
        assert "Stopped after" in src

    def test_what_was_crawled_is_still_counted(self):
        import inspect
        src = inspect.getsource(run_importers.main_async)
        assert "Up to then" in src
