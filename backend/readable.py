"""What a stored text looks like once it is fit to be read.

Applied when an event is read, not when it is stored: the raw text stays in the
database, so a rule that turns out wrong is changed here and nothing is lost.

And `is_notice`: a commune's calendar also carries the glass collection, the
closed town hall and the general assembly of the fire brigade. True, useful,
and not something to do with children on a Saturday.
"""
from __future__ import annotations

import html
import re
import unicodedata
from typing import Any, Dict

# A shortcode carries settings: [pdf-embedder url="…"]. "[TEMPLE OF METAL]" and
# "[FR]" are things a person wrote, and stay.
_SHORTCODE = re.compile(r"\[/?[a-z][\w-]*\s+[\w-]+=[^\]]*(?:\]|$)", re.IGNORECASE)
_MORE_LATER = re.compile(r"\s*\(\s*de plus amples informations.*$", re.IGNORECASE | re.DOTALL)
# The whole text on some communes' pages: "see the leaflet", and its file name.
_SEE_LEAFLET = re.compile(r"^\s*veuillez trouver ci-joint (le|la|les) (dépliant|flyer|affiche)", re.IGNORECASE)
_DATE_TAIL = re.compile(
    r"\s*[|–—-]\s*(?:(?P<d>\d{1,2})\.(?P<m>\d{1,2})\.(?P<y>\d{4})(?:,?\s+\d{1,2}:\d{2})?"
    r"|(?P<d2>\d{1,2})\s+(?P<mon>[A-Za-z]{3})[a-z]*\.?\s+(?P<y2>\d{4}))\s*$")
_MONTHS = {m: i for i, m in enumerate(
    "jan feb mar apr may jun jul aug sep oct nov dec".split(), 1)}

_NOTICE = re.compile(
    r"\bassembl[ée]e?s?\s+g[ée]n[ée]rales?\b|generalversammlung|\bconseil communal\b|gemengerotssëtzung"
    r"|offäll|\bd[ée]chets\b|sperrmüll|elektroschrott|^(pabeier|papier|verre|glas)(\s*[–-]\s*(papier|verre))?$"
    r"|(asammel\w*|sammlung|enlèvement|collecte)\b.*(chrëschtbeem|sapins)"
    r"|^fermeture\b|^horaires\b|^actualités\b"
    r"|s[ée]ances?\s+d.informations?\s+juridiques?|^conférence d.information\b"
    r"|rafraîchissement du code de la route"
    r"|^(appel à candidatures|call for applications|ausschreibung)\b"
    # A ride home on New Year's Eve, not a party on a bus.
    r"|^(silvester\W+)?(late\s+)?night\s?(life\s?)?bus\b(?!.*(party|tour))"
    # The zoo's programmes for school classes, one page for each age, and its news page.
    r"|^programm zooschule\b|^veranstaltungen\s*\|"
    r"|chrëschtbeem\w*\W+a?samm(el|lung)"
    r"|^valorlux$|^versammlung für die lokalen vereine$",
    re.IGNORECASE)


def is_notice(title: Any) -> bool:
    """An announcement rather than an outing. Judged by the title alone."""
    if isinstance(title, dict):
        title = title.get("de") or title.get("fr") or title.get("en")
    return bool(_NOTICE.search(unicodedata.normalize("NFC", str(title or "")).strip()))


def _same(a: str, b: str) -> bool:
    return re.sub(r"\W+", "", a).casefold() == re.sub(r"\W+", "", b).casefold()


def tidy_title(title: str, start_date: str = "") -> str:
    """The name of the event, without the date the card shows anyway.

    A date that is not the event's own stays: then it is information.
    """
    text = _MORE_LATER.sub("", html.unescape(title or "")).strip()
    tail = _DATE_TAIL.search(text)
    if tail:
        year = tail["y"] or tail["y2"]
        month = int(tail["m"]) if tail["m"] else _MONTHS.get(tail["mon"].lower(), 0)
        if f"{year}-{month:02d}-{int(tail['d'] or tail['d2']):02d}" == start_date:
            text = text[:tail.start()].strip()
    return text or title


def whole_words(text: str, limit: int) -> str:
    """The beginning, up to the last whole word, and a sign that it goes on."""
    if len(text) <= limit:
        return text
    return re.sub(r"[\s,;:–—-]+$", "", text[:limit + 1].rsplit(None, 1)[0]) + " …"


# Their calendars hand out the beginning of the text only, in the middle of a word.
_CUT_SHORT = re.compile(r"^(casino luxembourg|geo-expo|dudelange|château de vianden)", re.IGNORECASE)
# The page hides the address from programs, and "per E-Mail an ." is what is left.
# The space before the full stop gives it away: "Bitte melden Sie sich per E-Mail an." is whole.
_BY_MAIL = r"(?:per|par|via)\s+(?:e-?mail|courriel)"
_OR_NO_ADDRESS = re.compile(rf"\s*(?:,|\b(?:oder|und|ou|et))\s*{_BY_MAIL}\s+(?:an|à)\s+(?=[.,;])", re.IGNORECASE)
_NO_ADDRESS = re.compile(rf"\b({_BY_MAIL})\s+(?:an|à)\s+(?=[.,;])", re.IGNORECASE)
_OPEN_END = re.compile(r"\s+(?:oder|und|ou|et|or|and)\s*$", re.IGNORECASE)


def _mended(text: str, source: str) -> str:
    text = _OPEN_END.sub("", _NO_ADDRESS.sub(r"\1", _OR_NO_ADDRESS.sub("", re.sub(r"\s*\[(?:…|\.\.\.)\](?:\s|\\n)*$", " …", text))))
    if len(text) > 80 and _CUT_SHORT.match(source) and re.search(r"[^\W\d_]$", text):
        # The last word stays: it may be whole, "Eintritt frei". A single letter is not.
        text = re.sub(r"\s+[^\W\d_]$", "", text) + " …"
    return text


# What a house says about itself on every page that has no text of its own.
_ABOUT_THE_HOUSE = re.compile(r"^through its collection, exhibitions, programmes and partnerships, mudam", re.IGNORECASE)


def tidy_text(text: str, title: str) -> str:
    """The description, or "" when it only says the title again."""
    text = re.sub(r"\s{2,}", " ", _SHORTCODE.sub(" ", html.unescape(text or ""))).strip()
    if _same(text, title) or (len(text) < 200 and _SEE_LEAFLET.match(text)) or _ABOUT_THE_HOUSE.match(text):
        return ""
    return text


def readable(doc: Dict[str, Any]) -> Dict[str, Any]:
    """A copy with title, short and description made readable."""
    out = dict(doc)
    titles = out.get("title")
    if not isinstance(titles, dict):
        return out
    out["title"] = {lang: tidy_title(t, out.get("start_date") or "") if t else t
                    for lang, t in titles.items()}
    for field in ("short", "description"):
        texts = out.get(field)
        if isinstance(texts, dict):
            out[field] = {
                # The raw title counts as well: "Concert | 03.02.2027 19:30"
                # under "Concert" is still the title again.
                lang: "" if t and _same(t, titles.get(lang) or "")
                else tidy_text(t, out["title"].get(lang) or "") if t else t
                for lang, t in texts.items()}
    # "mit natürlichen M" and "gi verschidde": the importer keeps 120 letters, so
    # one of exactly that length goes on, unless it happens to end a sentence.
    raw = doc.get("short")
    for lang, text in (out.get("short") or {}).items() if isinstance(raw, dict) else ():
        if text and len(raw.get(lang) or "") == 120 and not re.search(r"[.!?…]$", text):
            out["short"][lang] = whole_words(text, len(text) - 1)
    # Their preview texts end where the letters ran out: "machen Lehm zum".
    for lang, text in (out.get("short") or {}).items() if isinstance(raw, dict) else ():
        if text and len(text) >= 80 and re.search(r"[^\W\d_]$", text) and not re.search(r"[\w.]@[\w.]+$|\.\w{2,4}$", text):
            out["short"][lang] = text + " …"
    for lang, text in (out.get("description") or {}).items() if isinstance(out.get("description"), dict) else ():
        if text:
            out["description"][lang] = _mended(text, str(out.get("source_name") or ""))
    return out
