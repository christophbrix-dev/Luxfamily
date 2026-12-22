"""Where an event happens — the hall and the street, not just the commune.

A commune's calendar says "Salle des Fêtes Holzem, 5, route de Garnich", in the
JSON-LD we already read. The importer expected the address as an object, got a
line of text, and kept neither. The app then said "Mamer" and put a pin in the
middle of it.

Two jobs, both pure text: `declared_venue` takes the name and the address out of
a page, `street_queries` turns them into questions for the address service.
Whether an answer can be believed is decided in geocode_events, which knows
where the commune is.
"""
from __future__ import annotations

import re
import unicodedata
from typing import Any, List, NamedTuple

from town_names import is_commune

_NOWHERE = re.compile(
    r"^(à|a) (définir|preciser|préciser|confirmer)$|^(tba|tbd|n/?a|-+|\?+)$"
    r"|^(noch )?(nicht bekannt|offen)$", re.IGNORECASE)
# The commune as a body, not a building: "Commune de Larochette - Gemeng Fiels".
_THE_COMMUNE_ITSELF = re.compile(r"^(commune|administration communale|gemeng|gemeinde)\b", re.IGNORECASE)

ZIP = re.compile(r"\b(?:L\s?-\s?)?(\d{4})\b")
_HOUSE_NUMBER = re.compile(r"(?:^|, ?)\d{1,3}\s?[a-zA-Z]?,?\s+[^\W\d]")
_STREET_WORD = re.compile(
    r"\b(rue|route|rte|place|avenue|av|boulevard|bd|allée|chemin|cité|montée|impasse|quai|square|plaz)\b"
    r"|(strooss|gaass|wee|plaz|straße|strasse|gasse|platz)\b", re.IGNORECASE)


class Venue(NamedTuple):
    name: str = ""
    address: str = ""


def fold(text: str) -> str:
    """Comparable: "Réidener-Schwämm" and "Réidener Schwämm" agree."""
    text = unicodedata.normalize("NFKD", (text or "").casefold())
    return re.sub(r"[^a-z0-9]+", " ", "".join(c for c in text if not unicodedata.combining(c))).strip()


def _line(value: Any) -> str:
    return re.sub(r"\s+", " ", value).strip(" ,;") if isinstance(value, str) else ""


def declared_venue(location: Any) -> Venue:
    """The venue in a schema.org `location`, or empty where it says nothing."""
    if isinstance(location, list):
        location = location[0] if location else None
    if not isinstance(location, dict):
        return Venue()
    name, address = _line(location.get("name")), location.get("address")
    if isinstance(address, dict):
        address = ", ".join(filter(None, (
            _line(address.get("streetAddress")),
            " ".join(filter(None, (_line(address.get("postalCode")),
                                   _line(address.get("addressLocality"))))),
        )))
    address = _line(address)
    if _NOWHERE.match(address) or is_commune(address) or fold(address) == fold(name):
        address = ""
    if _NOWHERE.match(name):
        name = ""
    # "Larochette" under an event in Larochette is the town again.
    if not address and (is_commune(name) or _THE_COMMUNE_ITSELF.match(name)):
        name = ""
    return Venue(name, address)


def names_a_street(text: str) -> bool:
    without_zip = ZIP.sub(" ", text or "")
    return bool(_STREET_WORD.search(without_zip) or _HOUSE_NUMBER.search(without_zip))


def street_queries(name: str, address: str, town: str) -> List[str]:
    """What to ask the address service, best question first. Empty: no street."""
    if names_a_street(address):
        text = address
    elif names_a_street(name):
        text = f"{name}, {address}" if address else name
    else:
        return []
    text = re.sub(r"\brte\b\.?", "route", text, flags=re.IGNORECASE)
    text = _line(ZIP.sub(r"\1", text))
    # A postcode settles the place. Without one, "5, rue de la Poste" exists
    # all over the country, so the town goes along.
    if ZIP.search(text) or not town or fold(town) in fold(text):
        return [text]
    return [f"{text}, {town}", text]
