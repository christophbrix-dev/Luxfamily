"""Which language a description is written in.

A family that reads no German found out only after opening the event. Judged
from the whole text and never from its first line: many communes print two or
three languages below each other, and then nobody is left out.
"""
from __future__ import annotations

import re
import unicodedata
from typing import List, Optional

_TELLS = {
    "lb": frozenset((
        "an vun vum dat dës dësem dëst mat fir ass sinn op zu zum den dem "
        "de eng e en gëtt iech är dir mir kanner och beim um am eis eise "
        "net oder all wou wéi bei huet hunn si hir séng seng kënnt kënnen ginn invitéiert "
        "häerzlech eppes nach just tëscht iwwer ënner duerch zesummen owend auer joer mëttwoch samschdeg sonndeg "
    ).split()),
    "de": frozenset((
        "und der die das den dem des mit für ist sind auf ein eine einer eines "
        "einem einen wird werden sie wir ihr euch euren kinder auch bei beim am im in "
        "ins zu zur zum nicht oder von vom aus als sich nur nach über unter jeden "
        "jede seit habt haben kann können ihre ihrer ihren unsere uhr sowie wo wie dieser diese "
    ).split()),
    "fr": frozenset((
        "et le la les l d de des du avec pour est sont sur un une "
        "vous nous nos votre vos enfants aussi au aux pas ou dans en à qui que "
        "ce cette ces ses sa son par depuis plus entre leur leurs il elle on se "
        "comme venez afin lors "
    ).split()),
    "en": frozenset((
        "and the with for is are on a an you we our your children also at "
        "not or of in to this that from by his her their its through as be "
        "will can have has it who where come join "
    ).split()),
}
# The price line of the calendars is French under a German text.
_PRICE_LINE = re.compile(r"\bTarif: .*$", re.S)


# So many different small words make a text of its own.
_OWN_TEXT = 6


def _best_guess(words: List[str]) -> Optional[str]:
    share = sorted(((sum(w in tells for w in words) / len(words), lang) for lang, tells in _TELLS.items()), reverse=True)
    (best, lang), (second, _) = share[:2]
    return lang if best >= 0.18 and best >= second * 1.3 else None


def languages_in(text: Optional[str]) -> List[str]:
    """Every language the text has a part in, in their order: communes print two
    or three below each other. Empty where it is short or not clear."""
    plain = _PRICE_LINE.sub("", unicodedata.normalize("NFC", text or "")).lower()
    words = re.findall(r"[^\W\d_]+", plain)
    if len(words) < 10:
        return []
    parts = [words]
    if len(words) >= 40:
        size = -(-len(words) // 3)
        parts = [words[i:i + size] for i in range(0, len(words), size)]
    guesses = list(dict.fromkeys(guess for part in parts if (guess := _best_guess(part))))
    # "12 rue de la Gare" under a German text is an address and no French text.
    found = [lang for lang in guesses if any(
        _best_guess(part) == lang and len(_TELLS[lang].intersection(part)) >= _OWN_TEXT for part in parts)]
    if len(found) > 1:
        return found
    whole = _best_guess(words)
    if len(guesses) < 2:
        return [whole] if whole else []
    # A second one that is not sure: only where the first is the whole's as well.
    return found if found and found[0] == whole else []


def written_in(text: Optional[str]) -> Optional[str]:
    """"lb", "de", "fr" or "en"; None when it is short, mixed or not clear."""
    found = languages_in(text)
    return found[0] if len(found) == 1 else None


_CODES = {"LU": "lb", "LB": "lb", "DE": "de", "FR": "fr", "EN": "en", "PT": "pt"}
# The same rules as in the app, see essentials.ts: "LU/FR/DE/EN", or "LU DE FR".
_ROW = re.compile(r"\b(?:LU|LB|DE|FR|EN|PT)(?:\s?/\s?(?:LU|LB|DE|FR|EN|PT)\b)+|\bLU(?:\s(?:DE|FR|EN|PT)\b)+")
# With slashes it is also how leaflets, forms and boards are labelled: only
# where the line is about languages. As a row of its own it is the nature parks'.
_ABOUT = re.compile(r"sprach|sproch|langue|language|lingua|l[ií]ngua|gesproch|geschwat|\bparl", re.IGNORECASE)
_PRINTED = re.compile(r"sous-titr|subtit|untertit|ënnertit|\b(?:st|vo|ov|film|kino|livres?|books?)\b|cin[ée]|text|buch|bücher|bicher|flyer|dokument|formul", re.IGNORECASE)
_TITLE = (
    ("en", re.compile(r"\(EN\)|\bin english\b|\ben anglais\b", re.IGNORECASE)),
    ("de", re.compile(r"\(DE\)|\bauf deutsch\b|\bin deutscher sprache\b|\ben allemand\b", re.IGNORECASE)),
    ("fr", re.compile(r"\(FR\)|\ben français|\bauf französisch\b|\bin french\b", re.IGNORECASE)),
    ("lb", re.compile(r"\((?:LU|LB)\)|\bop lëtzebuergesch|\bauf luxemburgisch\b|\ben luxembourgeois\b", re.IGNORECASE)),
)


def spoken_there(title: Optional[str], text: Optional[str]) -> List[str]:
    """The languages the organiser says are spoken; empty where nobody says."""
    text = re.sub(r"\s+", " ", unicodedata.normalize("NFC", text or ""))
    title = unicodedata.normalize("NFC", title or "")
    row = _ROW.search(text)
    if row:
        before = text[max(0, row.start() - 60):row.start()]
        if not _PRINTED.search(before[-25:]) and ("/" not in row.group() or _ABOUT.search(before)):
            return list(dict.fromkeys(_CODES[code] for code in re.findall(r"[A-Z]{2}", row.group())))
    return [] if _PRINTED.search(title) else [lang for lang, sign in _TITLE if sign.search(title)]
