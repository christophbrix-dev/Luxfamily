"""The age an event states, and an honest silence when it states none.

Every imported event was stored as `age_min = 0, age_max = 99`. In an app for
families that is not "unknown" — it is "suitable for everyone, newborns
included". A Trivium concert at the Rockhal carried it.

Measured against the live data, 14 of 528 events name an age anywhere in their
text. So this cannot fill the gap, and it is not supposed to: the point is to
read the few that say something and to mark the rest as unstated, so the app
can tell the reader "no age given" instead of implying a toddler is welcome.

Christoph's call on what happens then, and it is the right one: those events
stay visible with a note rather than disappearing. Parents decide — but only
if we admit what we do not know.

The traps are numbers that are not ages. "50 Joer Guiden a Scouten" is an
anniversary. "ab 18:30" is half past six. A year is not an age. So a number
counts only when a word for "years" or "children" stands with it.

And an age is not always the event's: "Kinder (6-12 Jahre): 6 €" says what a
ticket costs. Read as the audience it hid a medieval fair from every family
with a toddler and made a crime play look like one for children.
"""
from __future__ import annotations

import re
import unicodedata
from typing import NamedTuple, Optional

YEARS = r"(?:joer|jahren?|jahre|ans|années?|years?|yrs?)"


class AgeHint(NamedTuple):
    minimum: Optional[int]
    maximum: Optional[int]
    source: str          # "event" when read from the page, else "unknown"


# "von 4 bis 10 Joer", "de 2 à 5 ans", "6-12 Jahre". Ranges first: a range also
# matches the "from N" pattern, and would otherwise lose its upper bound.
_RANGE = re.compile(
    rf"(?:vun?|von|de|from|entre)\s*(\d{{1,2}})\s*(?:bis|à|a|to|-|–|et)\s*(\d{{1,2}})\s*{YEARS}"
    rf"|(?<!\d)(\d{{1,2}})\s*[-–]\s*(\d{{1,2}})\s*{YEARS}",
    re.I,
)

# "ab 6 Joer", "à partir de 12 ans", "for children from 3 years", "vun 8 Joer un".
# "von" needs its "an": "eine Pause von 10 Jahren" is a pause, not an audience.
_FROM = re.compile(
    rf"\b(?:ab|from|à partir de|a partir de|dès)\s*(\d{{1,2}})\s*{YEARS}"
    rf"|\b(?:vun?|von)\s*(\d{{1,2}})\s*{YEARS}\s+(?:un|an)\b",
    re.I,
)

# "bis 12 Joer", "jusqu'à 10 ans"
_UPTO = re.compile(
    rf"(?:bis|jusqu'?[aà]|up to|max\.?)\s*(\d{{1,2}})\s*{YEARS}",
    re.I,
)

# Anniversaries and durations wear the same clothes as ages: a number and the
# word "years". Removed before ages are looked for, so "50 Joer Guiden a
# Scouten" cannot become a minimum age of fifty.
_NOT_AN_AGE = re.compile(
    rf"(?:s?[ei]t|zënter|depuis|since)\s*\d{{1,3}}\s*{YEARS}"
    rf"|\d{{1,3}}\s*{YEARS}\s*(?:jubil\w*|bestoen|partnerschaft|anniversaire"
    rf"|guiden|scouten|verein|club|gemeng|commune|du\s+club)",
    re.I,
)


_MONEY = r"(?:\d{1,3}(?:[.,](?:\d{1,2}|-+))?\s*(?:€|eur(?:os?)?\b)|(?:€|\beur)\s*\d)"
_WHO = (r"(?:kanner|kinder|enfants?|children|jonker|jugendliche|jeunes"
        r"|sch[üé]ler|studenten|étudiants?|students?)")

# What stands right before the age: "5 € fir Kanner vu 6 bis 12 Joer",
# "5€ (bis 12 Joer)", "5 € enfants (6-12 ans)". Not "170 € Ab 16 Jahren", where
# the next fact begins.
_PRICE_BEFORE = re.compile(
    rf"{_MONEY}\s*[/:-]?\s*(?:"
    rf"(?:\(|(?:fir|für|pour|for)\b)\s*(?:(?:all|les|d')\s*)?(?:{_WHO}\s*)?\(?|{_WHO}\s*\()\s*$",
    re.I,
)
# Or right after it: "(6-12 Jahre): 6 €", "(ab 13 Jahren) mit Ausweis: 9 €".
# The words in between belong to the ticket only without a comma or a bar.
_PRICE_AFTER = re.compile(
    rf"\s*(?:\)\s*[:=/-]?|[:=/])\s*{_MONEY}|(?P<label>[^.,;!?|•·–\n€-]{{0,45}}?):\s*{_MONEY}", re.I)
# "ab 6 Joer Präis: 10 €" are two facts, the audience and what it costs.
_NEW_FACT = re.compile(
    r"pr[äe]is|prix|price|tarif|entr[ée]e|eintritt|k[äo]sch?ten|co[ûu]t|cost|fee|beitrag|participation"
    r"|teilnahme|material|ticket|vvk|billj|inscription|[au][nm]meldung|keess|kasse|caisse", re.I)
_FREE = r"(?:gratis|gratuit|kostenlos|kostenfrei|fr[äe]i|free)\b"
# "bis 12 Joer gratis", "(4-12 Joer): gratis". Not "Vun 8 Joer un. Gratis".
_FREE_AFTER = re.compile(rf"\s*\)?\s*[:=-]?\s*{_FREE}", re.I)
_FREE_IN_LIST = re.compile(rf"\s*\)\s*:\s*{_FREE}", re.I)


def _is_ticket(match: "re.Match[str]", text: str) -> bool:
    after = _PRICE_AFTER.match(text, match.end())
    if after and not _NEW_FACT.search(after.group("label") or ""):
        return True
    free = _FREE_AFTER if match.re is _UPTO else _FREE_IN_LIST
    if free.match(text, match.end()):
        return True
    return bool(_PRICE_BEFORE.search(text[max(0, match.start() - 60):match.start()]))


def _without_tickets(text: str) -> str:
    # A range is judged as a whole: "bis 12 Joer" inside "vu 6 bis 12 Joer" is
    # not an age of its own, neither to read nor to take away.
    ranges = list(_RANGE.finditer(text))
    others = [m for pattern in (_FROM, _UPTO) for m in pattern.finditer(text)
              if not any(m.start() < r.end() and r.start() < m.end() for r in ranges)]
    spans = [m.span() for m in ranges + others if _is_ticket(m, text)]
    for start, end in sorted(spans, reverse=True):
        text = text[:start] + " " + text[end:]
    return text


def read_age(*parts: Optional[str], tickets: bool = False) -> AgeHint:
    """The age range this text states, or an honest "unstated".

    `tickets=True` reads prices as ages too. Only fix_ticket_ages.py wants
    that, to recognise what was stored by mistake.
    """
    # A title and what follows it are two statements: "(6-12 Joer)" and then
    # "10 € pro Kand" is no price list. NFC, because "ä" may arrive in two parts.
    text = unicodedata.normalize("NFC", " · ".join(p for p in parts if p))
    if not text.strip():
        return AgeHint(None, None, "unknown")

    # Take the anniversaries out before looking for ages, so "50 Joer Guiden"
    # cannot become a minimum age of fifty.
    cleaned = _NOT_AN_AGE.sub(" ", text)
    if not tickets:
        cleaned = _without_tickets(cleaned)

    match = _RANGE.search(cleaned)
    if match:
        low = match.group(1) or match.group(3)
        high = match.group(2) or match.group(4)
        lo, hi = int(low), int(high)
        if lo > hi or hi > 99:
            # "vun 40 bis 10 Joer" is not a range, it is a typo or a misread.
            # Falling through would let the narrower patterns below read "bis
            # 10 Joer" out of it and return an upper bound of 10 — a confident
            # answer extracted from nonsense. Nothing is the honest reading.
            return AgeHint(None, None, "unknown")
        return AgeHint(lo, hi, "event")

    match = _FROM.search(cleaned)
    if match:
        lo = int(match.group(1) or match.group(2))
        if lo <= 99:
            return AgeHint(lo, None, "event")

    match = _UPTO.search(cleaned)
    if match:
        hi = int(match.group(1))
        if hi <= 99:
            return AgeHint(None, hi, "event")

    return AgeHint(None, None, "unknown")
