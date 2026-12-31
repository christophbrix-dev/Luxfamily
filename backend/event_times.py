"""When an event starts — read from what its page shows, not only what it declares.

Several commune sites run the same WordPress calendar (Modern Events Calendar).
Its page for visitors says "Heure 10:00" and its JSON-LD, the part machines
read, says 11:00+01:00. In Ell, Hosingen and Esch-sur-Sûre every event checked
was one hour late in the app. A family arriving at eleven for a ten o'clock
start is the worst thing this app can do to somebody.

No offset is subtracted anywhere. Helperknapp uses the same plugin and is
right, and Rockhal prints an earlier time than its JSON-LD because doors open
an hour before the show. "Take off an hour" would have broken 103 correct
times. So the visible time is read, and only from this plugin's own field.
"""
from __future__ import annotations

import re
from datetime import date, datetime, timedelta
from typing import Any, Optional, Tuple

from bs4 import BeautifulSoup
from dateutil import parser as dateutil_parser

_CLOCK = re.compile(r"\b(\d{1,2})[:hH](\d{2})\s*([ap]m)?\b", re.IGNORECASE)
_CALENDAR = re.compile(r"""class=["'][^"']*\bmec-""")
# "Chrëschtconcert | 22.12.2026 19:30" — the Philharmonie's page titles.
_IN_TITLE = re.compile(r"\b(\d{1,2})\.(\d{1,2})\.(\d{4}),?\s+(\d{1,2}):(\d{2})\b")
# What Modern Events Calendar fills in when nobody sets a time. In Tandel a
# winter concert ran "08:00 - 18:00". Now and then it may be meant; there is no
# telling, and a page that says nothing is better than one that is ten hours off.
_NOBODY_SET_IT = "08:00 - 18:00"
_DAY = timedelta(days=1)
_MINUTE = timedelta(minutes=1)


def uses_mec(html: str) -> bool:
    """Is this page built by the calendar whose JSON-LD cannot be trusted?"""
    return bool(_CALENDAR.search(html or ""))


def visible_time(html: str) -> Optional[str]:
    """"20:00 - 23:00" as the visitor reads it.

    "" when the page has the field but no usable time in it ("Toute la
    journée", or the calendar's untouched default), None when it has no such
    field and says nothing either way.
    """
    field = BeautifulSoup(html or "", "html.parser").select_one(".mec-single-event-time")
    if field is None:
        return None
    clocks = []
    for hour, minute, half in _CLOCK.findall(field.get_text(" ")):
        h = int(hour)
        if half:
            h = h % 12 + (12 if half.lower() == "pm" else 0)
        if h < 24 and int(minute) < 60:
            clocks.append(f"{h:02d}:{minute}")
    shown = " - ".join(clocks[:2])
    return "" if shown == _NOBODY_SET_IT else shown


def one_time(shown: str) -> str:
    """"20:00 - 20:00" is a beginning and no end."""
    begins, _, ends = (shown or "").partition(" - ")
    return begins if begins == ends else shown


def time_in_title(title: str, start_date: str) -> str:
    """The time written behind the date in a title, when it is this date.

    129 Philharmonie concerts had no time in the app while their own titles
    said "19:30". A title naming another day says nothing about this one.
    """
    match = _IN_TITLE.search(title or "")
    if not match:
        return ""
    day, month, year, hour, minute = map(int, match.groups())
    if f"{year:04d}-{month:02d}-{day:02d}" != start_date or hour > 23 or minute > 59:
        return ""
    return f"{hour:02d}:{minute:02d}"


def is_all_day(start: datetime, end: datetime) -> bool:
    """From midnight to a minute before midnight, or that same span shifted.

    Schieren's calendar writes a day as 01:00 to 00:59:59 — the same time zone
    slip — so the length is what identifies it, not the hour.
    """
    span = end.replace(tzinfo=None) - start.replace(tzinfo=None)
    if span <= timedelta(0):
        return False
    return span % _DAY >= _DAY - _MINUTE or (
        span % _DAY == timedelta(0) and start.hour == start.minute == 0
    )


def declared_times(start: Any, end: Any) -> Tuple[str, Optional[date]]:
    """(time text, corrected last day) from JSON-LD startDate and endDate.

    An all-day event has no time: "00:00 - 23:59" on a card reads like a
    midnight opening. Its last day is moved back by the same shift the start
    has, or a one-day event would claim to run into the next.
    """
    def parse(value: Any) -> Optional[datetime]:
        if not (isinstance(value, str) and "T" in value):
            return None
        try:
            return dateutil_parser.parse(value)
        except (ValueError, OverflowError):
            return None

    begins, ends = parse(start), parse(end)
    if begins is None:
        return "", None
    if ends is None:
        return begins.strftime("%H:%M"), None
    if is_all_day(begins, ends):
        shift = timedelta(hours=begins.hour, minutes=begins.minute)
        last = ends.replace(tzinfo=None) - shift - timedelta(seconds=1)
        return "", last.date()
    return f"{begins:%H:%M} - {ends:%H:%M}", None
