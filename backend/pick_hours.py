"""Is it open today? For the places of the rain list, read anew every day.

"It rains, where to?" was answered with fifteen places and the advice to call.
The tourist office prints the hours of each day for a week ahead, holidays
included, and that is what a family wants: today, from when to when.

Kept by day and never as a rule: what was read for Saturday says nothing about
the one after. A place whose page contradicts its owner's is not on the list:
for Redange's pool the tourist office says "closed" all week, and it is open.
"""
from __future__ import annotations

import argparse
import asyncio
import logging
import re
from datetime import date, datetime, timedelta, timezone
from typing import Dict, Optional
from zoneinfo import ZoneInfo

from bs4 import BeautifulSoup
from dateutil.easter import easter

from crawler_utils import describe_exception, polite_get

logger = logging.getLogger("lux-backend.pick_hours")

_VISIT = "https://www.visitluxembourg.com/place/"
# The id in frontend/src/data/picks.ts, and the page with the days on it.
# Left out: fun-city prints three overlapping spans for its three houses, and
# PiKo opens at 11:30 by its own page, where the tourist office has ten o'clock.
PAGES: Dict[str, str] = {
    "all-in": f"{_VISIT}all-in-family-fun-center-heiderscheid",
    "arkadium": f"{_VISIT}arkadium",
    "beaufort": f"{_VISIT}indoor-playground-and-bowling-center",
    "les-thermes": f"{_VISIT}les-thermes",
    "aquasud": f"{_VISIT}aquasud",
    "aquanatour": f"{_VISIT}pool-complex-aquanatour",
    "wiltz-pool": f"{_VISIT}swimming-pool-wiltz",
}
# MIGO's own page: the days of the holidays one by one, and what is usual below.
MIGO = "https://www.migo.lu/"
PAGES["migo"] = MIGO
# A page with one sentence for every day of the year. It says nothing about
# holidays, and the app names it as the source.
FUUSSEKAUL = "https://www.fuussekaul.lu/en/for-kids/indoor-playground"
PAGES["fuussekaul"] = FUUSSEKAUL
# The bowling goes on past midnight; "Play-In an Werktagen bis 20:00" is theirs.
CHILDREN_UNTIL_ON_WEEKDAYS = {"all-in": "20:00"}
AGAIN_AFTER = timedelta(hours=10)
_DAY = re.compile(r"(\d{2})\.(\d{2})\.(20\d{2})\s*:\s*((?:\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}[\s,]*)+)")
_SPAN = re.compile(r"(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})")


def days_on_page(html: str, today: date) -> Optional[Dict[str, str]]:
    """{"2027-01-02": "10:00-20:00", "2027-01-04": ""} for the seven days from
    today; "" is closed. None when the page does not print such a week."""
    text = re.sub(r"\s+", " ", BeautifulSoup(html or "", "lxml").get_text(" "))
    found: Dict[str, str] = {}
    for day, month, year, spans in _DAY.findall(text):
        found.setdefault(f"{year}-{month}-{day}", ",".join(f"{a.zfill(5)}-{b.zfill(5)}" for a, b in _SPAN.findall(spans)))
    week = [(today + timedelta(days=n)).isoformat() for n in range(7)]
    # Open on none of the seven days is as likely a page nobody keeps up.
    if not any(day in found for day in week):
        return None
    # A closed day is printed without its date: "Sunday Closed". One the page does
    # not name at all stays unknown.
    shut = {name.lower() for name in re.findall(r"\b([A-Z][a-z]+day) Closed\b", text)}
    return {day: found.get(day, "") for day in week
            if day in found or f"{date.fromisoformat(day):%A}".lower() in shut}


_WEEKDAYS = ("lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche")
_HOUR = r"(\d{1,2})h(\d{2})\s*-\s*(\d{1,2})h(\d{2})"


def _span(hours: re.Match) -> str:
    a, b, c, d = hours.groups()[-4:]
    return f"{int(a):02d}:{b}-{int(c):02d}:{d}"


def migo_days(html: str, today: date) -> Optional[Dict[str, str]]:
    """"02.01.-03.01.2027 - 10h00-18h00" counts for those days, and for all others
    "Mardi, Mercredi & Jeudi 13h00 - 18h00". A public holiday that is not named
    is left out: nobody says whether the usual hours count then."""
    text = re.sub(r"\s+", " ", BeautifulSoup(html or "", "lxml").get_text(" "))
    special: Dict[str, str] = {}
    for m in re.finditer(r"(?:(\d{2})\.(\d{2})\.(?:20\d{2})?\s*-\s*)?(\d{2})\.(\d{2})\.(20\d{2}) - (FERMÉ|" + _HOUR.replace("(", "(?:") + ")", text):
        day1, month1, day2, month2, year, hours = m.groups()
        last = date(int(year), int(month2), int(day2))
        first = date(last.year - (1 if month1 and int(month1) > last.month else 0), int(month1), int(day1)) if day1 else last
        span = re.search(_HOUR, hours)
        for n in range(min((last - first).days, 60) + 1):
            special[(first + timedelta(days=n)).isoformat()] = _span(span) if span else ""
    usual: Dict[int, str] = {}
    habit = re.search(r"ouverture habituelles(.{0,200})", text, re.I)
    for m in re.finditer(r"((?:(?:" + "|".join(_WEEKDAYS) + r")[\s,&]*)+)" + _HOUR, habit.group(1) if habit else "", re.I):
        for name in re.findall("|".join(_WEEKDAYS), m.group(1).lower()):
            usual[_WEEKDAYS.index(name)] = _span(m)
    if len(usual) < 3:
        return None
    week = [today + timedelta(days=n) for n in range(7)]
    # A day of this week is named in a way we do not read: then something is
    # different, and the usual hours are no answer for any of them.
    named = {f"{y}-{m}-{d}" for d, m, y in re.findall(r"(\d{2})\.(\d{2})\.(20\d{2})", text)}
    if any(day.isoformat() in named and day.isoformat() not in special for day in week):
        return {day.isoformat(): special[day.isoformat()] for day in week if day.isoformat() in special}
    return {day.isoformat(): special.get(day.isoformat(), usual.get(day.weekday(), "")) for day in week
            if day.isoformat() in special or not is_public_holiday(day)}


_DAILY = re.compile(r"open daily from (\d{1,2}):(\d{2}) ?(AM|PM) ?[-–] ?(\d{1,2}):(\d{2}) ?(AM|PM)", re.I)


def daily(html: str, today: date) -> Optional[Dict[str, str]]:
    """"open daily from 10:00 AM - 8:00 PM" for the week ahead. Said twice and
    differently it is no answer, and a public holiday is left out."""
    text = re.sub(r"\s+", " ", BeautifulSoup(html or "", "lxml").get_text(" "))
    said = set(_DAILY.findall(text))
    if len(said) != 1:
        return None
    a, b, am, c, d, pm = said.pop()
    hours = f"{int(a) % 12 + (12 if am.upper() == 'PM' else 0):02d}:{b}-{int(c) % 12 + (12 if pm.upper() == 'PM' else 0):02d}:{d}"
    week = [today + timedelta(days=n) for n in range(7)]
    # Nor on the days families go out and houses keep other hours: the same as in
    # isHoliday, frontend/src/utils/openingHours.ts.
    return {day.isoformat(): hours for day in week if not (
        is_public_holiday(day) or (day.month == 12 and day.day >= 24) or (day - easter(day.year)).days in (0, 49))}


def is_public_holiday(day: date) -> bool:
    if (day.month, day.day) in ((1, 1), (5, 1), (5, 9), (6, 23), (8, 15), (11, 1), (12, 25), (12, 26)):
        return True
    return (day - easter(day.year)).days in (1, 39, 50)


def _cut(hours: str, end: str) -> str:
    """Every span that goes on after `end`, or past midnight, stops there; the others stay."""
    spans = [span.split("-") for span in hours.split(",") if span]
    return ",".join(f"{a}-{end if b > end or b <= a else b}" for a, b in spans if a < end)


def read_days(pick: str, html: str, today: date) -> Optional[Dict[str, str]]:
    days = {"migo": migo_days, "fuussekaul": daily}.get(pick, days_on_page)(html, today)
    end = CHILDREN_UNTIL_ON_WEEKDAYS.get(pick)
    if not days or not end:
        return days
    return {day: _cut(hours, end) if date.fromisoformat(day).weekday() < 5 else hours for day, hours in days.items()}


async def read_pick_hours(db, now: Optional[datetime] = None) -> Dict[str, int]:
    """Read what is older than half a day. A page that fails keeps its old days:
    they are dated, and the app shows today's only."""
    now = now or datetime.now(timezone.utc)
    today = now.astimezone(ZoneInfo("Europe/Luxembourg")).date()
    tally = {"read": 0, "without": 0, "unread": 0}
    fresh = {d["id"] async for d in db.pick_hours.find({"read_at": {"$gt": (now - AGAIN_AFTER).isoformat()}}, {"id": 1})}
    for pick, url in PAGES.items():
        if pick in fresh:
            continue
        try:
            days = read_days(pick, (await polite_get(url, timeout=30)).text, today)
        except Exception as exc:
            logger.info("Hours of %s not readable: %s", pick, describe_exception(exc))
            tally["unread"] += 1
            continue
        tally["read" if days else "without"] += 1
        await db.pick_hours.update_one(
            {"id": pick}, {"$set": {"id": pick, "days": days or {}, "source_url": url, "read_at": now.isoformat()}}, upsert=True)
    return tally


async def _show() -> None:
    today = datetime.now(ZoneInfo("Europe/Luxembourg")).date()
    for pick, url in PAGES.items():
        try:
            print(pick, read_days(pick, (await polite_get(url, timeout=30)).text, today))
        except Exception as exc:
            print(pick, describe_exception(exc))


async def _store() -> None:
    from motor.motor_asyncio import AsyncIOMotorClient

    from db_config import mongo_settings
    url, name = mongo_settings()
    print(await read_pick_hours(AsyncIOMotorClient(url)[name]))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--write", action="store_true", help="store what is read")
    asyncio.run(_store() if parser.parse_args().write else _show())
