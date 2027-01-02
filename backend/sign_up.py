"""Whether one has to sign up, as far as the text says so plainly.

For the list, which does not carry the text. The app reads the same again on
the event's page, in essentials.ts, and there it also knows "offered". Here
only the plain case counts: a wrong "must" keeps a family at home.
"""
from __future__ import annotations

import re
import unicodedata
from typing import Optional

# "Voranmeldung", "Platzreservierung", "pre-registration": the word begins earlier,
# and the "keine" before it has to be seen.
_SIGN_UP = (r"[\w-]*(?:anmeldung|einschreibung|umeldung|aschreiwung|inscriptions?|réservations?|reservierung(?:en)?|reservationen"
            r"|reservatioun(?:en)?|registration|booking)")
_NEEDED = (r"(?:erforderlich|obligatoresch|obligatoire|obligatorisch|nötig|notwendig|noutwendeg|néideg|requise?s?|nécessaire"
           r"|indispensable|required|mandatory|necessary)")
_NOT = re.compile(r"(?<!\w)(?:nicht|net|non|pas|not|keine?|keng|aucune|no|sans|ohne|ouni|without)(?!\w)", re.I)
_NEED = re.compile(rf"((?:\w+['’\s]\s?){{0,3}})(?<![\w-]){_SIGN_UP}(?!\w)((?:\s+[\w'’]+){{0,4}}?)\s+{_NEEDED}(?!\w)", re.I)
_ONLY_WITH = re.compile(
    r"(?<!\w)(?:nur|nëmmen) (?:mit|nach|mat|no|op) (?:\w+ )?(?:vor)?(?:anmeldung|umeldung|reservierung|reservatioun)(?!\w)"
    r"|(?<!\w)(?:sur (?:inscription|réservation)|op (?:umeldung|reservatioun))(?!\w)"
    r"|um (?:vorherige )?anmeldung wird gebeten|anmeldepflichtig", re.I)
_WITHOUT = re.compile(rf"(?<!\w)(?:ohne|ouni|sans|keine|keng|no|without)\s+(?:\w+\s+)?(?<![\w-]){_SIGN_UP}(?!\w)", re.I)
# Said of a part only: the groups, the guided tour beside an exhibition one walks into.
_FOR_SOME = re.compile(r"(?<!\w)(?:gruppen?|groupes?|groups?|gruppe|schulklassen?|klassen?|classes|scolaires|visites?|führung(?:en)?|tours?)(?!\w)", re.I)


def _for_some(text: str, match: "re.Match[str]") -> bool:
    """Within the sentence: "Anmeldung erforderlich. Gruppen bitte anrufen." is for all."""
    before = re.split(r"[.!?]\s", text[max(0, match.start() - 30):match.start()])[-1]
    after = re.split(r"[.!?]", text[match.end():match.end() + 30])[0]
    return bool(_FOR_SOME.search(before + match.group(0) + after))


def no_sign_up(text: Optional[str]) -> bool:
    return bool(_WITHOUT.search(re.sub(r"\s+", " ", unicodedata.normalize("NFC", text or ""))))


def must_sign_up(text: Optional[str]) -> bool:
    plain = re.sub(r"\s+", " ", unicodedata.normalize("NFC", text or ""))
    if _WITHOUT.search(plain):
        return False
    needed = False
    for m in _NEED.finditer(plain):
        if _NOT.search(f"{m.group(1)} {m.group(2)}"):
            return False
        needed |= not _for_some(plain, m)
    for m in _ONLY_WITH.finditer(plain):
        needed |= not _for_some(plain, m)
    return needed
