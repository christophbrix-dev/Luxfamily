"""Playgroups and baby groups of the Eltereforen, the ministry's parents' centres.

A family with a baby found not one event for it in the app, while ten centres
hold groups every week, most of them free. Their calendar page carries each
date as data: address, ages, languages, whether one must sign up.

robots.txt allows the pages and not /api/, so the pages are what is read.
Pure functions, no network: the importer fetches, this reads.
"""
from __future__ import annotations

import json
import logging
import re
from datetime import date, datetime, timedelta
from typing import Any, Dict, List, NamedTuple, Optional, Tuple
from zoneinfo import ZoneInfo

from bs4 import BeautifulSoup

from geo import in_luxembourg

logger = logging.getLogger("lux-backend.importers")

PAGE = "https://eltereforum.lu/de/notre-agenda"
# The same calendar in the other languages, each date under the same id.
TRANSLATED = ("fr", "en")
# "Treffen und Aktivitäten". The other categories are courses and talks for
# parents: first aid, paperwork, prenatal classes.
MEETINGS = "84b03a9f-e9d1-4275-a808-735870c06714"
# About nine pages. The calendar reaches to summer, and tomorrow's run comes.
NEXT_DAYS = 28
MAX_PAGES = 20

_CHUNK = re.compile(r'self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)')
_ACTIVITY = re.compile(r'\{"id":"[0-9a-f-]{36}","slug":"EF-')
_AGES = {"pregnancy-1": (0, 1), "1-4": (1, 4), "4-12": (4, 12), "12-18": (12, 18)}
# Among the meetings, those for the parents alone.
_WITHOUT_CHILDREN = re.compile(
    r"schwangerschaft|berufsleben|jugendlichen|alleinerziehend|gelassene eltern|austauschkreis|beikost", re.I)
_LANGUAGES = {"lb": "LU", "fr": "FR", "de": "DE", "en": "EN", "pt": "PT"}
_LUXEMBOURG = ZoneInfo("Europe/Luxembourg")


class Meeting(NamedTuple):
    id: str
    url: str
    title: str
    text: str
    day: str
    time: str
    ages: Optional[Tuple[int, int]]
    free: bool
    venue: str
    address: str
    city: str
    lat: Optional[float]
    lng: Optional[float]
    cancelled: bool


def page_url(number: int, lang: str = "de") -> str:
    return f"{PAGE.replace('/de/', f'/{lang}/')}?categories={MEETINGS}" + (f"&page={number}" if number > 1 else "")


def date_url(date_id: str) -> str:
    return f"{PAGE}?activity-date={date_id}"


def _called_off(status: Any) -> bool:
    """Only by a word for it. Of 81 dates all said "scheduled"; a word we do not
    know, or none after a change to the page, must not call everything off."""
    word = str(status or "").lower()
    if word not in ("", "scheduled") and "cancel" not in word:
        logger.warning("eltereforum.lu: a status we do not know: %s", word[:40])
    return "cancel" in word


def activities(html: str) -> List[Dict[str, Any]]:
    """The activities embedded in a calendar page, as the page has them."""
    data = "".join(json.loads(chunk) for chunk in _CHUNK.findall(html))
    found, end = [], 0
    for match in _ACTIVITY.finditer(data):
        if match.start() >= end:
            activity, end = json.JSONDecoder().raw_decode(data, match.start())
            for field in ("summary", "practicalInfo"):
                activity[field] = _written_out(activity.get(field) or "", data)
            found.append(activity)
    return found


def _written_out(text: str, data: str) -> str:
    """A long text stands elsewhere on the page and only "$2e" in its place:
    "2e:T4b1,<p>…", the length in bytes and in hexadecimal."""
    pointer = re.fullmatch(r"\$([0-9a-f]+)", text)
    if not pointer:
        return text
    there = re.search(rf"(?<![0-9a-f]){pointer.group(1)}:T([0-9a-f]+),", data)
    if not there:
        return ""
    return data[there.end():].encode()[:int(there.group(1), 16)].decode(errors="ignore")


def _plain(html: str) -> str:
    return re.sub(r"\s+", " ", BeautifulSoup(html or "", "lxml").get_text(" ")).strip()


_WORDS = {
    "de": ("ausgebucht", "Keine Anmeldung erforderlich.", "Anmeldung: über die Webseite des Veranstalters.", "Gesprochene Sprachen", "Treffpunkt"),
    "fr": ("complet", "Sans inscription.", "Inscription : sur le site de l'organisateur.", "Langues parlées", "Lieu de rendez-vous"),
    "en": ("fully booked", "No registration required.", "Registration: on the organiser's website.", "Languages spoken", "Meeting point"),
}


def _title(activity: Dict[str, Any], full: bool, lang: str = "de") -> str:
    title = (activity.get("subtitle") or activity.get("title") or "").strip()
    title = re.sub(r"(\d)(Monate|Jahre)", r"\1 \2", title)          # "(0-12Monate)"
    return f"{title} ({_WORDS[lang][0]})" if full else title


def _ages(activity: Dict[str, Any]) -> Optional[Tuple[int, int]]:
    # "Escape Room (2-4)" stands in their group "1-4". The title knows better.
    own = re.search(r"\((\d{1,2})\s?[-–]\s?(\d{1,2})(?:\s?(?:Jahre|ans|years))?\)", f"{activity.get('title') or ''} {activity.get('subtitle') or ''}")
    spans = [_AGES[key] for key in activity.get("audience") or [] if key in _AGES]
    # "(0-9 Monate)" is filed under their group "0-4": nothing for a child of three.
    months = re.search(r"\((\d{1,2})\s?[-–]\s?(\d{1,2})\s?(?:Monate?n?|mois|months)\)", f"{activity.get('title') or ''} {activity.get('subtitle') or ''}", re.I)
    if months and spans and min(s[0] for s in spans) <= int(months.group(1)) // 12 and int(months.group(2)) // 12 <= max(s[1] for s in spans):
        return int(months.group(1)) // 12, int(months.group(2)) // 12
    # Only within that group: "(0-12)" may as well be months, and "(10-12)" the hours.
    if own and spans and int(own.group(1)) < 8 and min(s[0] for s in spans) <= int(own.group(1)) < int(own.group(2)) <= max(s[1] for s in spans):
        return int(own.group(1)), int(own.group(2))
    return (min(s[0] for s in spans), max(s[1] for s in spans)) if spans else None


def _text(activity: Dict[str, Any], lang: str = "de") -> str:
    """Their own words, and below them what they state beside them."""
    lines = [_plain(activity.get("summary") or ""), _plain(activity.get("practicalInfo") or "")]
    registration = activity.get("registration")
    if registration == "none":
        lines.append(_WORDS[lang][1])
    elif registration:
        lines.append(_WORDS[lang][2])
    spoken = [_LANGUAGES[code] for code in activity.get("spokenLanguages") or [] if code in _LANGUAGES]
    if len(spoken) > 1:
        lines.append(f"{_WORDS[lang][3]}: {'/'.join(spoken)}")
    # The people who run a group are named on the page. Their names stay there.
    return "\n".join(filter(None, lines))


def translations(found: List[Dict[str, Any]], lang: str) -> Dict[str, Tuple[str, str]]:
    """{address of the date: (title, text)} from the page in this language. Who is
    meant and what is taken is decided on the German one."""
    return {m.url: (m.title, m.text) for activity in found if activity.get("language", lang) == lang for m in _dates(activity, lang)}


def meetings(activity: Dict[str, Any]) -> List[Meeting]:
    """One entry for each date, or none when children are not meant."""
    name = f"{activity.get('title') or ''} {activity.get('subtitle') or ''}"
    return [] if activity.get("online") or _WITHOUT_CHILDREN.search(name) else _dates(activity, "de")


def _dates(activity: Dict[str, Any], lang: str) -> List[Meeting]:
    out = []
    for when in activity.get("dates") or []:
        try:
            starts, ends = (datetime.fromisoformat(when[key]).astimezone(_LUXEMBOURG) for key in ("startsAt", "endsAt"))
        except (KeyError, TypeError, ValueError):
            continue
        # A date may name a place of its own, in words and without an address.
        own = when.get("location")
        place = own if isinstance(own, dict) else activity.get("location") or {}
        coords = place.get("coords") or {}
        if not in_luxembourg(coords.get("lat"), coords.get("lng")):
            coords = {}
        out.append(Meeting(
            id=when["id"], url=date_url(when["id"]),
            title=_title(activity, bool(when.get("isFull")), lang), text=_text(activity, lang) + (f"\n{_WORDS[lang][4]}: {_plain(own)}" if isinstance(own, str) and own.strip() not in ("", (place.get("name") or "").strip()) else ""),
            day=starts.date().isoformat(), time=f"{starts:%H:%M} - {ends:%H:%M}",
            ages=_ages(activity), free=activity.get("pricing") == "free",
            venue=(place.get("name") or "").strip(),
            address=", ".join(filter(None, (place.get("street"), " ".join(filter(None, (place.get("postalCode"), place.get("city"))))))),
            city=(place.get("city") or "").strip(), lat=coords.get("lat"), lng=coords.get("lng"),
            cancelled=_called_off(when.get("status")),
        ))
    return out


def horizon(today: date) -> str:
    return (today + timedelta(days=NEXT_DAYS)).isoformat()


def commune_of(meeting: Meeting, communes: List[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    """By its town's name, or the commune whose middle is nearest: Marnach is in Clervaux."""
    # The capital has the postcodes from 1 to 2; "Rollengergronn" is a part of it.
    city = re.search(r"\bL?-?\s?[12]\d{3}\b", meeting.address)
    if city:
        return next((c for c in communes if c["name"] == "Luxembourg"), None)
    by_name = next((c for c in communes if meeting.city in (c["name"], *(c.get("names") or []))), None)
    if by_name or meeting.lat is None or meeting.lng is None:
        return by_name
    return min(communes, key=lambda c: (c["lat"] - meeting.lat) ** 2 + ((c["lng"] - meeting.lng) * 0.65) ** 2)
