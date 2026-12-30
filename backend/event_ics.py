"""One event as a calendar entry the phone can open.

Only what we know goes in. An event without a time becomes a whole-day entry
rather than one at midnight, and without an end no end is made up.
"""
from __future__ import annotations

import re
from datetime import date, datetime, timedelta
from typing import Any, Dict
from zoneinfo import ZoneInfo

from icalendar import Calendar, Event

LUXEMBOURG = ZoneInfo("Europe/Luxembourg")
_CLOCK = re.compile(r"\b([01]?\d|2[0-3]):([0-5]\d)\b")


def _text(value: Any, lang: str) -> str:
    if not isinstance(value, dict):
        return str(value or "")
    return value.get(lang) or value.get("de") or value.get("en") or value.get("fr") or ""


def event_ics(doc: Dict[str, Any], lang: str = "de") -> bytes:
    start = date.fromisoformat(doc["start_date"])
    end = date.fromisoformat(doc.get("end_date") or doc["start_date"])
    clocks = [(int(h), int(m)) for h, m in _CLOCK.findall(doc.get("time") or "")][:2]

    entry = Event()
    entry.add("uid", f"{doc['id']}@watelo")
    entry.add("dtstamp", datetime.now(ZoneInfo("UTC")))
    entry.add("summary", _text(doc.get("title"), lang))
    if clocks and end <= start:
        def at(clock):
            return datetime(start.year, start.month, start.day, *clock, tzinfo=LUXEMBOURG).astimezone(ZoneInfo("UTC"))
        entry.add("dtstart", at(clocks[0]))
        if len(clocks) == 2:
            # "20:00 - 01:00" ends the next morning.
            closes = at(clocks[1])
            entry.add("dtend", closes if closes > at(clocks[0]) else closes + timedelta(days=1))
    else:
        entry.add("dtstart", start)
        entry.add("dtend", max(start, end) + timedelta(days=1))   # the first day it is over
    where = ", ".join(dict.fromkeys(filter(None, (
        doc.get("venue"), doc.get("venue_address"), doc.get("town")))))
    if where:
        entry.add("location", where)
    page = str(doc.get("external_id") or "")
    if page.startswith(("http://", "https://")):
        entry.add("url", page)

    calendar = Calendar()
    calendar.add("prodid", "-//Wat Elo?//LB")
    calendar.add("version", "2.0")
    calendar.add_component(entry)
    return calendar.to_ical()
