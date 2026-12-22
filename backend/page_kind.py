"""What kind of event a page says it is.

Rockhal files an evening under "Comedy", the Kulturfabrik under "Musique /
Metal", Neimënster under "exposition | sculpture". That is the organiser's own
answer, and "BÜLENT CEYLAN" alone tells a machine nothing.
"""
from __future__ import annotations

import re

from bs4 import BeautifulSoup

# Only fields that describe this event. A page's cards for other events use
# other classes (`event-item__category`), and those must not be read.
_FIELDS = {
    "show-detail__category": ".show-detail__category",          # Rockhal, Rocklab
    "single-event__category": ".single-event__category",        # Neimënster
    "item-category": ".item-category",                          # Kulturfabrik
    "c-tag-list": ".c-tag-list",                                # Philharmonie
    "mec-single-event-category": ".mec-single-event-category",  # commune calendars
}


def stated_kind(html: str) -> str:
    """"Musique / Metal", or "" when the page does not say."""
    # Parsing is the slow part, so ask the text first.
    for name, selector in _FIELDS.items():
        if name in (html or ""):
            tag = BeautifulSoup(html, "lxml").select_one(selector)
            if tag:
                return re.sub(r"\s+", " ", tag.get_text(" ")).strip()[:120]
    return ""
