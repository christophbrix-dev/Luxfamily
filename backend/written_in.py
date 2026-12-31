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


def _best_guess(words: List[str]) -> Optional[str]:
    share = sorted(((sum(w in tells for w in words) / len(words), lang) for lang, tells in _TELLS.items()), reverse=True)
    (best, lang), (second, _) = share[:2]
    return lang if best >= 0.18 and best >= second * 1.3 else None


def written_in(text: Optional[str]) -> Optional[str]:
    """"lb", "de", "fr" or "en"; None when it is short, mixed or not clear."""
    plain = _PRICE_LINE.sub("", unicodedata.normalize("NFC", text or "")).lower()
    words = re.findall(r"[^\W\d_]+", plain)
    if len(words) < 10:
        return None
    if len(words) >= 40:
        # Three languages below each other: ask each part.
        size = -(-len(words) // 3)
        parts = {guess for i in range(0, len(words), size) if (guess := _best_guess(words[i:i + size]))}
        if len(parts) > 1:
            return None
    return _best_guess(words)
