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
# "13:30" or "20:00 - 01:00", and nothing else: in "Doors 19:00, start 20:00" the
# second is no end, so such a text goes into the description as it stands.
_TIMES = re.compile(r"([01]?\d|2[0-3]):([0-5]\d)(?:\s*[-–]\s*([01]?\d|2[0-3]):([0-5]\d))?")
_CALLED_OFF = {"cancelled": "Abgesagt / Annulé", "postponed": "Verschoben / Reporté", "gone": "?"}


def _text(value: Any, lang: str) -> str:
    if not isinstance(value, dict):
        return str(value or "")
    # As the app does it: Portuguese falls back to French.
    order = (lang, "fr", "de", "en") if lang == "pt" else (lang, "de", "en", "fr")
    return next((value[key] for key in order if value.get(key)), "")


def event_ics(doc: Dict[str, Any], lang: str = "de") -> bytes:
    start = date.fromisoformat(doc["start_date"])
    end = date.fromisoformat(doc.get("end_date") or doc["start_date"])
    stated = (doc.get("time") or "").strip()
    match = _TIMES.fullmatch(stated)
    begins = (int(match[1]), int(match[2])) if match else None
    ends = (int(match[3]), int(match[4])) if match and match[3] else None
    if ends == begins:
        ends = None   # "20:00 - 20:00" is a form that asked for an end
    # A concert until one in the morning ends on the next day and is one evening.
    one_evening = end <= start or (end == start + timedelta(days=1) and bool(ends) and ends < begins)

    entry = Event()
    entry.add("uid", f"{doc['id']}@watelo")
    entry.add("dtstamp", datetime.now(ZoneInfo("UTC")))
    title = _text(doc.get("title"), lang)
    called_off = _CALLED_OFF.get(doc.get("status") or "")
    entry.add("summary", f"{called_off}: {title}" if called_off else title)
    if doc.get("status") == "cancelled":
        entry.add("status", "CANCELLED")
    if begins and one_evening:
        def at(clock, day=start):
            return datetime(day.year, day.month, day.day, *clock, tzinfo=LUXEMBOURG).astimezone(ZoneInfo("UTC"))
        entry.add("dtstart", at(begins))
        if ends:
            entry.add("dtend", at(ends, start + timedelta(days=1) if ends < begins else start))
    else:
        entry.add("dtstart", start)
        entry.add("dtend", max(start, end) + timedelta(days=1))   # the first day it is over
        if stated:
            entry.add("description", stated)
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
