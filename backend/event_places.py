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
from typing import Any, List, NamedTuple, Optional, Tuple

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


# Halls whose own pages give the address while the calendar only says their name.
# (clervaux.lu, December 2026.) Without it 19 of 35 events of the commune stood
# in the middle of Clervaux, five kilometres from where they are.
_HALLS = {
    "club haus op der heed": "2, Kaesfurterstrooss, L-9755 Hupperdange",
    "cube 521": "1-3, Driicht, L-9764 Marnach",
}

# Villages of the two communes whose calendars name the hall and no street:
# "Centre Culturel Lieler", "Kiirch zu Eeschwëller". Points from geoportail.lu.
# By commune, because the same name exists elsewhere in the country. Reuler and
# Roder are left out: they are family names too.
_VILLAGES = {
    "clervaux": {
        "drauffelt": (50.0169, 6.0045), "eselborn": (50.0614, 6.0020), "grindhausen": (50.0828, 6.0590),
        "heinerscheid": (50.0946, 6.0872), "hupperdange": (50.0953, 6.0580), "kalborn": (50.1018, 6.1113),
        "lieler": (50.1244, 6.1090), "marnach": (50.0539, 6.0664), "munshausen": (50.0339, 6.0375),
        "siebenaler": (50.0102, 6.0255),
        "urspelt": (50.0748, 6.0456), "weicherdange": (50.0380, 5.9874),
    },
    "wiltz": {
        "weidingen": (49.9728, 5.9408), "wegdichen": (49.9728, 5.9408),
        "eschweiler": (49.9940, 5.9487), "eeschweller": (49.9940, 5.9487), "eschweller": (49.9940, 5.9487),
        "roullingen": (49.9563, 5.9219), "knaphoscheid": (50.0160, 5.9655), "selscheid": (50.0181, 5.9473),
    },
}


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


def hall_address(name: str) -> str:
    """The address of a hall that is known by its name alone, or ""."""
    return _HALLS.get(fold(name), "")


def village_point(venue: str, town: str) -> Optional[Tuple[float, float]]:
    """The village a venue is named after, when that is not the town itself."""
    known = hall_address(venue)
    words = fold(known or venue).split()
    # The village comes last: "Centre Culturel Lieler". Not in a street ("route
    # de Marnach"), nor in a club playing in the town ("Harmonie X, Schlass Wiltz").
    if not words or fold(town) in words or (not known and names_a_street(venue)):
        return None
    return _VILLAGES.get(fold(town), {}).get(words[-1])


def names_a_street(text: str) -> bool:
    without_zip = ZIP.sub(" ", text or "")
    return bool(_STREET_WORD.search(without_zip) or _HOUSE_NUMBER.search(without_zip))


def street_queries(name: str, address: str, town: str) -> List[str]:
    """What to ask the address service, best question first. Empty: no street."""
    # "1-3, Driicht" is two doors; the service only knows one at a time.
    address = re.sub(r"^(\d{1,3})\s?-\s?\d{1,3}\b", r"\1", address)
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
