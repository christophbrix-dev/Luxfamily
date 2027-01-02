"""Municipal calendars that print labelled facts instead of declaring data.

wiltz.lu and clervaux.lu carry no JSON-LD and no usable sitemap, so both stood
switched off and the north of the country had no events of its own. Their
calendars are fine: every link holds the date, and every page labels what it
says ("Datum und Uhrzeit : Samstag, 09 Januar 2027 13:30", "Ort :", "Tarif :").

Pure functions, no network: the importer fetches, this reads.
"""
from __future__ import annotations

import re
from collections import defaultdict
from datetime import date, timedelta
from typing import Dict, List, NamedTuple, Optional
from urllib.parse import urljoin

from bs4 import BeautifulSoup

from event_places import names_a_street

# /de/agenda/detail-event/2027-01-09/slug, /de/agenda/ficheevenement/2027-01-09/slug
_DETAIL = re.compile(r"/agenda/[a-z-]+/(20\d{2}-\d{2}-\d{2})/([^/?#]+)")
# A slug may repeat the day and add the hour: "...-2027-01-09-20-00".
_SLUG_DATE = re.compile(r"-20\d{2}-\d{2}-\d{2}(?:-\d{2}-\d{2})?$")

_LABELS = {
    "when": r"datum und uhrzeit|date (?:et|&) (?:heure|horaire)|date and time|datum",
    "where": r"ort|lieu|localisation|location",
    "host": r"veranstalter|organisateur|organizer",
    "price": r"tarif|preis|prix",
}
_LABEL = re.compile(r"^\s*(?:" + "|".join(f"(?P<{k}>{v})" for k, v in _LABELS.items()) + r")\s*:", re.I)

_MONTHS = {name: number for number, names in enumerate((
    "januar janvier january", "februar février february", "märz mars march", "april avril", "mai may",
    "juni juin june", "juli juillet july", "august août", "september septembre", "oktober octobre october",
    "november novembre", "dezember décembre december"), start=1) for name in names.split()}
_DAY = re.compile(r"\b(\d{1,2})\.?\s+(" + "|".join(_MONTHS) + r")\s+(20\d{2})\b", re.I)
_CLOCK = re.compile(r"\b([01]?\d|2[0-3])[:h]([0-5]\d)\b")

# How far ahead a course that comes back every week is shown.
NEXT_DAYS = 8


class AgendaLink(NamedTuple):
    url: str
    day: str
    series: str


class AgendaPage(NamedTuple):
    title: str
    text: str
    end_date: Optional[str]
    time: str
    place: str
    price: str
    image: str


def split_place(place: str) -> Dict[str, str]:
    """"Veräinscafé Renert, 3 place des Tilleuls, Wiltz" is a name and where it
    stands. "Salle A, Salle B" is one long name."""
    name, _, street = place.partition(",")
    if name.count("(") > name.count(")"):          # "Transition Nord (10, Campingstrooss)"
        name, _, street = place.partition("(")
        street = street.rstrip(") ")
    if street and names_a_street(street):
        return {"name": name.strip(), "address": street.strip()}
    return {"name": place}


def agenda_links(html: str, base_url: str) -> List[AgendaLink]:
    """Every dated event page the calendar links to, once, soonest first."""
    found: Dict[str, AgendaLink] = {}
    for a in BeautifulSoup(html, "lxml").find_all("a", href=True):
        match = _DETAIL.search(a["href"])
        if match and "://" not in a["href"]:
            url = urljoin(base_url, a["href"])
            found.setdefault(url, AgendaLink(url, match.group(1), _SLUG_DATE.sub("", match.group(2))))
    return sorted(found.values(), key=lambda link: (link.day, link.url))


def worth_reading(links: List[AgendaLink], today: date) -> List[AgendaLink]:
    """What is coming, without 60 entries for six weekly courses.

    Of a series, the dates of the coming week, or else its next one. The
    crawler comes by every day, so the others follow in their turn.
    """
    soon = (today + timedelta(days=NEXT_DAYS)).isoformat()
    series: Dict[str, List[AgendaLink]] = defaultdict(list)
    for link in links:
        if link.day >= today.isoformat():
            series[link.series].append(link)
    kept = [link for dates in series.values()
            for link in ([d for d in dates if d.day <= soon] or dates[:1])]
    return sorted(kept, key=lambda link: (link.day, link.url))


def _line(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def _last_day(when: str, start: str) -> Optional[str]:
    days = []
    for day, month, year in _DAY.findall(when):
        try:
            days.append(date(int(year), _MONTHS[month.lower()], int(day)).isoformat())
        except ValueError:
            continue
    return max(days) if days and max(days) > start else None


def _times(when: str) -> str:
    clocks = [f"{int(h):02d}:{m}" for h, m in _CLOCK.findall(when)]
    # Midnight to midnight is the form nobody filled in.
    if not clocks or clocks[0] == "00:00":
        return ""
    return " - ".join(dict.fromkeys(clocks[:2]))


def french_page(html: str, url: str) -> Optional[str]:
    """Where the same event stands in French, as the page itself says it."""
    for link in BeautifulSoup(html, "lxml").find_all("link", hreflang="fr", href=True):
        there = urljoin(url, link["href"])
        # Their own agenda and nothing else; the name in the address is another one.
        match = _DETAIL.search(there)
        if match and there != url and there.split("/")[2] == url.split("/")[2] and match.group(1) in url:
            return there
    return None


def read_agenda_page(html: str, link: AgendaLink) -> Optional[AgendaPage]:
    """What the page says, or None when it does not carry the labels."""
    soup = BeautifulSoup(html, "lxml")
    facts: Dict[str, str] = {}
    block = None
    for bold in soup.select("b, strong, span.fw-bold"):
        match = _LABEL.match(bold.get_text(" "))
        if not match:
            continue
        key = match.lastgroup or ""
        parent = bold.find_parent(["p", "span", "div"])
        if parent is None or key in facts:
            continue
        facts[key] = _line(parent.get_text(" ").split(":", 1)[1])
        if key == "when":
            block = bold.find_parent(class_="wrapper-desc")
    if "when" not in facts or block is None:
        return None

    heading = soup.select_one("#icsTitle") or soup.find("meta", property="og:title")
    title = _line((heading.get("content") or heading.get_text(" ")) if heading else "")
    if not title:
        return None

    # The prose is in the blocks behind the one with the facts. A block that
    # only repeats a labelled fact ("Localisation :") is not prose.
    prose = []
    for part in block.find_next_siblings(class_="wrapper-desc"):
        for tag in part.find_all(["p", "br", "li"]):
            tag.append("\n")
        body = part.get_text(" ")
        if not _LABEL.match(body):
            prose.append(re.sub(r"[ \t\xa0]+", " ", body).strip())
    price = facts.get("price", "")
    if re.fullmatch(r"\d+(?:[.,]\d{1,2})?", price):
        price += " €"
    text = "\n".join(filter(None, prose + [f"Tarif: {price}" if price else ""]))
    # What Cloudflare leaves where an address stood.
    text = re.sub(r"(?:E-?mail\s*:\s*)?\[email\s*protected\]", "", text, flags=re.I)

    image = ""
    picture = soup.select_one("img.cover-image")
    if picture is not None:
        # The file in the page is the blurred preview; <source> has the real one.
        frame = picture.find_parent("picture")
        large = [s.get("data-srcset") or s.get("srcset") or "" for s in frame.find_all("source")] if frame else []
        image = next((s for s in reversed(large) if s.lower().endswith((".jpg", ".jpeg", ".png"))), "")

    return AgendaPage(
        title=title, text=text, end_date=_last_day(facts["when"], link.day),
        time=_times(facts["when"]), place=facts.get("where", ""), price=price,
        image=urljoin(link.url, image) if image else "",
    )
