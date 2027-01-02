"""Which of the app's categories an event actually belongs to.

The filter had one bucket. 437 of 528 events carried "Culture, Festivals",
because that is the default on the 52 commune sources and almost nothing ever
overrode it — so choosing "Festivals" returned nearly everything and choosing
"Playgrounds" returned one row. A filter that cannot separate is not a filter.

"Festivals" on a commune feed is also a claim, and mostly a wrong one: those
feeds carry road closures, waste collection and council notices alongside the
village fête. The default is therefore the neutral "Culture", and an event is
promoted out of it only when its own text says something.

What this can reach is limited by what there is to read. Measured across the
live database, 189 of 528 events carry a recognisable signal in their title or
short text — the descriptions add nothing, because the median description is
17 characters and 213 events have none at all. So roughly a third gets a real
category and the rest keeps the default, which is an honest improvement rather
than a complete one.

In December 2026 the bucket was back under another name: 633 of 718 events
said "Culture", every orchestra evening said "Workshops" too because that was
its source's default, and there was no category for a concert, a play, a match
or a raclette. Hence Music, Theatre, Sports and Food — and hence the order in
which things are believed: the title and what the organiser files the event
under (page_kind.py) first, the running text only when both are silent. Text
mentions things; "sources d'inspiration" once put a poet under Water.

The vocabulary is fixed by the app: a category the frontend does not know is
not a category, it is an event that no filter will ever return. See
test_categorise for the check that keeps the two in step.
"""
from __future__ import annotations

import re
import unicodedata
from typing import Dict, List, Tuple

# Exactly the frontend's CATEGORIES in src/data/places.ts. Kept in the same
# order so a diff between the two files is readable.
CATEGORIES: Tuple[str, ...] = (
    "Animals",
    "Culture",
    "Music",
    "Theatre",
    "Playgrounds",
    "Water",
    "Nature",
    "Sports",
    "Workshops",
    "Festivals",
    "Food",
)

# Signals in the four languages events arrive in. Deliberately narrow: a word
# that only sometimes indicates the category is worse than no signal, because
# a wrong category is invisible — the event simply stops appearing under the
# right one and starts appearing under a wrong one.
SIGNALS: Dict[str, str] = {
    "Workshops": (
        r"workshop|atelier(?!s? de r[ée]paration)|\bcours\b|coursen?\b|kachcours|bamschn|"
        r"kurs(?:us|en?)?\b|stage\s+(?:d'|de\s)|formatioun|initiation|masterclass|"
        r"seminar|repair caf[ée]|upcycling|lederarbeiten|obstbaum|make your own|"
        r"youth corner|dream up your"
    ),
    "Festivals": (
        r"f[eê]tes?\b|festival|kirmes|kiermes|kermesse|fouer|foires?\b|braderie|"
        r"maart\b|\bmarch[ée]s?\b(?! (?:populaire|internationale))|market\b|floumoart|brocante|vide-dressing|"
        r"second hand|kleedertosch|f[ée]st\b|festa\b|fiesta\b|"
        # Carnival. "Fuesbal" is a ball; football is "Futtball".
        r"karneval|carnaval|kavalkad|\bfues(?!t)|fasbal|bue?rgbrennen|buergchilli|brandons|"
        r"\bbal\b|\b(?!cannibal|global|verbal|tribal|handbal)\w{4,}bal\b|dansant|party\b|clubbing|apr[èe]s[- ]ski|gaudi\b|"
        r"silvester\b|weihnachtsdorf|chr[ëe]schtduerf|sylvestre|neijoer\w*(?:p[aä]tt|apero|wäipatt)|xmas|advent|"
        r"trakt[eo]r\w* ?tour|nationalfeierdag|chasse aux (?:oe|œ)ufs|liichtmess"
    ),
    "Animals": (
        r"d[ée]ierepark|tierpark|zoo\b|ferme p[ée]dagogique|"
        r"bauerenhaff|streichelzoo|aquarium|volière|päerd|chevaux"
    ),
    "Water": (
        r"schwamm|piscine|swimming|baden\b|bueden\b|bued\b|"
        r"plage\b|strand\b|kayak|kanu|cano[eë]|stand[- ]?up[- ]?paddle|pedalo"
    ),
    "Nature": (
        r"wanderung|\bwandern\b|wanderweg|randonn[ée]e|naturpad|naturlehrpfad|bësch\b|forêt|"
        r"jardin|gaart\b|arboretum|botanique|vogelkundlech|obstbaum|bamschn|"
        r"promenade guid[ée]e|naturschutz|trëppeltour|balade|grouss botz|"
        r"marche populaire|marche internationale|\bivv\b"
    ),
    "Playgrounds": (
        r"spillplaz|spielplatz|aire de jeux|playground|"
        r"spillfest|kannerspillplaz"
    ),
    "Sports": (
        r"\bsports?\b|sportiv|\b(?:winter|summer|sommer|hierscht|super|kanner|kids|jugend)[ -]?cup\b|kampfsport|tournoi|turnier|badminton|\bbbc\b|zumba|\bdarts\b|"
        r"(?<!freien )\b(?!(?:kreis|ver|ab)lauf\b)\w*lauf\b|\b(?!kreesl)\w{4,}laf\b|(?<!hall de )(?<!salle de )gymnasti|pilates|stretching|aerobic|cornhole|"
        r"marathon|yoga|qigong|\bivv\b|marche populaire|"
        r"marche internationale|futtball|foussball|fußball|\bfootball|handball|v[ée]lo\b"
    ),
    "Theatre": (
        r"theater|th[ée][âa]tre|kabaret|cabaret|spectacle|spektakel|comedy|sketch|"
        r"\bkino(?!stars?\b)|cin[ée]ma|\bfilm|film\b|filmno|musicals?\b|krëppespill|hänsel|\bballet|tanzst[üu]ck|tanztheater|spectacle de danse|danzst[ée]ck|"
        r"lac des cygnes|casse-noisette|nutcracker|nussknacker"
    ),
    "Music": (
        r"konzert|concert|conzert|musek\b|musique\b|musik\b|\bmusic\b|orchest|chorale|\bchor\b|"
        r"ensemble vocal|sängerbond|kammerata|carols|auditions?\b|percussion|"
        r"philharmoni(?!e\b)|\bdj\b|\bband\b|\bsange? fir|\bopér|\boper\b|\bjazz|pianist"
    ),
    "Food": (
        r"raclette|choucroute|scampi|hierken|träipe|kniddel|w[äa]inowend|\bwine\b|"
        r"iessen\b|\bessen\b|brunch|grillen\b|gl[üu]h?w[äa]i|glühwein|fierkel|dîner|\bapero|béier|"
        r"(?:italienesch|italienisch|finnesch)en owend"
    ),
    "Culture": (
        r"exposition|ausstellung|vernissage|mus[ée]e\b|museum|"
        r"lesung|conf[ée]rence|bicherbus|b[ei]*cherd[ae]*g|konscht\b"
    ),
}

# What organisers file an event under. Their words are few and mean one thing,
# so "Metal" or "scène" may count here and nowhere else.
KINDS: Dict[str, str] = {
    "Workshops": r"workshop|masterclass|atelier",
    "Theatre": r"comedy|th[ée][âa]tre|theater|cabaret|sc[èe]ne|\bfilm",
    "Music": (
        r"musi[cqk]|metal|\brock\b|\bpop\b|jazz|blues|hip-hop|reggae|r&b|classical|alternative|"
        r"symphon|chamber|kammer|vo[ck]al|r[ée]cital|rezital|crossover|concert"
    ),
    "Sports": r"\bsports?\b(?! et loisirs)|zumba",
    "Festivals": r"kermesse|foires",
    "Culture": r"exposition|rencontre|conf[ée]rence|litt[ée]rature|r[ée]sidence|bicherbus",
}

_COMPILED = {name: re.compile(pattern, re.I) for name, pattern in SIGNALS.items()}
_KINDS = {name: re.compile(pattern, re.I) for name, pattern in KINDS.items()}

# Checked most-specific first: a "Kannerfest am Spillplaz" is a playground
# before it is a party. Culture comes last because it is also the fallback.
ORDER = ("Playgrounds", "Animals", "Water", "Workshops", "Sports", "Nature",
         "Theatre", "Music", "Festivals", "Food", "Culture")

FALLBACK = ["Culture"]

# A default made only of these says nothing in particular: it is what a source
# carries because somebody had to put something, and half of what it publishes
# is something else. Anything beyond them was chosen for that source — the Parc
# Merveilleux is configured as Animals, Nature, Playgrounds — and a keyword in
# one event's title is a worse answer than that.
GENERIC = {"Culture", "Festivals", "Workshops", "Music"}

# "Theaterowend – Harmonie Clemency": what follows the dash is who invites.
_WHO_INVITES = re.compile(r"\s[–—-]\s")


# The running text is only asked about these. It mentions workshops, gardens
# and mulled wine in passing; a play or a concert it announces.
_FROM_TEXT = {"Music", "Theatre", "Sports", "Festivals"}


def _found(patterns: Dict[str, re.Pattern], text: str) -> List[str]:
    # Some feeds write "ü" as two characters, and "Glüwäin" then matches nothing.
    text = unicodedata.normalize("NFC", text)
    return [name for name in ORDER if name in patterns and patterns[name].search(text)]


def _from_title(title: str) -> List[str]:
    head = _WHO_INVITES.split(title, maxsplit=1)[0]
    return _found(_COMPILED, head) or _found(_COMPILED, title)


def categorise(title: str, description: str = "", kind: str = "",
               default: List[str] | None = None) -> List[str]:
    """The categories this event belongs to.

    A curated source default wins outright. Otherwise the title and the
    organiser's own label decide, then the running text, then the default.

    Returns at most two: more than that reads as "everything" in a row of
    filter chips, and the second is already the weaker guess.
    """
    fallback = list(default or FALLBACK)
    if default and not set(default) <= GENERIC:
        return fallback

    found, stated = set(_from_title(title or "")), set(_found(_KINDS, kind or ""))
    if stated:
        # A band is called Dream Theater. What the house files it under wins,
        # and the title only adds what a genre does not say.
        found = stated | (found & {"Festivals", "Workshops"})
    # A concert hall's own default is better than a word in its programme note.
    if not found and set(fallback) <= {"Culture", "Festivals"}:
        found = set(_found(_COMPILED, description or "")) & _FROM_TEXT
    # "Culture" beside something more precise adds nothing to filter on.
    if len(found) > 1:
        found.discard("Culture")
    return [name for name in ORDER if name in found][:2] or fallback
