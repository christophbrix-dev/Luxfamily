"""One event, one card.

The same concert reaches us more than once: through two sources that read the
same site, through a sister site that republishes it, and once per language
from houses with a German, a French and an English page. In December 2026 that
was roughly one card in six.

The rule errs towards showing twice. "Buergbrennen" on 13 February is on in
four communes, and those are four fires; hiding three of them would be worse
than any repetition. So a shared title is never enough — the entries must come
from the same site or the same source, on the same day, in the same town, and
nothing about them may disagree.

Nothing is deleted and nothing is marked. The list is folded each time it is
read, after the filters: somebody searching for the French title still finds
the event, because the French entry is then the only one there is to show.
"""
from __future__ import annotations

import re
import unicodedata
from collections import defaultdict
from typing import Any, Dict, Iterable, List, Optional, Tuple
from urllib.parse import urlparse

from town_names import canonical_town

LANGUAGES = ("de", "fr", "en", "lb")
# Which language's entry stands for the others. German first, because it is
# what the app falls back to for Lëtzebuergesch.
_PREFERRED = {"lb": 0, "de": 1, None: 1, "fr": 2, "en": 3}
# Up to here a "description" is the title again, or a line of boilerplate.
_SAYS_SOMETHING = 60

# What the comparison reads, for the database projection.
FIELDS = ("id", "title", "start_date", "end_date", "time", "town", "venue", "venue_address",
          "source_id", "external_id", "image", "short", "description", "page_gone_since")


def _text(value: Any) -> str:
    if isinstance(value, dict):
        value = value.get("de") or value.get("en") or value.get("fr") or ""
    return re.sub(r"\W+", " ", unicodedata.normalize("NFKC", str(value or "")).casefold()).strip()


def _page(row: Dict[str, Any]) -> Tuple[str, str, Optional[str]]:
    """(site, path, language) of the page this came from."""
    url = urlparse(str(row.get("external_id") or ""))
    if url.scheme not in ("http", "https"):
        return "", "", None
    path = url.path.rstrip("/")
    first = path.split("/")[1] if "/" in path else ""
    # The query stays: some calendars tell events apart only by ?id=.
    return (url.netloc.removeprefix("www."), f"{path}?{url.query}",
            first if first in LANGUAGES else None)


def _same_origin(a: Dict[str, Any], b: Dict[str, Any]) -> bool:
    if a.get("source_id") and a.get("source_id") == b.get("source_id"):
        return True
    return bool(_page(a)[0]) and _page(a)[0] == _page(b)[0]


def _in_another_language(a: Dict[str, Any], b: Dict[str, Any]) -> bool:
    """Two pages of one site under /de/ and /fr/."""
    (site_a, _, lang_a), (site_b, _, lang_b) = _page(a), _page(b)
    return bool(site_a) and site_a == site_b and bool(lang_a and lang_b) and lang_a != lang_b


_SOLD_PATH = re.compile(r"-(?:ausgebucht|ausverkauft|complet|sold-?out|fully-booked)(?=\?|$)", re.IGNORECASE)


def _sold_twin(a: Dict[str, Any], b: Dict[str, Any]) -> bool:
    """".../wintervoegel" and ".../wintervoegel-ausgebucht": the page moved when the last seat went."""
    (site_a, path_a, _), (site_b, path_b, _) = _page(a), _page(b)
    if not site_a or site_a != site_b or path_a == path_b or (a.get("time") and b.get("time") and a["time"] != b["time"]):
        return False
    return _SOLD_PATH.sub("", path_a) == _SOLD_PATH.sub("", path_b)


# A name many villages have. "Réidener Schwämm" there is once.
_ANY_HALL = re.compile(r"centre (?:culturel|polyvalent)|salle|hall|[ée]glise|kierch|kiirch|[ée]cole|schoul|mairie|gemeng|commune|place|sal\b", re.IGNORECASE)


def _town(row: Dict[str, Any]) -> str:
    return canonical_town(row.get("town"))


def _hour(row: Dict[str, Any]) -> str:
    return str(row.get("time") or "")[:5]


def _told_by_two_communes(a: Dict[str, Any], b: Dict[str, Any]) -> bool:
    """The carnival at the pool of Redange, in the calendars of two communes around
    it, each with the event in its own name. Same words, same house, same hour."""
    house = _text(a.get("venue"))
    return bool(a.get("source_id") != b.get("source_id") and _hour(a) and _hour(a) == _hour(b) and len(house) >= 10
                and not _ANY_HALL.search(house) and house == _text(b.get("venue")) and _text(a.get("title")) == _text(b.get("title")))


_WHICH_DAY = re.compile(r"(?:day|tag|dag|jour)\d{1,2}$")


def _house_and_commune(a: Dict[str, Any], b: Dict[str, Any]) -> bool:
    """"Jazzorwhatever!? - Day 1" on the page of the Brandbau, "Jazz or whatever!?"
    in the agenda of the town: one house, one minute, and the same letters."""
    if a.get("source_id") == b.get("source_id") or not _hour(a) or a.get("time") != b.get("time") or _town(a) != _town(b):
        return False
    short, long = sorted((_text(row.get("venue")) for row in (a, b)), key=len)
    if len(short) < 6 or _ANY_HALL.search(short) or not f"{long} ".startswith(f"{short} "):
        return False
    one, two = (_text(row.get("title")).replace(" ", "") for row in (a, b))
    if _WHICH_DAY.search(one) and _WHICH_DAY.search(two):
        return one == two  # "Day 1" and "Day 2" are two.
    one, two = _WHICH_DAY.sub("", one), _WHICH_DAY.sub("", two)
    return one == two and len(one) >= 8


def _misspelt(a: Dict[str, Any], b: Dict[str, Any]) -> bool:
    """"Yasmine Hamdan" and "Hamdam", the same evening in the same town. One longer
    word differs by a letter; "Gruppe A" and "B", "VF" and "VO" are two events."""
    if not _hour(a) or a.get("time") != b.get("time") or _town(a) != _town(b):
        return False
    houses = {_text(row.get("venue")) for row in (a, b)} - {""}
    one, two = _text(a.get("title")).split(), _text(b.get("title")).split()
    if len(houses) > 1 or len(one) != len(two) or len(one) < 2:
        return False
    apart = [(x, y) for x, y in zip(one, two) if x != y]
    if len(apart) != 1:
        return False
    x, y = apart[0]
    return len(x) == len(y) >= 5 and not re.search(r"\d", x + y) and sum(c != d for c, d in zip(x, y)) == 1


def _one_place(a: Dict[str, Any], b: Dict[str, Any]) -> bool:
    if a.get("town") and a.get("town") == b.get("town"):
        return True
    street = _text(a.get("venue_address"))
    return any(c.isdigit() for c in street) and street == _text(b.get("venue_address"))


def _same_event(a: Dict[str, Any], b: Dict[str, Any]) -> bool:
    """Both rows start on the same day; the caller has seen to that."""
    if _told_by_two_communes(a, b) or _house_and_commune(a, b) or _misspelt(a, b):
        return True
    if a.get("time") and b.get("time") and a["time"] != b["time"]:
        return False
    # Two calendars announce the same evening. The hour and the house have to be
    # stated on both, and they have to mean one house: every commune has a
    # "Centre culturel", so the commune or the street has to agree as well.
    if (a.get("source_id") != b.get("source_id") and a.get("time") and a.get("time") == b.get("time")
            and _text(a.get("venue")) and _text(a.get("venue")) == _text(b.get("venue"))
            and _text(a.get("title")) == _text(b.get("title")) and _one_place(a, b)):
        return True
    page_a, page_b = _page(a), _page(b)
    if page_a[0] and page_a[:2] == page_b[:2]:
        # The same page twice — unless it is a listing whose events share it.
        return _text(a.get("title")) == _text(b.get("title"))
    if _sold_twin(a, b):
        return True
    if not _same_origin(a, b) or _town(a) != _town(b):
        return False
    if _text(a.get("title")) != _text(b.get("title")):
        return False
    if _in_another_language(a, b):
        return True
    # The event moved to a new address and the old page is dead. That is no
    # second showing, whatever the old entry never told us about its time.
    if bool(a.get("page_gone_since")) != bool(b.get("page_gone_since")):
        return True
    # Two pages in one language, and no time on either: not knowing is not
    # agreeing. Pétange's library bus has two pages with the same title, day
    # and text — 11:15 by the church, 13:15 in Rodange. Both have to stay.
    if not (a.get("time") and b.get("time")):
        return False
    # Two entries that each explain themselves, differently, are two events.
    said = [_text(r.get("description")) for r in (a, b)]
    return said[0] == said[1] or min(map(len, said)) < _SAYS_SOMETHING


_FULL = r"(?:ausgebucht|ausverkauft|ausverkaaft|complet|fully booked|sold[ -]?out)"
# Set apart: in brackets, in capitals, or behind a dash. "Petit-déjeuner complet"
# is a breakfast. The app reads titles the same way, see eventLists.ts.
_SOLD_OUT = re.compile(
    rf"\((?:[^)]*\s)?(?i:{_FULL})(?:\s[^)]*)?\)|\b(?:AUSGEBUCHT|AUSVERKAUFT|AUSVERKAAFT|COMPLET|FULLY BOOKED|SOLD[ -]?OUT)\b"
    rf"|(?:^|[-–|:·]\s*)(?i:{_FULL})\s*(?:$|[-–|:·!])")


def says_sold_out(title: Any) -> bool:
    return bool(_SOLD_OUT.search(str(title or "")))


def without_sold_out(title: str) -> str:
    if not says_sold_out(title):
        return title
    return re.sub(r"\s{2,}", " ", _SOLD_OUT.sub(" ", title or "")).strip(" -–|:·!") or title


def _sold_out(row: Dict[str, Any]) -> bool:
    return any(says_sold_out(v) for v in (row.get("title") or {}).values())


def _translations(rows: List[Dict[str, Any]]) -> List[List[Dict[str, Any]]]:
    """Entries whose titles differ because the language does.

    Same site, day, time, end, town and picture. When one language appears
    twice there are at least two events behind the picture and no way to tell
    which belongs to which — then none of them are folded. Unless the titles tell:
    a workshop that is sold out and one that is not, each in three languages.
    """
    groups = defaultdict(list)
    for row in rows:
        site, _, lang = _page(row)
        if lang and row.get("image"):
            groups[(site, row.get("time"), row.get("end_date"), row.get("town"),
                    row["image"])].append((lang, row))
    out = []
    for group in groups.values():
        apart = [[(lang, row) for lang, row in group if _sold_out(row) is full] for full in (False, True)]
        # One page of three may be the only one that says "sold out" yet.
        for part in ([group] if len({lang for lang, _ in group}) == len(group) else apart):
            if len(part) > 1 and len({lang for lang, _ in part}) == len(part):
                out.append([row for _, row in part])
    return out


def _quality(row: Dict[str, Any]) -> Tuple[Any, ...]:
    """Smaller is better. Ends in the id, so the choice never flickers."""
    return (bool(row.get("page_gone_since")), not _SOLD_PATH.search(_page(row)[1]), _PREFERRED[_page(row)[2]], not row.get("image"), not row.get("time"),
            # Two ends for one thing: the earlier one leaves nobody standing there.
            str(row.get("time") or ""),
            -len(_text(row.get("description"))), str(row.get("id")))


def without_duplicates(rows: Iterable[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """The rows in their order, each event once, by its best entry."""
    return [best for best, _ in folded(rows)]


def _by_language(best: Dict[str, Any], group: List[Dict[str, Any]]) -> Dict[str, Dict[str, Any]]:
    """The entry from the house's French page for who reads French, and so on.
    Nothing when all of them come from pages in one language."""
    site, _, own = _page(best)
    if not own:
        return {}
    found: Dict[str, Dict[str, Any]] = {}
    for row in sorted(group, key=_quality):
        other, _, lang = _page(row)
        if other == site and lang and not row.get("page_gone_since"):
            found.setdefault(lang, row)
    return {**found, own: best} if len(found) > 1 else {}


def folded(rows: Iterable[Dict[str, Any]]) -> List[Tuple[Dict[str, Any], Dict[str, Dict[str, Any]]]]:
    """(best entry, {language: the entry from the page in it}) for each event."""
    rows = list(rows)
    days = defaultdict(list)
    for index, row in enumerate(rows):
        days[row.get("start_date")].append(index)

    parent = list(range(len(rows)))

    def root(i: int) -> int:
        while parent[i] != i:
            i = parent[i]
        return i

    for day in days.values():
        # Two showings on one day and an entry without a time: it could be
        # either, so it may not tie the two together. Each group agrees as a
        # whole or stays apart.
        members = {i: [i] for i in day}

        def join(i: int, j: int, agree) -> None:
            a, b = root(i), root(j)
            if a == b or not all(agree(rows[x], rows[y]) for x in members[a] for y in members[b]):
                return
            parent[b] = a
            members[a] += members.pop(b)

        by_index = {id(rows[i]): i for i in day}
        for group in _translations([rows[i] for i in day]):
            for other in group[1:]:
                join(by_index[id(group[0])], by_index[id(other)], lambda a, b: True)
        # Three languages of a workshop and the three of it sold out: the French
        # page has nothing in common with the German one that moved, and yet they
        # are one. What ties them is the twin; that the hours agree is asked of all.
        for position, i in enumerate(day):
            for j in day[position + 1:]:
                if _sold_twin(rows[i], rows[j]):
                    join(i, j, lambda a, b: a.get("time") == b.get("time") and _same_origin(a, b))
        for position, i in enumerate(day):
            for j in day[position + 1:]:
                join(i, j, _same_event)

    best: Dict[int, Dict[str, Any]] = {}
    groups: Dict[int, List[Dict[str, Any]]] = defaultdict(list)
    order: List[int] = []
    for i, row in enumerate(rows):
        r = root(i)
        groups[r].append(row)
        if r not in best:
            order.append(r)
            best[r] = row
        elif _quality(row) < _quality(best[r]):
            best[r] = row
    return [(best[r], _by_language(best[r], groups[r])) for r in order]
