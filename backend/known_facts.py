"""Only what somebody actually told us.

Every imported event carried a rating of 4.5, "Any weather", "See venue", an
age of 0-99 marked as coming from the source, and — through model defaults —
"own food allowed" and "restrooms available". 3,430 events, one value each.
None of it was ever stated by anyone. The app printed all of it, with a yellow
star beside the number.

The importers no longer write these. This module is the reading side: the rows
already stored still hold the old constants, and the API must not repeat them
while they are there.

No imports from the server, on purpose: a pure function over a dict is the
shape that can be tested without a database.
"""
from __future__ import annotations

from typing import Any, Dict

from readable import readable

EMPTY_TEXT = {"en": "", "de": "", "fr": ""}

# English sentences the importer copied into every language field.
PLACEHOLDERS = {
    "accessibility": "See venue",
    "weather_fit": "Any weather",
}

WHOLE_LIFE = (0, 99)


def is_whole_life(age_min: Any, age_max: Any) -> bool:
    """0-99 is the form's default, not a statement about who an event is for."""
    low = WHOLE_LIFE[0] if age_min is None else age_min
    high = WHOLE_LIFE[1] if age_max is None else age_max
    return low <= WHOLE_LIFE[0] and high >= WHOLE_LIFE[1]


def only_known(doc: Dict[str, Any]) -> Dict[str, Any]:
    """A copy of `doc` without the claims nobody made. Never adds a field."""
    out = readable(doc)

    # A rating is a number of people having an opinion. Without the count, it
    # is just a number. Nothing collects ratings yet, so today this is always
    # None; the day something does, it stores the count and the star returns.
    if "rating" in out and not out.get("rating_count"):
        out["rating"] = None

    for field, placeholder in PLACEHOLDERS.items():
        text = out.get(field)
        if isinstance(text, dict):
            said = {v for v in text.values() if v}
            if said == {placeholder}:
                out[field] = dict(EMPTY_TEXT)

    # "source" means the feed's own default applied. A museum set to 6-99 is
    # somebody's decision; 0-99 is what the form says when nobody made one.
    if out.get("age_source") == "source" and is_whole_life(
        out.get("age_min"), out.get("age_max")
    ):
        out["age_source"] = "unknown"

    return out
