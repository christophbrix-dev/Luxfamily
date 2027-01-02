"""The time a page prints directly behind the event's own date.

Many pages declare a day and no time, while the visitor reads "ven. 08.01.27 —
21h00". Pages are also full of times that are not this event's: opening hours,
phone hours, the next five events in the margin. So a time counts only when it
stands right behind this event's own date, and only when the page does not
contradict itself.
"""
from __future__ import annotations

import re
from datetime import date, timedelta
from typing import List, Tuple

from bs4 import BeautifulSoup

_MONTHS = (
    "jan(?:uar|uary|vier|v)?", "feb(?:ruar|ruary)?|f[ée]v(?:rier)?|februar", "m(?:ar(?:ch|s|z)?|ärz|äerz|aerz)",
    "a(?:pr(?:il|ëll)?|vr(?:il)?|brëll)", "ma[iy]|mee", "jun[ie]?|juin", "jul[iy]?|juil(?:let)?",
    "aug(?:ust)?|ao[uû]t", "sep(?:t(?:ember|embre)?)?", "o[ck]t(?:ober|obre)?", "nov(?:ember|embre)?",
    "de[cz](?:ember)?|d[ée]c(?:embre)?|dezember",
)
# "20:30", "20h30", "20.30", "20h", "20 Uhr" — but not "20.02" of "20.02.2027".
_CLOCK = r"(\d{1,2})(?:\s?[:hH]\s?(\d{2})(?!\d)|\.(\d{2})(?![\d]|\.\d)|\s?(?:h|H|Uhr|Auer)\b)"
_LEAD = r"[\s,;|()—–-]*(?:(?:um|ab|vun|von|à partir de|dès|de|à|at|from|op)\s+)?"
_UNTIL = r"\s*(?:Uhr|Auer|h)?\s*(?:[—–-]|bis|à|to|until|au)\s*"
# What follows belongs to other events.
_OTHERS = re.compile(
    r"related events|autres dates|weitere termine|other dates|vous pourriez aussi|you may also|das könnte|à lire aussi|autres événements|"
    r"weitere veranstaltungen|prochains événements|upcoming events", re.IGNORECASE)


def _date_pattern(day: date) -> str:
    d, m, y = day.day, day.month, day.year
    year = rf"(?:{y}|{y % 100:02d})(?!\d)"
    return (rf"(?<![\d.])0?{d}(?:\s?[./-]\s?0?{m}\s?[./-]\s?{year}"
            rf"|(?:\.|er|st|nd|rd|th)?\s+(?:{_MONTHS[m - 1]})\.?,?\s+{year})")


def _clock(hour: str, *minutes: str) -> str:
    minute = next((m for m in minutes if m), "00")
    return f"{int(hour):02d}:{minute}" if int(hour) < 24 and int(minute) < 60 else ""


def times_behind_date(text: str, start_date: str) -> List[Tuple[str, str]]:
    """Every (start, end) printed right behind this date; end may be ""."""
    day = date.fromisoformat(start_date)
    last = f"(?:(?:{_date_pattern(day)}|(?P<next_day>{_date_pattern(day + timedelta(days=1))})){_LEAD})?"
    found = []
    for match in re.finditer(_date_pattern(day) + _LEAD + _CLOCK + f"(?:{_UNTIL}{last}{_CLOCK})?",
                             text, re.IGNORECASE):
        h1, a1, b1, next_day, h2, a2, b2 = match.groups()
        begins, ends = _clock(h1, a1, b1), _clock(h2, a2, b2) if h2 else ""
        # Midnight is what a form holds when nobody typed a time, and "from
        # 02:30 until 05:30 the next day" is no time of day at all.
        if begins and begins != "00:00" and not (next_day and ends > begins):
            found.append((begins, ends))
    return found


def page_text(html: str) -> str:
    soup = BeautifulSoup(html or "", "lxml")
    for tag in soup(["script", "style", "nav", "footer", "aside"]):
        tag.decompose()
    text = re.sub(r"\s+", " ", soup.get_text(" "))
    return _OTHERS.split(text, maxsplit=1)[0]


def _neimenster(html: str, day: date) -> str:
    """Neimënster's own list of dates: "21.01 jeudi 19:30 Brasserie".

    An exhibition has its daily hours behind the span instead. A showing for
    schools is not one a family can go to.
    """
    # Parsing is the slow part, so ask the text first.
    if "single-event__tickets" not in (html or ""):
        return ""
    box = BeautifulSoup(html, "lxml").select_one(".single-event__tickets")
    if box is None:
        return ""
    for item in box.select(".ticket-item"):
        text = re.sub(r"\s+", " ", item.get_text(" "))
        shown = re.search(rf"\b{day.day:02d}\.{day.month:02d}\s+[a-z]+\s+(\d{{1,2}}):(\d{{2}})", text)
        if shown and "scolaire" not in text:
            return _clock(*shown.groups())
    span = re.search(rf"du {day:%d.%m.%Y} au [\d.]+\s+(\d{{1,2}}):(\d{{2}})\s*[–-]\s*(\d{{1,2}}):(\d{{2}})",
                     re.sub(r"\s+", " ", box.get_text(" ")))
    if span:
        h1, m1, h2, m2 = span.groups()
        return f"{_clock(h1, m1)} - {_clock(h2, m2)}"
    return ""


def time_on_page(html: str, start_date: str) -> str:
    """What the page shows a visitor, for an event that declares no time."""
    return _neimenster(html, date.fromisoformat(start_date)) or time_beside_date(html, start_date)


def time_beside_date(html: str, start_date: str) -> str:
    """"21:00" or "11:00 - 12:00", or "" when the page is silent or unclear."""
    found = times_behind_date(page_text(html), start_date)
    if len({begins for begins, _ in found}) != 1:
        return ""
    ends = {end for _, end in found if end}
    begins = found[0][0]
    return f"{begins} - {ends.pop()}" if len(ends) == 1 else begins


def first_time(text: str, start_date: str) -> str:
    """"10:30 - 11:30" or "10:15" from a calendar's own line, "" without one."""
    found = list(dict.fromkeys(times_behind_date(text, start_date)))
    return " - ".join(filter(None, found[0])) if len(found) == 1 else ""
