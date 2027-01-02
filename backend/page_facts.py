"""What an event's own page states beside its text: for whom, and what it costs.

The Casino prints "Alter: 3 bis 6 Jahre" and "Teilnahmegebühr: 6 €" below a
workshop, and the city "Public : à partir de 12 ans". None of it is in the data
the pages declare, so the app said "no age given" under a workshop for children
from six, and two parents would have taken a girl of three.

Only what stands behind a label and its colon is read: the Kulturfabrik has
"Kids 6-12 ans" in the frame of every page, and a dry run gave that age to all
of its concerts. And only when the page does not
contradict itself: a margin names the next five events with ages of their own.
Pure functions, no network.
"""
from __future__ import annotations

import re
import unicodedata
from typing import Dict, NamedTuple, Optional

from bs4 import BeautifulSoup

from age_hints import AgeHint, read_age
from page_times import page_text
from price_hints import PriceHint, read_tariff

_NO_AGE = AgeHint(None, None, "unknown")
_NO_PRICE = PriceHint(None, False, "unknown")

_FOR_WHOM = re.compile(
    r"(?<!\w)(?:alter|[âa]ge|ages|public|publikum|zielgruppe)\s*:\s*"
    # Looked at and not taken along: the next label may begin within these words.
    r"(?=((?:(?:ab|vun|von|à partir de|dès|from|de)\s+)?\d{1,2}(?!\d|[.,:h]\d)[^.;:€|]{0,40}))", re.IGNORECASE)
# Without a colon only right behind the event's own hour: "17h00 Kids 6 - 12 years".
_BEHIND_THE_HOUR = re.compile(
    r"\d{1,2}[h:]\d{2}\s+(?:kids|kinder|enfants|kanner|children)\s+(?=(\d{1,2}\s*[-–]\s*\d{1,2}\s*\w{2,6}))", re.IGNORECASE)
_FEE = re.compile(
    r"(?<!\w)(?:teilnahmegebühr|participation fee|frais de participation|droit de participation|prix de participation|participation"
    r"|eintrittspreis|prix d['’]entrée|entrance fee)\s*:\s*([^|]{1,60})", re.IGNORECASE)


# The whole of what the button says. "Abonnieren Sie unseren Newsletter" is none.
_SIGN_UP_BUTTON = re.compile(r"(?:anmelden|sich anmelden|s['’]inscrire|je m['’]inscris|register|sign up|umellen|sech umellen)", re.IGNORECASE)


class Stated(NamedTuple):
    age: AgeHint
    price: PriceHint
    sign_up: str = ""


def sign_up_link(html: str) -> str:
    """Where the button "Anmelden" in the event's own text leads to. Not the one in
    the frame of the page, which is for an account or a newsletter."""
    soup = BeautifulSoup(html or "", "lxml")
    for tag in soup(["nav", "header", "footer", "aside", "form"]):
        tag.decompose()
    found = {a["href"] for a in soup.select("a[href]")
             if a["href"].startswith("https://") and _SIGN_UP_BUTTON.fullmatch(re.sub(r"\s+", " ", a.get_text(" ")).strip())
             and not re.search(r"login|log-in|account|konto|compte|newsletter|subscribe|list-manage|mailchimp|/users?/", a["href"], re.IGNORECASE)}
    return found.pop() if len(found) == 1 else ""


_MONTHS = re.compile(r"monat|mois|m[éi]int|month", re.IGNORECASE)
_MONEY = re.compile(r"\d\s*(?:€|eur)|€\s*\d", re.IGNORECASE)
_A_CHILD_PAYS = re.compile(
    r"^[^\d€]*(?:kind|enfant|kanner|child)|(?:für|pour|fir|for)\s+(?:les\s+|die\s+|d['’])?(?:kinder|enfants|kanner|children)"
    # "6 € pro Kind", but not "pro Kind-Erwachsenen-Paar".
    r"|(?:\b(?:pro|par|per)\s+|/\s*)(?:kind|enfant|child|kand)(?![\w-])", re.IGNORECASE)
_FREE_WORD = re.compile(r"\s*(?:gratuit|gratis|kostenlos|free\b|fr[äe]i\b)\w*"
    # "Gratuit pour les enfants" leaves open what their parents pay.
    r"(?!.{0,25}\b(?:für|fir|pour|for|bis|unter|ënner|jusqu|moins|under|up to|avec|mit|mat|with)\b)", re.IGNORECASE)


def _age_of(words: str) -> AgeHint:
    # "18 Monate bis 4 Jahre" is not "up to four".
    if _MONTHS.search(words):
        return _NO_AGE
    # "3 bis 6 Jahre" is a range only with its "von", see age_hints.
    return read_age(f"von {words}" if words[:1].isdigit() else words)


def _fee_of(words: str) -> PriceHint:
    """One amount, and not the children's: it is stored as what a grown-up pays."""
    if _FREE_WORD.match(words) and not _MONEY.search(words):
        return read_tariff("gratis")
    return _NO_PRICE if len(_MONEY.findall(words)) != 1 or _A_CHILD_PAYS.search(words) else read_tariff(words)


def stated_facts(html: str) -> Stated:
    text = unicodedata.normalize("NFC", page_text(html))
    ages = {hint for label in (_FOR_WHOM, _BEHIND_THE_HOUR) for m in label.finditer(text) if (hint := _age_of(m.group(1))).source == "event"}
    prices = {hint for m in _FEE.finditer(text) if (hint := _fee_of(m.group(1))).source == "event"}
    return Stated(ages.pop() if len(ages) == 1 else _NO_AGE, prices.pop() if len(prices) == 1 else _NO_PRICE, sign_up_link(html))


def _localized(text: str) -> Dict[str, str]:
    return {"en": text, "de": text, "fr": text}


def facts_to_store(doc: Dict, stated: Stated) -> Dict:
    """The fields to fill in. What the event's own text said already stays."""
    new: Dict = {}
    if stated.age.source == "event" and doc.get("age_source") != "event":
        new.update(age_min=stated.age.minimum or 0, age_source="event",
                   age_max=99 if stated.age.maximum is None else stated.age.maximum)
    price = stated.price
    if price.source == "event" and (doc.get("price_source") or "unknown") == "unknown":
        new.update(price_adult=price.adult, price_child=price.adult if price.is_free else None,
                   price_free=price.is_free, price_source="event",
                   price_label=_localized("Free entry" if price.is_free else f"{price.adult:.2f} €"))
    # Also when the button is gone: then there is nothing to sign up for any more.
    if stated.sign_up != (doc.get("sign_up_url") or ""):
        new["sign_up_url"] = stated.sign_up
    return new


def city_text(html: str) -> Optional[str]:
    """The prose of an event of the capital. Its calendar lists titles only."""
    body = BeautifulSoup(html or "", "lxml").select_one("div.event-body")
    if body is None:
        return None
    text = re.sub(r"[ \t\xa0]+", " ", body.get_text("\n"))
    # The picture's author and the remark that the text comes from echo.lu.
    text = re.split(r"\n\s*(?:©|Logos/ECHO|Contenu délivré par)", text, maxsplit=1)[0]
    return re.sub(r"\s*\n\s*", "\n", text).strip() or None
