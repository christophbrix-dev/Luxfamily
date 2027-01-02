"""The programme of the Prabbeli, the culture house in the brewery of Wiltz.

Its list prints month, day, hour, title and kind, and no year: what is listed is
what is ahead, so it is the next such day. The film programme of the cinema in
the same house stands elsewhere and carries no dates a program could read.
Pure functions, no network: the importer fetches, this reads.
"""
from __future__ import annotations

import re
from datetime import date
from typing import List, NamedTuple, Optional
from urllib.parse import urljoin

from bs4 import BeautifulSoup

PAGE = "https://www.prabbeli.lu/de/culture/programme"
_MONTHS = {name: number for number, names in enumerate((
    "januar janvier january", "februar février february", "märz mars march", "april avril", "mai may", "juni juin june",
    "juli juillet july", "august août", "september septembre", "oktober octobre october", "november novembre",
    "dezember décembre december"), start=1) for name in names.split()}
_ENTRY = re.compile(r"(?P<month>[^\W\d_]{3,10})\s*\n\s*(?P<day>\d{1,2})\s*\n\s*(?P<hour>\d{1,2}:\d{2})\s*\n\s*-+\s*\n\s*(?P<title>[^\n]+)(?:\n\s*(?P<kind>[^\n]+))?")


class Show(NamedTuple):
    url: str
    title: str
    day: str
    time: str
    kind: str


def next_such_day(month: int, day: int, today: date) -> Optional[str]:
    for year in (today.year, today.year + 1):
        try:
            found = date(year, month, day)
        except ValueError:
            continue
        # Yesterday's may still stand in the list; one of last spring does not.
        if (found - today).days >= -3:
            return found.isoformat()
    return None


def shows(html: str, today: date) -> List[Show]:
    soup = BeautifulSoup(html or "", "lxml")
    links = {re.sub(r"\s+", " ", a.get_text(" ")).strip(): urljoin(PAGE, a["href"])
             for a in soup.select('a[href*="/programme-culturel/"]')}
    for tag in soup(["script", "style", "nav", "header", "footer"]):
        tag.decompose()
    text = re.sub(r"[ \t\xa0]+", " ", soup.get_text("\n"))
    found = []
    for m in _ENTRY.finditer(re.sub(r"\n(?:\s*\n)+", "\n", text)):
        month = _MONTHS.get(m["month"].lower())
        title = re.sub(r"\s+", " ", m["title"]).strip()
        day = next_such_day(month, int(m["day"]), today) if month else None
        if day and title in links:
            found.append(Show(links[title], title, day, m["hour"].zfill(5), (m["kind"] or "").strip()))
    return found


def show_text(html: str, title: str) -> str:
    """The prose below the title on the show's own page."""
    soup = BeautifulSoup(html or "", "lxml")
    for tag in soup(["title", "script", "style", "nav", "header", "footer", "aside"]):
        tag.decompose()
    text = re.sub(r"\s+", " ", soup.get_text(" "))
    _, here, rest = text.partition(title)
    # Below it comes the rest of the programme: "März 06 19:30 ----- …".
    prose = re.split(r"\s*(?:[^\W\d_]{3,10} \d{1,2} \d{1,2}:\d{2} -{3,}|Zurück Pause Weiter|Back to top)", rest, maxsplit=1)[0].strip()
    return prose[:3000] if here and len(prose) > 20 else ""
