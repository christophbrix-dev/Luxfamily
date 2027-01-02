"""Event importers for Phase 3/4.

Each importer pulls events from a remote source and writes them to MongoDB
with `published=False` so an admin can review before they go live.

Sources are configured in the `sources` collection so admins can add new
feeds without redeploying. Two source kinds are supported today:

  - "ical":            an iCalendar (.ics) URL — works for venues like
                       Mudam, Philharmonie, Rockhal, museums etc.
  - "data_public_lu":  a CKAN dataset resource URL on data.public.lu
                       (JSON resource). The default canton/category
                       on the source record is applied to every row.

The framework is intentionally tolerant: missing fields fall back to
sensible defaults; rows are deduplicated via (source_id, external_id).
"""

import asyncio
import html as html_lib
import json
import logging
import os
import re
import time
import unicodedata
import uuid
from collections import Counter
from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple
from zoneinfo import ZoneInfo

import httpx
from bs4 import BeautifulSoup
from dateutil import parser as dateutil_parser
from icalendar import Calendar

import content_filter
import eltereforum
import prabbeli
from agenda_pages import AgendaLink, agenda_links, french_page, read_agenda_page, split_place, worth_reading
from categorise import categorise
from age_hints import read_age
from event_places import Venue, declared_venue
from event_times import declared_times, one_time, time_in_title, uses_mec, visible_time
from known_facts import is_whole_life
from price_hints import read_tariff
from town_names import COMMUNES, canonical_town, canton_of, is_commune, is_house
from written_in import languages_in
from crawler_utils import RobotsBlocked, describe_exception, polite_get
from page_kind import stated_kind
from page_facts import Stated, city_text, facts_to_store, stated_facts
from page_times import first_time, time_on_page

logger = logging.getLogger("lux-backend.importers")

# How many sources we crawl at once, and how long a single source may take
# before we give up on it and move on to the next.
MAX_CONCURRENT_SOURCES = 4
SOURCE_TIMEOUT_SECONDS = 180

# When a page-by-page importer should stop asking for more and return what it
# has. The watchdog above cancels a source outright: everything already written
# survives, but the source record is stamped "error, imported 0", which is
# false, and the run is never marked done, so it starts from the front again
# next time.
#
# Rockhal made that concrete. Its budget is 200 pages, the site asks for a 2s
# Crawl-delay, so a full pass needs about 400s against a 180s watchdog — it
# could not finish, by arithmetic, on every single run. Stopping voluntarily
# with 20s to spare turns that into a short pass that reports honestly. The
# candidates are sorted newest-first, so what gets dropped is the oldest end of
# the list, and the next run picks up whatever changed since.
SOURCE_FETCH_BUDGET_SECONDS = SOURCE_TIMEOUT_SECONDS - 20

# How long the two thread-based crawlers wait for MongoDB before giving up.
SYNC_DB_TIMEOUT_MS = 5000


# Named here so a test can hand these two functions a clock without patching
# `time.monotonic` itself. That patch reaches the asyncio event loop, which
# reads the same clock to decide when its own callbacks are due — a test that
# freezes it hangs the loop rather than the crawler.
_monotonic = time.monotonic


def _fetch_deadline() -> float:
    """Monotonic time at which an importer should stop asking for more pages.

    For the two custom crawlers this is not a nicety but the only thing that
    actually stops them. They are sync code in a worker thread, and cancelling
    an `asyncio.to_thread` future does not stop the thread — the watchdog marks
    the source failed while the crawl carries on in the background, writing to
    the database through its own pymongo client.
    """
    return _monotonic() + SOURCE_FETCH_BUDGET_SECONDS


def _out_of_time(deadline: float, name: str, done: int) -> bool:
    if _monotonic() <= deadline:
        return False
    logger.info(
        "%s: stopped after %d page(s), %ds budget spent",
        name, done, SOURCE_FETCH_BUDGET_SECONDS,
    )
    return True


def _index_for_source(source: Dict[str, Any], index_urls: list) -> tuple:
    """The one index page this source stands for.

    Every kids-in-lux source used to walk *all three* index pages, because the
    importer read the module's list and ignored the `url` on the source record
    entirely. Three sources, one identical crawl each, on a site that asks for
    five seconds between requests — 252 fetches a run where 84 would do. The
    three then fought over the same events, each stamping its own `source_id`
    on whatever it upserted last; the 81 : 1 : 0 split measured across them was
    that fight, not three differently sized listings.

    Matching is by exact URL first, then by prefix: one source points at
    `/spielplätze/highlight-spielplätze/`, a page below the index rather than
    the index itself, and the sensible reading of that is the playground index.
    A source matching nothing raises, with both lists in the message — quietly
    crawling everything is how this started.
    """
    url = (source.get("url") or "").rstrip("/")
    for entry in index_urls:
        if entry[0].rstrip("/") == url:
            return entry
    for entry in index_urls:
        if url.startswith(entry[0].rstrip("/") + "/"):
            return entry
    raise RuntimeError(
        f"source url {source.get('url')!r} matches no known index page: "
        + ", ".join(e[0] for e in index_urls)
    )


def _rotate_to_cursor(sdb, source: Dict[str, Any], items: list) -> tuple[list, int]:
    """Start where the last run stopped, so the back of the list is reachable.

    The fetch budget cuts a long list short, and the list arrives in the same
    order every time. So the first N pages were crawled three times a day
    forever and pages N+1 onwards were never crawled at all — the run reported
    "42 listed, 15 visited, 15 refreshed, 0 unreadable", which reads as perfect
    health and was a crawler walking in a circle.

    Rotating by a stored offset turns the same budget into full coverage: 42
    pages, 15 a run, three runs a day is everything inside a day. The offset is
    kept on the source record, so a restart resumes rather than starting over.
    """
    if not items:
        return items, 0
    cursor = int(source.get("crawl_cursor") or 0) % len(items)
    return items[cursor:] + items[:cursor], cursor


def _save_cursor(sdb, source: Dict[str, Any], started_at: int,
                 visited: int, listed: int) -> None:
    """Move the cursor on by what this run actually managed."""
    if not listed:
        return
    try:
        sdb.sources.update_one(
            {"id": source["id"]},
            {"$set": {"crawl_cursor": (started_at + visited) % listed}},
        )
    except Exception as exc:      # a lost cursor is not worth failing a run
        logger.info("could not store crawl cursor for %s: %s",
                    source.get("name", "?"), exc)


def _log_breakdown(source: Dict[str, Any], listed: int, visited: int,
                   inserted: int, updated: int, failed: int, blocked: int) -> None:
    """What a custom crawler actually did, in one line.

    `run_source` keeps three numbers, and `updated` and `failed` have to share
    the middle one. They mean opposite things — a refresh of a venue we already
    have, versus a page that could not be read — and a source reporting 37 seen
    and 6 stored is healthy in one reading and broken in the other.
    """
    logger.info(
        "%s: %d listed, %d visited → %d new, %d refreshed, %d unreadable, %d refused",
        source.get("name", "?"), listed, visited, inserted, updated, failed, blocked,
    )


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _default_localized(value: str) -> Dict[str, str]:
    return {"en": value, "de": value, "fr": value}


# How far from today a date may sit and still be a date somebody meant. A
# village fête is announced a year ahead, a theatre season maybe two; nothing
# real is announced in the year 2926. One event arrived with exactly that —
# "Kreative Schreifatelier", start_date 2926-09-26, a single mistyped digit at
# the source — and every check downstream waved it through, because it is a
# perfectly well-formed date. It then sat at the far end of every list sorted
# by date, forever.
#
# Deliberately generous: this is a typo filter, not an editorial policy. Which
# events are too far out to show is a decision for the importer that knows the
# feed (the ICS one keeps a 365-day horizon); this only refuses dates that
# nobody could have meant.
YEARS_BACK = 1
YEARS_AHEAD = 5


class _LuxParserInfo(dateutil_parser.parserinfo):
    """Month names in the four languages Luxembourg writes dates in.

    dateutil ships English only, and its `fuzzy` mode does not complain about
    words it cannot place — it simply drops them. "24. Juni 2026" therefore
    parsed as day 24, year 2026, and *this month*, silently, for as long as
    this importer has existed. The docstring above has been claiming German
    support the whole time.

    Adding the names is the difference between reading a date and guessing one.
    """

    MONTHS = [
        ("Jan", "January", "Januar", "janvier", "Januar"),
        ("Feb", "February", "Februar", "février", "fevrier", "Februar"),
        ("Mar", "March", "März", "Maerz", "Marz", "mars", "Mäerz", "Maerz"),
        ("Apr", "April", "avril", "Abrëll", "Abrell"),
        ("May", "Mai", "mai", "Mee"),
        ("Jun", "June", "Juni", "juin"),
        ("Jul", "July", "Juli", "juillet"),
        ("Aug", "August", "août", "aout"),
        ("Sep", "Sept", "September", "septembre"),
        ("Oct", "October", "Oktober", "octobre", "Okt"),
        ("Nov", "November", "novembre"),
        ("Dec", "December", "Dezember", "décembre", "decembre", "Dez"),
    ]


# One instance, because building it parses the whole table.
_LUX_PARSER = _LuxParserInfo(dayfirst=True)

# Two dates far apart and sharing no field. dateutil fills whatever the text
# does not say from a default, so parsing twice and comparing tells the two
# apart exactly.
_PROBE_A = datetime(1970, 1, 1)
_PROBE_B = datetime(1971, 2, 2)


def _parse_if_it_really_says_a_date(text: str) -> Optional[date]:
    """The date `text` states, or None when it states only a time.

    `dateutil.parse("13:15")` returns *today* at 13:15 — it fills the missing
    half from a default without saying so. Every check downstream then sees a
    well-formed date beginning with "20" and waves it through.

    That is how the Philharmonie's events came to sit on the day they were
    crawled. Their pages carry `<time>` tags in this order:

        ['13:15', '24/10/2026', '10/24/2026 12:00:00 AM', ...]

    The first one is the start time. We took it, dateutil quietly added
    today's date, and a concert in October was filed under an August morning —
    three times over, in the app, on the wrong day. The right date was sitting
    in the very next tag.

    Parsing twice with defaults that share no field settles it: what the text
    actually contains comes out the same both times, and what came from the
    default differs.
    """
    try:
        first = dateutil_parser.parse(
            text, dayfirst=True, fuzzy=True, default=_PROBE_A, parserinfo=_LUX_PARSER)
        second = dateutil_parser.parse(
            text, dayfirst=True, fuzzy=True, default=_PROBE_B, parserinfo=_LUX_PARSER)
    except (ValueError, TypeError, dateutil_parser.ParserError, OverflowError):
        return None
    return first.date() if first.date() == second.date() else None


# A date at the very end of a title, after a separator, optionally followed by
# a time. Venues name their event pages this way:
#
#     "Le coin des mini monstres | 24.10.2026 13:15"
#     "Lunchtime at Mudam – 4 Sept 2026"
#
# The separator and the end of the string both matter. Parc Merveilleux writes
# "…Sommersaison (21/03/2026 – 15/10/2026)", where a date that looks the same
# opens a season range rather than naming a day; taking it would move the event
# to the first day of summer. Requiring the date to be the last thing in the
# title excludes that without having to understand it.
_TITLE_TRAILING_DATE = re.compile(
    r"[|\u2013\u2014-]\s*"
    r"(\d{1,2}[./-]\d{1,2}[./-]\d{4}|\d{1,2}\.?\s+[A-Za-z\u00C0-\u00FF]{3,12}\.?\s+\d{4})"
    r"(?:\s+\d{1,2}[:.]\d{2})?\s*$"
)


def date_from_title(title: Optional[str]) -> Optional[str]:
    """The date a title names at its end, or None.

    More trustworthy than the first `<time>` tag on a page: a venue that puts
    the date in the page title means that date, whereas the first time tag was
    "13:15" and cost us a whole October programme filed under an August
    morning.
    """
    if not title:
        return None
    match = _TITLE_TRAILING_DATE.search(title.strip())
    return _to_iso_date(match.group(1)) if match else None


def _plausible_year(iso: str) -> bool:
    this_year = datetime.now(timezone.utc).year
    return this_year - YEARS_BACK <= int(iso[:4]) <= this_year + YEARS_AHEAD


def _to_iso_date(value: Any) -> Optional[str]:
    """Coerce various date formats to a YYYY-MM-DD string. Understands ISO,
    German (24. Juni 2026 / 24.06.2026), French (24 juin 2026 / 24/06/2026),
    plain timestamps and `datetime` objects.

    Returns None for a date whose year is implausible — see YEARS_AHEAD. The
    caller counts that as a skip, so a source full of unreadable dates still
    reports as "seen something" rather than looking like a dead website.
    """
    if value is None:
        return None
    if isinstance(value, datetime):
        iso = value.date().isoformat()
    elif isinstance(value, date):
        iso = value.isoformat()
    elif not isinstance(value, str):
        return None
    else:
        s = value.strip()
        if not s:
            return None
        try:
            # Fast path: already ISO.
            iso = datetime.fromisoformat(s.replace("Z", "+00:00")).date().isoformat()
        except ValueError:
            # dateutil handles FR/DE month names and slash/dot separators.
            # dayfirst=True so 06/07/2026 is 6 July (LU/FR/DE convention).
            parsed = _parse_if_it_really_says_a_date(s)
            if parsed is None:
                return None
            iso = parsed.isoformat()

    if not _plausible_year(iso):
        logger.info("Ignoring implausible date %s (from %r)", iso, value)
        return None
    return iso


def _extract_time_range(value: str) -> str:
    """Best-effort time-range extractor: pulls '14h30' or '14:30' patterns."""
    if not value:
        return ""
    hits = re.findall(r"\b(\d{1,2})[:h](\d{2})\b", value)
    if not hits:
        return ""
    times = [f"{int(h):02d}:{m}" for h, m in hits[:2]]
    return " - ".join(times) if len(times) == 2 else times[0]


# WordPress page builders leave their layout markup in the fields a feed
# exposes, so a description arrives as 700 characters of
# `[et_pb_section fb_built="1" _builder_version="4.24.2" …]` wrapped around two
# sentences of actual text. 51 of 354 events in the live database read that way
# — every one of them from a commune running Divi.
#
# Only the known builder prefixes are removed, not every bracketed word:
# "[Sold out]" and "[FR]" are things a human wrote and has to survive.
_PAGE_BUILDER = re.compile(
    r"\[/?(?:et_pb_|vc_|fusion_|av_|dt_|mk_)[a-z0-9_]*(?:\s[^\]]*)?\]"
    r"|\[/?(?:caption|gallery|embed|audio|video|playlist|vc_row|vc_column)"
    r"(?:\s[^\]]*)?\]",
    re.I,
)


# Text arrives padded. One commune's JSON-LD gives a description as
# "      \xa0    Orchestre des Jeunes de l'Est    Bech-Berbuerger Musek" —
# leading spaces, a non-breaking space, and runs of them between the words.
# Across the live database that is 294 fields with space runs, 219 with edge
# whitespace and 78 carrying \xa0. All of it is what a reader sees.
#
# Only whitespace is touched. Line structure is collapsed too, because these
# fields are rendered as a single paragraph and a stray newline shows up as a
# gap rather than as the layout the source intended.
_WHITESPACE = re.compile(r"[\s\u00a0\u200b\ufeff]+")


# A page's <title> is not an event's name.
#
# Four sources that had never been tried turned out to carry events, and two of
# them carried the commune's own name on every one: "Journée de la
# commémoration nationale - Commune de Leudelange". 20 of Käerjeng's 24 titles
# and 7 of Leudelange's 7 looked like that. On a card in the app it reads as
# though the app could not tell what it was showing.
#
# Only an identity is removed, and only from the end. "Plogging – Pick up and
# run" keeps its tail, and so does "Trikot Party – Handball Käerjeng", where
# the tail is the club that is holding it. The rule is deliberately narrow:
# over-trimming costs the reader the event's actual name, which is worse than
# leaving a suffix on.
_SITE_TAIL = re.compile(
    r"\s*[-–—|]\s*(?:"
    r"(?:administration\s+)?commune\s+de\s+[\w'’\- ]+"
    r"|ville\s+d[eu]\s*[\w'’\- ]*"
    r"|gemeng\s+[\w'’\- ]+"
    r"|stad\s+[\w'’\- ]+"
    r")\s*$",
    re.IGNORECASE,
)

# Titles that are a section of a website rather than something happening.
# "Archives des Actualités - Käerjeng" is a news archive; it has a date on the
# page and would otherwise be stored as an event on that date.
_NOT_AN_EVENT = re.compile(
    r"^(?:archives?(?:\s+des?)?\s+)?(?:actualit[ée]s?|news|agenda|archives?|"
    r"veranstaltungen|manifestations|events?)\s*$",
    re.IGNORECASE,
)


def site_identity(source: Dict[str, Any]) -> Optional[str]:
    """The name a source's own website signs its pages with.

    "Käerjeng (Bascharage) — Sitemap" signs with "Käerjeng", not with
    "Bascharage": the commune's name, not the town the events happen in. Taking
    it from the source record rather than from the event's town is the
    difference between removing that tail and leaving it on.
    """
    name = str(source.get("name") or "")
    head = re.split(r"\s[—–-]\s|\s\(", name, maxsplit=1)[0].strip()
    return head or None


def strip_site_tail(title: str, site: Optional[str] = None) -> str:
    """Remove a trailing site identity, leaving the event's own name.

    `site` is the source's own town or commune, and it is only removed when the
    tail is *exactly* that word. "Archives des Actualités - Käerjeng" loses it;
    "Trikot Party – Handball Käerjeng" does not, because there the tail is the
    club holding the evening and the reader wants to know.
    """
    cleaned = _SITE_TAIL.sub("", title or "").strip()
    if site:
        bare = re.compile(
            r"\s*[-–—|]\s*" + re.escape(site.strip()) + r"\s*$", re.IGNORECASE
        )
        cleaned = bare.sub("", cleaned).strip()
    # Never hand back nothing: a title that *is* only the commune's name is
    # left as it was, for the caller above to judge.
    return cleaned or (title or "").strip()


def is_not_an_event(title: str, site: Optional[str] = None) -> bool:
    """True for a page that is a section of a website, not something happening."""
    return bool(_NOT_AN_EVENT.match(strip_site_tail(title or "", site)))


_HOLIDAY = (
    r"(?:neijoerschdag|neijoersdag|neujahr(?:stag)?|nouvel an|jour de l'an|chr[ëe]schtdag|weihnachten|weihnachtstag|no[ëe]l"
    r"|stiefesdag|stephanstag|saint-[ée]tienne|ouschterm[ée]indeg|ouschtersonndeg|ouschteren|ostern|ostermontag|p[âa]ques"
    r"|lundi de p[âa]ques|päischten|päischtm[ée]indeg|pfingsten|pfingstmontag|pentec[ôo]te|lundi de pentec[ôo]te"
    r"|(?:christi )?himmelfaart|christi himmelfahrt|ascension|l[ée]iffrawëschdag|maria himmelfahrt|assomption"
    r"|all[ée]rhellgen|allerheiligen|toussaint|nationalfeierdag|nationalfeiertag|f[êe]te nationale"
    r"|(?:[ée]ischte|1\.?) m[ée]e|(?:1er|premier) mai|1\. mai|dag vun der aarbecht|tag der arbeit|f[êe]te du travail|europadag|europatag|journ[ée]e de l'europe)")
_BARE_HOLIDAY = re.compile(rf"\s*{_HOLIDAY}(?:\s*[/|–-]\s*{_HOLIDAY})*\s*", re.I)


def is_bare_holiday(title: str, *said: str) -> bool:
    """A bank holiday somebody noted in the calendar, with nothing going on.

    Only the name of the day, and nothing said beyond it: `said` is whatever else
    is known, the text in each language, the time, the venue. "Nationalfeierdag"
    at ten in the cultural centre is an event; so is "Neijoerschconcert".
    """
    def plain(text: str) -> str:
        return re.sub(r"\W+", " ", unicodedata.normalize("NFC", text or "")).strip().casefold()

    name = unicodedata.normalize("NFC", title or "").replace("’", "'")
    return bool(_BARE_HOLIDAY.fullmatch(name)) and all(plain(text) in ("", plain(title)) for text in said)


def _normalise_text(text: str) -> str:
    """Collapse padding to single spaces and trim the ends."""
    if not text:
        return text
    return _WHITESPACE.sub(" ", text).strip()


def _strip_page_builder(text: str) -> str:
    """Remove page-builder shortcodes, keeping the text they wrapped."""
    if not text or "[" not in text:
        return text
    return re.sub(r"\s{2,}", " ", _PAGE_BUILDER.sub(" ", text)).strip()


# A real tag: an angle bracket, then a letter or a slash. Deliberately not
# "any <", because people write "<" in prose — "Kanner < 6 Joer" is a price
# band, not markup, and stripping it would quietly change what a source said.
_LOOKS_LIKE_MARKUP = re.compile(r"<[a-zA-Z/][^>]*>")


def _strip_markup(text: str) -> str:
    """Turn a fragment of HTML into the sentence it was wrapping.

    The scraped importers never needed this: they read a page through
    BeautifulSoup, which hands back text. The JSON-LD ones take `description`
    straight out of the page's own structured data, and some sites put raw
    HTML inside that JSON string — so a card showed

        <div class="wpb-content-wrapper"><div class="vc_row wpb_row …

    under the title of a concert in Vianden. 24 of the 802 events in the list
    read that way, all from two sources that build their pages with WPBakery.

    Done with BeautifulSoup rather than a regex over the tags, because the
    entities have to come out too: a regex leaves "&amp;" and "&nbsp;" behind,
    and those are what made the first attempt at this elsewhere look fixed
    while reading worse.

    The separator is a space: without it "</p><p>" welds the last word of one
    paragraph to the first of the next.
    """
    if not text or not _LOOKS_LIKE_MARKUP.search(text):
        return text
    return BeautifulSoup(text, "lxml").get_text(" ", strip=True)


# Where a sitemap lives when it is not at /sitemap.xml. Yoast SEO — which most
# Luxembourg commune sites run — publishes /sitemap_index.xml, and WordPress
# 5.5 and later serves /wp-sitemap.xml.
SITEMAP_FALLBACKS = ("/sitemap_index.xml", "/wp-sitemap.xml", "/sitemap.xml")


def _sitemaps_from_robots(robots_txt: str) -> List[str]:
    """The Sitemap: lines of a robots.txt, in the order they appear."""
    found = []
    for line in robots_txt.splitlines():
        if line.lower().lstrip().startswith("sitemap:"):
            value = line.split(":", 1)[1].strip()
            if value:
                found.append(value)
    return found


async def _find_sitemap(
    source_url: str, origin: str, deadline: Optional[float] = None,
) -> Tuple[str, str]:
    """(url, xml) of the first sitemap that answers. Raises when none does.

    `deadline` is the caller's fetch budget, and it belongs here as much as in
    the page loop: finding the file can cost five requests — the configured
    URL, robots.txt, and three guessed paths — each under whatever crawl delay
    the site asks for. Ville de Luxembourg spent ten minutes in this function
    and in the index expansion below it, while the budget that was supposed to
    cap the source at 160 seconds had not been created yet.

    A configured URL is tried first and usually wins. It is not trusted to be
    right, though, and that is the point of this function: every one of these
    sources was seeded with `<domain>/sitemap.xml` appended, so the configured
    URL always ended in .xml, which satisfied the old "is it already a sitemap"
    check — and skipped the robots.txt lookup underneath it. The discovery code
    existed and was unreachable for exactly the sources that needed it. 22 of
    45 inactive sources failed with 404, and robots.txt named the real address
    on several of them.

    robots.txt comes next because a site declaring its own sitemap there is
    telling us the answer, and we already fetch that file for politeness. The
    guessed paths come last.
    """
    tried: List[str] = []
    errors: List[str] = []

    async def attempt(url: str):
        """The sitemap at `url`, or None. Never asks the same host twice."""
        if not url or url in tried:
            return None
        if deadline is not None and _monotonic() > deadline:
            errors.append(f"{url} (out of time)")
            return None
        tried.append(url)
        try:
            return await _fetch_text(url)
        except Exception as exc:
            errors.append(f"{url} ({type(exc).__name__})")
            return None

    # The configured URL first, and nothing else when it works. Building the
    # whole candidate list up front would fetch robots.txt from every site on
    # every run, including the ones already pointing at the right file — an
    # extra request per source, and under a crawl delay an extra wait too.
    if source_url.endswith(".xml"):
        xml = await attempt(source_url)
        if xml is not None:
            return source_url, xml

    try:
        declared = _sitemaps_from_robots(await _fetch_text(origin + "/robots.txt"))
    except Exception:
        # No robots.txt, or the host is unreachable. polite_get already refuses
        # the host in the second case, so the guesses below fail too and the
        # error the caller sees will say so.
        declared = []

    for url in [*declared, *(origin + path for path in SITEMAP_FALLBACKS)]:
        xml = await attempt(url)
        if xml is not None:
            return url, xml

    # "ran out of time" and "this site has no sitemap" are different findings,
    # and the message is the only place anybody sees which. Sixteen of the
    # inactive sources genuinely have no sitemap; a source cut short by the
    # budget would look exactly like them under one wording.
    ran_out = any("out of time" in e for e in errors)
    raise RuntimeError(
        ("No sitemap found before the fetch budget ran out. Tried: "
         if ran_out else "No sitemap found. Tried: ")
        + "; ".join(errors)
    )


def _build_event_doc(
    *,
    source: Dict[str, Any],
    external_id: str,
    title: str,
    description: str,
    start_date: str,
    end_date: Optional[str],
    time_str: str,
    town: str,
    lat: float,
    lng: float,
    image: str = "",
    venue: Venue = Venue(),
    kind: str = "",
    tariff: str = "",
) -> Optional[Dict[str, Any]]:
    """Build the stored event, or None when it does not belong in a family app.

    The check sits here because this is the one place all five feed importers
    pass through, so nothing explicit can reach the database by way of an
    importer that forgot to ask. Refusal happens before the document exists:
    Christoph asked that this content never be "eingespielt", and the cheapest
    way to keep that promise is to never write it down.

    What is refused is only NSFW material — see content_filter for why an
    over-18 marker is deliberately not enough. Bars, wine tastings and the
    Schueberfouer stay.
    """
    # Clean before filtering and before storing: markup must not hide a word
    # the filter looks for, and it must never reach a reader either. Some of
    # these descriptions are markup end to end, and an empty description is
    # more honest than a wall of shortcodes — the title carries the meaning.
    title = _normalise_text(title)

    # A page's <title> is not an event's name: several municipal sites sign
    # every page with the commune, and some of those pages are the news archive
    # rather than anything happening. Both are decided here, once, rather than
    # in each importer — the sitemap crawler is only where it was noticed.
    site = site_identity(source)
    if is_not_an_event(title, site):
        # Warning rather than info, and deliberately: the caller counts every
        # None as `blocked`, whose summary line says "refused as not
        # family-safe". That summary cannot tell the two apart, so the reason
        # has to be legible here or it is not legible anywhere.
        logger.warning("Source %s: not an event, refused: %s",
                       source.get("name"), title[:60])
        return None
    title = strip_site_tail(title, site)
    if is_bare_holiday(title, _strip_markup(description or ""), time_str, venue.name, venue.address):
        logger.warning("Source %s: a bank holiday without an event, refused: %s", source.get("name"), title[:60])
        return None

    # Markup first: a shortcode can sit inside a tag, and the page builders
    # that emit one usually emit the other.
    description = _normalise_text(_strip_page_builder(_strip_markup(description))) or title

    verdict = content_filter.assess(title, description)
    if verdict:
        reason, matched = verdict
        # The matched term and the id, not the text: enough to audit the rule
        # and find the page again, without copying the content into the log.
        logger.warning(
            "Refused %s event from %s (%r matched %s)",
            reason, source.get("name", "?"), matched, external_id[:120],
        )
        return None

    age = read_age(title, description)
    price = read_tariff(tariff, title, description)

    if is_house(town) and is_commune(source.get("town_default")):
        # The city writes the house where others write the town.
        venue = venue if venue.name else Venue(town, venue.address)
        town = source["town_default"]
    named = town or source.get("town_default")
    town = canonical_town(named or "Luxembourg", source.get("canton_default"))
    now = _now_iso()
    return {
        "id": str(uuid.uuid4()),
        "title": _default_localized(title),
        "short": _default_localized(description[:120]),
        "description": _default_localized(description),
        "type": "Event",
        # The town's own first: a nature park's courses are held in five cantons.
        "canton": (canton_of(town, source.get("canton_default")) if named else "") or source.get("canton_default") or "Luxembourg",
        # The hall and its street, as the source writes them. The town stays
        # the commune: that is what the filters and the lists sort by.
        "venue": venue.name,
        "venue_address": venue.address,
        # The canton is passed because some short forms name two communes:
        # "Esch" is Esch-sur-Alzette or Esch-sur-Sûre, and only the canton
        # says which. Without it the name is left as written rather than
        # guessed at.
        "town": town,
        # The source default is a starting point, not an answer: 52 commune
        # feeds all say "Culture, Festivals", which made "Festivals" match
        # nearly every event and the filter useless. An event's own text
        # overrides it where it says something.
        "category": categorise(
            title, description, kind=kind,
            default=source.get("category_default") or ["Culture"],
        ),
        # The organiser's own word for it, kept so the categories can be
        # worked out again without asking every site a second time.
        "kind": kind,
        # Age and price were constants: every event claimed 0–99 and 0.00 €.
        # Neither is an absence — in a family app "0–99" reads as "newborns
        # welcome", and a zero in a price field reads as "free". A Trivium
        # concert carried both. Only 14 of 528 events state an age and 44 a
        # price, so most of these stay unknown, which is the whole point:
        # the app can say so instead of implying something it was never told.
# A stated age is often one-sided — "bis 12 Joer" gives a maximum and
        # no minimum. `read_age` reports that faithfully as None, and storing
        # the None was enough to make the list endpoint answer 500 for every
        # event at once. The open end is 0 or 99, not a hole.
        "age_min": (age.minimum if age.minimum is not None else 0)
        if age.source == "event" else source.get("age_min_default", 0),
        "age_max": (age.maximum if age.maximum is not None else 99)
        if age.source == "event" else source.get("age_max_default", 99),
        # 0-99 is what the source form contains when nobody filled it in, so
        # it is not a statement. The check used to be "is either default set",
        # and age_max_default is 99 on every source — always true.
        "age_source": age.source if age.source == "event" else (
            "unknown" if is_whole_life(
                source.get("age_min_default"), source.get("age_max_default")
            ) else "source"
        ),
        "start_date": start_date,
        "end_date": end_date,
        "time": one_time(time_str) or time_in_title(title, start_date),
        "price_adult": price.adult,
        "price_child": price.adult if price.is_free else None,
        "price_free": price.is_free,
        "price_source": price.source,
        "price_label": _default_localized(
            "Free entry" if price.is_free
            else f"{price.adult:.2f} €" if price.adult is not None
            else "Price not stated"
        ),
        "accessibility": _default_localized(""),
        "weather_fit": _default_localized(""),
        "image": image,
        "lat": lat,
        "lng": lng,
        # Where this coordinate came from. Every importer falls back to the
        # source's lat_default, which is a commune centroid or a venue's front
        # door — never the event's own address. Saying so lets geocode_events
        # find these again; inferring it from a missing field is how they were
        # missed, since lat is always set to something.
        "geocode_precision": "source_default",
        "geocode_source": "source",
        "bookable": False,
        "published": True,   # crawler results auto-publish per user request
        "rating": None,
        "featured": False,
        "featured_until": None,
        "view_count": 0,
        "source_id": source["id"],
        "source_name": source.get("name", ""),
        "external_id": external_id,
        "created_at": now,
        "updated_at": now,
    }


async def _fetch(url: str, timeout: float = 30.0) -> bytes:
    """Polite fetch: obeys robots.txt and per-host rate limit."""
    resp = await polite_get(url, timeout=timeout)
    return resp.content


async def _fetch_text(url: str, timeout: float = 30.0) -> str:
    resp = await polite_get(url, timeout=timeout)
    return resp.text


async def _read_event_page(url: str, start_date: str) -> Tuple[str, str]:
    """(time, kind) as the event's own page shows them, "" for what it does not.

    Only for calendars whose declared time is known to be unreliable. Falling
    back to that declared time would print a guess; "no time given" sends the
    parent to the original page instead.
    """
    if not url.startswith(("http://", "https://")):
        return "", ""
    try:
        html = await _fetch_text(url)
        return visible_time(html) or time_on_page(html, start_date), stated_kind(html)
    except Exception as exc:
        logger.info("No visible time for %s: %s", url, describe_exception(exc))
        return "", ""


# ---------------------------------------------------------------------------
# iCal importer
# ---------------------------------------------------------------------------
async def _known_external_ids(source: Dict[str, Any], db) -> set:
    """Every external_id we already hold for this source, fetched in one query.

    Each importer used to run a find_one per candidate row, so a 500-entry feed
    meant 500 sequential round-trips just to answer "do we have this already?".
    Loading the set once replaces all of them. Callers add to it as they insert,
    so duplicate ids inside a single feed still collapse.
    """
    rows = await db.events.find(
        {"source_id": source["id"]}, {"_id": 0, "external_id": 1}
    ).to_list(length=None)
    return {r["external_id"] for r in rows if r.get("external_id")}


async def _import_ical(source: Dict[str, Any], db) -> Tuple[int, int]:
    """Returns (inserted, skipped)."""
    raw = await _fetch(source["url"])
    cal = Calendar.from_ical(raw)

    known_ids = await _known_external_ids(source, db)
    inserted = 0
    skipped = 0
    blocked = 0   # refused by content_filter, never stored
    today = datetime.now(timezone.utc).date()
    horizon = today + timedelta(days=365)

    for component in cal.walk("VEVENT"):
        uid = str(component.get("UID", "")).strip()
        if not uid:
            continue

        start = component.get("DTSTART")
        if not start:
            continue
        start_val = start.dt

        # Filter out past events older than 1 day to avoid clutter.
        start_iso = _to_iso_date(start_val)
        if not start_iso:
            continue
        if datetime.fromisoformat(start_iso).date() < today - timedelta(days=1):
            skipped += 1
            continue
        if datetime.fromisoformat(start_iso).date() > horizon:
            skipped += 1
            continue

        # Dedup on (source_id, external_id), against the set loaded up front.
        if uid in known_ids:
            skipped += 1
            continue

        end = component.get("DTEND")
        end_iso = _to_iso_date(end.dt) if end else None

        time_str = ""
        if isinstance(start_val, datetime):
            time_str = start_val.strftime("%H:%M")
            if end and isinstance(end.dt, datetime):
                time_str += " - " + end.dt.strftime("%H:%M")

        title = str(component.get("SUMMARY", "Untitled event")).strip()
        description = str(component.get("DESCRIPTION", "")).strip() or title
        location = str(component.get("LOCATION", "")).strip()

        # Best-effort coordinates; venue locations are mostly Luxembourg.
        lat = float(source.get("lat_default", 49.6116))
        lng = float(source.get("lng_default", 6.1319))

        doc = _build_event_doc(
            source=source,
            external_id=uid,
            title=title,
            description=description,
            start_date=start_iso,
            end_date=end_iso,
            time_str=time_str,
            town=canonical_town(location or source.get("town_default") or "Luxembourg"),
            lat=lat,
            lng=lng,
            image=source.get("image_default", ""),
        )
        if doc is None:
            blocked += 1
            continue
        await db.events.insert_one(doc)
        known_ids.add(doc["external_id"])
        inserted += 1

    return inserted, skipped, blocked


# ---------------------------------------------------------------------------
# data.public.lu importer (CKAN JSON resource)
# ---------------------------------------------------------------------------
async def _import_data_public_lu(source: Dict[str, Any], db) -> Tuple[int, int]:
    """Imports a JSON resource from a CKAN portal (data.public.lu / similar)."""
    raw = await _fetch(source["url"])

    try:
        payload = json.loads(raw)
    except json.JSONDecodeError:
        raise RuntimeError("Source did not return valid JSON")

    rows: List[Dict[str, Any]]
    if isinstance(payload, list):
        rows = payload
    elif isinstance(payload, dict):
        # Try common CKAN response shapes.
        rows = payload.get("result", {}).get("records") or payload.get("records") or []
    else:
        rows = []

    known_ids = await _known_external_ids(source, db)
    inserted = 0
    skipped = 0
    blocked = 0   # refused by content_filter, never stored
    today = datetime.now(timezone.utc).date()

    for row in rows:
        if not isinstance(row, dict):
            continue
        external_id = str(row.get("id") or row.get("uid") or row.get("_id") or "")
        if not external_id:
            continue

        title = row.get("title") or row.get("name") or row.get("nom") or "Event"
        description = row.get("description") or row.get("description_long") or title
        start_iso = _to_iso_date(
            row.get("start") or row.get("start_date") or row.get("date") or row.get("date_debut")
        )
        if not start_iso:
            continue
        if datetime.fromisoformat(start_iso).date() < today - timedelta(days=1):
            skipped += 1
            continue

        if external_id in known_ids:
            skipped += 1
            continue

        end_iso = _to_iso_date(row.get("end") or row.get("end_date") or row.get("date_fin"))
        time_str = row.get("time") or row.get("heure") or ""

        # Coordinates: prefer per-row, otherwise fall back to source defaults.
        try:
            lat = float(row.get("lat") or row.get("latitude") or source.get("lat_default") or 49.6116)
            lng = float(row.get("lng") or row.get("lon") or row.get("longitude") or source.get("lng_default") or 6.1319)
        except (TypeError, ValueError):
            lat, lng = 49.6116, 6.1319

        town = row.get("town") or row.get("ville") or row.get("commune") or source.get("town_default") or "Luxembourg"
        image = row.get("image") or row.get("photo") or source.get("image_default", "")

        doc = _build_event_doc(
            source=source,
            external_id=external_id,
            title=str(title),
            description=str(description),
            start_date=start_iso,
            end_date=end_iso,
            time_str=str(time_str),
            town=canonical_town(str(town)),
            lat=lat,
            lng=lng,
            image=str(image) if image else "",
        )
        if doc is None:
            blocked += 1
            continue
        await db.events.insert_one(doc)
        known_ids.add(doc["external_id"])
        inserted += 1

    return inserted, skipped, blocked


# ---------------------------------------------------------------------------
# Public entry point
# ---------------------------------------------------------------------------
IMPORTERS = {
    "ical": _import_ical,
    "data_public_lu": _import_data_public_lu,
    "html_scraper": None,  # filled in below after the function is declared
    "json_ld": None,       # filled in below after the function is declared
    "kids_in_lux": None,   # filled in below after the function is declared
}


def _pick(el, selector: Optional[str], attr: Optional[str] = None) -> str:
    if not selector or not el:
        return ""
    # "self": the whole entry is the link.
    found = el if selector == "self" else el.select_one(selector)
    if not found:
        return ""
    if attr:
        return (found.get(attr) or "").strip()
    return found.get_text(" ", strip=True)


def _abs_url(base: str, href: str) -> str:
    if not href:
        return ""
    if href.startswith("http"):
        return href
    if href.startswith("//"):
        return "https:" + href
    if href.startswith("/"):
        from urllib.parse import urlparse

        parsed = urlparse(base)
        return f"{parsed.scheme}://{parsed.netloc}{href}"
    return href


def _clean_location(text: str) -> str:
    """The venue out of a labelled field.

    Sites label these in the markup rather than around it: vdl.lu writes
    "Lieu | Théâtre des Capucins" inside one element. Stored whole, the label
    travels with the value into the town field and into the geocoder, which
    then has to make sense of the word "Lieu".

    Only a labelled separator is trimmed. A venue that legitimately contains a
    dash or a comma keeps it.
    """
    value = (text or "").strip()
    if "|" in value:
        value = value.rsplit("|", 1)[-1].strip()
    return value


async def _city_page(url: str) -> Optional[Tuple[str, Stated]]:
    """(prose, stated facts) of an event of the capital, None when unreadable."""
    try:
        html = await _fetch_text(url)
    except Exception as exc:
        logger.info("No page for %s: %s", url, describe_exception(exc))
        return None
    return city_text(html) or "", stated_facts(html)


async def _import_html_scraper(source: Dict[str, Any], db) -> Tuple[int, int]:
    """Generic HTML scraper. Source.selectors must be a dict, e.g.:

      {
        "item":  ".event-card",          # required, matches each event block
        "title": "h3",                   # required, relative within item
        "date":  ".date",                # required, ISO/text parsed loosely
        "location": ".venue",            # optional
        "description": ".excerpt",       # optional
        "image": ".thumb img",           # optional, picks first matching <img src>
        "link": "a",                     # optional, used as external_id basis
        "date_attr": "datetime"          # optional: attr to read date from instead
                                          # of text (e.g. "datetime" on <time>)
      }

    Works for most municipality/venue listing pages without requiring custom code.
    Events created have ``published=False`` so an admin can review them.
    """
    selectors = source.get("selectors") or {}
    item_sel = selectors.get("item")
    title_sel = selectors.get("title")
    date_sel = selectors.get("date")
    if not (item_sel and title_sel and date_sel):
        raise RuntimeError("html_scraper requires item, title and date selectors")

    raw = await _fetch(source["url"])
    soup = BeautifulSoup(raw, "lxml")
    items = soup.select(item_sel)

    known_ids = await _known_external_ids(source, db)
    inserted = 0
    skipped = 0
    blocked = 0   # refused by content_filter, never stored
    today = datetime.now(timezone.utc).date()

    for el in items:
        title = _pick(el, title_sel)
        if not title:
            skipped += 1
            continue

        date_attr = selectors.get("date_attr")
        raw_date = _pick(el, date_sel, attr=date_attr)
        start_iso = _to_iso_date(raw_date)
        if not start_iso:
            # Best-effort fuzzy parsing for non-ISO date strings.
            try:
                parsed = datetime.strptime(raw_date[:10], "%d.%m.%Y")
                start_iso = parsed.date().isoformat()
            except (ValueError, TypeError):
                skipped += 1
                continue

        if datetime.fromisoformat(start_iso).date() < today - timedelta(days=1):
            skipped += 1
            continue

        description = _pick(el, selectors.get("description")) or title
        town = _clean_location(_pick(el, selectors.get("location"))) \
            or source.get("town_default", "Luxembourg")
        image_src = _pick(el, selectors.get("image"), attr="src")
        link = _pick(el, selectors.get("link"), attr="href")
        image = _abs_url(source["url"], image_src) if image_src else source.get("image_default", "")
        unnamed = f"{source['id']}:{start_iso}:{title[:60]}"
        link = _abs_url(source["url"], link)
        external_id = link or unnamed

        # Stored before its page was read. fix_city_agenda.py brings those up to date.
        if external_id in known_ids or unnamed in known_ids:
            skipped += 1
            continue

        # The calendar prints the hour behind the day and nothing else. Who may
        # come, and a word on what it is, stand on the event's own page.
        time_str = first_time(re.sub(r"\s+", " ", raw_date), start_iso)
        page = await _city_page(link) if selectors.get("page") == "city" else None
        if page:
            description = page[0] or description

        doc = _build_event_doc(
            source=source,
            external_id=external_id,
            title=title,
            description=description,
            start_date=start_iso,
            end_date=None,
            time_str=time_str,
            town=canonical_town(town),
            lat=float(source.get("lat_default", 49.6116)),
            lng=float(source.get("lng_default", 6.1319)),
            image=image,
        )
        if doc is None:
            blocked += 1
            continue
        if page:
            doc.update(facts_to_store(doc, page[1]))
        await db.events.insert_one(doc)
        known_ids.add(doc["external_id"])
        inserted += 1

    return inserted, skipped, blocked


IMPORTERS["html_scraper"] = _import_html_scraper


# ---------------------------------------------------------------------------
# JSON-LD (schema.org/Event) importer
# ---------------------------------------------------------------------------
async def _import_json_ld(source: Dict[str, Any], db) -> Tuple[int, int]:
    """Extract schema.org Event objects from JSON-LD blocks on a page.

    Most modern venue and ticketing sites (Philharmonie, Rockhal, Mudam,
    Ticket-Régie, EventBrite, etc.) embed one or more
    ``<script type="application/ld+json">`` blocks describing their events
    in structured schema.org format. This importer parses those and yields
    much cleaner data than CSS scraping.

    The source ``selectors`` field can optionally include:
      - ``list_url``: if the URL is a listing page whose JSON-LD only lists
        ItemList/Event links, we visit each event page.
    """
    html = await _fetch_text(source["url"])
    events = _extract_jsonld_events(html, base_url=source["url"])
    # If nothing found on the listing page itself, try to enumerate linked
    # event pages via schema.org ItemList and follow up to 20 of them.
    if not events:
        links = _extract_event_links(html, base_url=source["url"])
        for link in links[:20]:
            try:
                sub_html = await _fetch_text(link)
                events.extend(_extract_jsonld_events(sub_html, base_url=link))
            except RobotsBlocked as rb:
                logger.info("Skipping %s: %s", link, rb)
            except Exception as exc:
                logger.warning("Sub-page %s failed: %s", link, exc)

    if not events:
        # The listing holds nothing and links to nothing we can follow, which
        # is what a page that builds its list in the browser looks like from
        # here: echternach.lu loads its events through admin-ajax, so the HTML
        # arrives with a heading and no events at all. Switched on for the
        # first time, it came back "no_events".
        #
        # Its sitemap does list them and the individual pages do carry
        # JSON-LD — that is how the site cleared discovery. So walk it.
        #
        # Decided here rather than when the source is registered, because
        # registration cannot tell: whether a listing works is a property of
        # the page, and reading it is the only way to know. Guessing from the
        # discovered URL sent Mamer down this path too, and Mamer's listing
        # works perfectly well.
        logger.info("%s: listing carried no events, trying its sitemap",
                    source.get("name"))
        return await _import_sitemap(source, db)

    known_ids = await _known_external_ids(source, db)
    inserted = 0
    skipped = 0
    blocked = 0   # refused by content_filter, never stored
    today = datetime.now(timezone.utc).date()

    for ev in events:
        external_id = ev.get("@id") or ev.get("url") or ev.get("identifier") or ""
        title = ev.get("name") or "Event"
        if isinstance(title, list):
            title = title[0] if title else "Event"
        start_iso = _to_iso_date(ev.get("startDate"))
        if not start_iso or not title:
            skipped += 1
            continue
        if datetime.fromisoformat(start_iso).date() < today - timedelta(days=1):
            skipped += 1
            continue

        # Coerce id fallback if missing.
        if not external_id:
            external_id = f"{source['id']}:{start_iso}:{str(title)[:60]}"

        if external_id in known_ids:
            skipped += 1
            continue

        end_iso = _to_iso_date(ev.get("endDate"))
        description = ev.get("description") or ""
        if isinstance(description, list):
            description = description[0] if description else ""

        # Location handling
        loc = ev.get("location") or {}
        if isinstance(loc, list):
            loc = loc[0] if loc else {}
        town = source.get("town_default", "Luxembourg")
        lat = float(source.get("lat_default", 49.6116))
        lng = float(source.get("lng_default", 6.1319))
        if isinstance(loc, dict):
            addr = loc.get("address") or {}
            if isinstance(addr, dict):
                town = addr.get("addressLocality") or town
            geo = loc.get("geo") or {}
            if isinstance(geo, dict):
                try:
                    lat = float(geo.get("latitude", lat))
                    lng = float(geo.get("longitude", lng))
                except (TypeError, ValueError):
                    pass

        # Image handling — may be str, list, or {url: ...}
        image_val = ev.get("image") or ""
        if isinstance(image_val, list):
            image_val = image_val[0] if image_val else ""
        if isinstance(image_val, dict):
            image_val = image_val.get("url", "")
        image = _abs_url(source["url"], str(image_val))

        kind = ""
        time_str, last_day = declared_times(ev.get("startDate"), ev.get("endDate"))
        if last_day:
            end_iso = max(last_day.isoformat(), start_iso)
        # Also when the JSON-LD has no time at all: most communes declare only
        # the day and show the time on the page.
        if uses_mec(html):
            time_str, kind = await _read_event_page(str(external_id), start_iso)

        doc = _build_event_doc(
            source=source,
            external_id=str(external_id),
            title=str(title),
            description=str(description),
            start_date=start_iso,
            end_date=end_iso,
            time_str=time_str,
            town=canonical_town(str(town)),
            lat=lat,
            lng=lng,
            image=image,
            venue=declared_venue(ev.get("location")),
            kind=kind,
        )
        if doc is None:
            blocked += 1
            continue
        await db.events.insert_one(doc)
        known_ids.add(doc["external_id"])
        inserted += 1

    return inserted, skipped, blocked


def _unescape_deep(node: Any) -> Any:
    """Decode HTML entities in every string of a parsed JSON-LD node.

    WordPress — which is what the Luxembourg commune sites run — leaves the
    entities in place inside its JSON-LD, so a title arrives as
    "Fit &#038; Fun &#8211; Zumba". JSON parsing does not touch those: they are
    HTML escapes, not JSON ones. Left alone they reach the database and the
    card in that state.

    The scraped importers never needed this because BeautifulSoup decodes text
    on the way out. Only the JSON-LD path hands us raw markup entities.
    """
    if isinstance(node, str):
        return html_lib.unescape(node)
    if isinstance(node, list):
        return [_unescape_deep(v) for v in node]
    if isinstance(node, dict):
        return {k: _unescape_deep(v) for k, v in node.items()}
    return node


def _extract_jsonld_events(html: str, *, base_url: str) -> List[Dict[str, Any]]:
    """Parse all <script type=application/ld+json> blocks and yield Event objects."""
    soup = BeautifulSoup(html, "lxml")
    out: List[Dict[str, Any]] = []
    for tag in soup.find_all("script", attrs={"type": "application/ld+json"}):
        try:
            raw = tag.string or tag.get_text() or ""
            if not raw.strip():
                continue
            data = json.loads(raw)
        except (json.JSONDecodeError, ValueError):
            continue
        _collect_events(data, out)
    return [_unescape_deep(ev) for ev in out]


def _collect_events(node: Any, out: List[Dict[str, Any]]) -> None:
    """Recursively walk JSON-LD tree, collecting Event nodes."""
    if isinstance(node, dict):
        node_type = node.get("@type") or node.get("type")
        types = [node_type] if isinstance(node_type, str) else (node_type or [])
        if any(t and "Event" in t for t in types):
            out.append(node)
        # Descend into @graph / itemListElement / arrays
        for key in ("@graph", "itemListElement", "item", "subEvent", "workPerformed"):
            if key in node:
                _collect_events(node[key], out)
    elif isinstance(node, list):
        for item in node:
            _collect_events(item, out)


# Files that are not pages. Fetching one and parsing it as HTML costs a request
# and yields nothing — an 800 KB scaled photo, in the case that prompted this.
_NOT_A_PAGE = re.compile(
    r"\.(jpe?g|png|gif|webp|svg|pdf|zip|mp4|mp3|ics|xml|json)(\?|$)", re.I
)

_EVENTISH_PATH = re.compile(
    r"/(events?|agenda|manifestations?|veranstaltung(en)?|termine?)/", re.I
)


def _extract_event_links(html: str, *, base_url: str) -> List[str]:
    """URLs of individual event pages linked from a listing.

    Two things used to go wrong here, and they compounded.

    _collect_urls walked the JSON-LD and took `url` off *any* node. A commune
    site describes itself with a WebSite or Organization block, so what came
    back was the site's own address and a photo — never an event.

    Worse, the anchor scan below ran only `if not urls`. That garbage counted
    as a result, so the scan was skipped. differdange.lu lists 229 event links
    in its markup; this function returned three, none of them an event, one a
    JPEG. Every commune whose listing carries a self-describing JSON-LD block
    but no Event objects — 41 of the 100 checked — looked like a site with no
    events at all.

    Now only Event nodes contribute URLs, the anchor scan runs whenever that
    found nothing, and anything that is not a page is dropped.
    """
    soup = BeautifulSoup(html, "lxml")
    urls: List[str] = []
    for tag in soup.find_all("script", attrs={"type": "application/ld+json"}):
        try:
            data = json.loads(tag.string or tag.get_text() or "")
        except Exception:
            continue
        _collect_event_urls(data, urls)

    if not urls:
        for a in soup.find_all("a", href=True):
            href = a["href"]
            if _EVENTISH_PATH.search(href):
                urls.append(_abs_url(base_url, href))

    # The listing links to itself, to its own translations, and to the site
    # root. Fetching those re-parses the page we already have.
    base = base_url.rstrip("/")
    seen, unique = set(), []
    for u in urls:
        if not u or u in seen or _NOT_A_PAGE.search(u):
            continue
        if u.rstrip("/") == base:
            continue
        seen.add(u)
        unique.append(u)

    # A single event first, listing pages last. The caller follows at most
    # twenty of these, and /de/agenda/ is the page we are standing on in
    # another language — spending the budget on those means never reaching an
    # actual event. Ordering rather than dropping: on a site whose listing is
    # paginated the second page is worth having once the events are exhausted.
    unique.sort(key=lambda u: 0 if _has_slug_after_section(u) else 1)
    return unique


def _has_slug_after_section(url: str) -> bool:
    """True for /events/spillfest-2026/, false for /events/ and /de/agenda/."""
    m = _EVENTISH_PATH.search(url)
    return bool(m) and len(url[m.end():].strip("/")) > 0


def _collect_event_urls(node: Any, out: List[str]) -> None:
    """URLs of Event nodes only — not of whatever else the page describes."""
    if isinstance(node, dict):
        node_type = node.get("@type") or node.get("type")
        types = [node_type] if isinstance(node_type, str) else (node_type or [])
        if any(t and "Event" in t for t in types):
            url = node.get("url") or node.get("@id")
            if isinstance(url, str) and url.startswith("http"):
                out.append(url)
        for key in ("@graph", "itemListElement", "item", "subEvent"):
            if key in node:
                _collect_event_urls(node[key], out)
    elif isinstance(node, list):
        for item in node:
            _collect_event_urls(item, out)


def _collect_urls(node: Any, out: List[str]) -> None:
    """Every `url` in a JSON-LD tree, whatever describes it.

    Kept for probe_sources.py, which reports what a site publishes and wants
    the lot. Do not use this to decide what to crawl — that is
    _collect_event_urls, which takes URLs off Event nodes only. Using this one
    is what made a commune's own homepage and a photo look like events.
    """
    if isinstance(node, dict):
        url = node.get("url")
        if isinstance(url, str) and url.startswith("http"):
            out.append(url)
        for v in node.values():
            _collect_urls(v, out)
    elif isinstance(node, list):
        for v in node:
            _collect_urls(v, out)


IMPORTERS["json_ld"] = _import_json_ld


# ---------------------------------------------------------------------------
# Municipal calendar without declared data (see agenda_pages.py)
# ---------------------------------------------------------------------------
async def _import_agenda(source: Dict[str, Any], db) -> Tuple[int, int, int]:
    """Follow the dated links of a calendar page and read each event's own."""
    links = agenda_links(await _fetch_text(source["url"]), source["url"])
    known_ids = await _known_external_ids(source, db)
    deadline = _fetch_deadline()
    inserted = blocked = read = unreadable = 0
    days_of = Counter(link.series for link in links)
    # Everything the calendar lists counts as seen: a week without anything new
    # is not a calendar that stopped working.
    skipped = 0

    for link in worth_reading(links, datetime.now(ZoneInfo("Europe/Luxembourg")).date()):
        if link.url in known_ids:
            skipped += 1
            continue
        if _out_of_time(deadline, source.get("name", ""), read):
            break
        try:
            read += 1
            page = read_agenda_page(await _fetch_text(link.url), link)
        except RobotsBlocked as rb:
            logger.info("Skipping %s: %s", link.url, rb)
            continue
        except Exception as exc:
            logger.warning("Event page %s failed: %s", link.url, describe_exception(exc))
            continue
        if page is None:
            logger.warning("Source %s: no labelled facts on %s", source.get("name"), link.url)
            unreadable += 1
            continue
        doc = _build_event_doc(
            source=source,
            external_id=link.url,
            title=page.title,
            description=page.text,
            start_date=link.day,
            # A calendar that links every day by itself has said how long it lasts.
            end_date=None if days_of[link.series] > 1 else page.end_date,
            time_str=page.time,
            town=canonical_town(source.get("town_default", "Luxembourg")),
            lat=float(source.get("lat_default", 49.6116)),
            lng=float(source.get("lng_default", 6.1319)),
            image=page.image,
            tariff=page.price,
            venue=declared_venue(split_place(page.place)),
        )
        if doc is None:
            blocked += 1
            continue
        await db.events.insert_one(doc)
        known_ids.add(link.url)
        inserted += 1

    await _add_french(source, db, deadline)
    if unreadable and unreadable == read:
        # Not "skipped": the calendar still lists events and none can be read,
        # which is what a redesigned page looks like from here.
        raise RuntimeError(f"{unreadable} event page(s), none with the labels this reader knows")
    return inserted, skipped, blocked


# Two pages for each event, and the crawler comes by three times a day.
FRENCH_PER_RUN = 25


def _in_french(text: str) -> bool:
    """The page says it is the French one. Below ten words, or in key words, no
    language is clear: then it counts unless something in it is of another one."""
    # A few sentences in French before the play's German text say what it is.
    if "fr" in languages_in(text) or languages_in(text[:160]) == ["fr"]:
        return True
    if languages_in(text):
        return False
    text = re.split(r"\b(?:Umeldung|Anmeldung|Inscription)\b", text)[0]  # the line of addresses below
    return bool(re.search(r"\b(?:des|les|du|le|la|et|pour|avec)\b", text, re.I)) and not re.search(r"ë|\b(?:fir|vun|vum|und|der|mat|mit)\b", text, re.I)


async def french_words(doc: Dict[str, Any]) -> Optional[Dict[str, str]]:
    """{"title.fr": …, "description.fr": …} from the house's own French page. {}
    where there is none, or it says nothing in French; None when it could not be read."""
    url = doc["external_id"]
    try:
        there = french_page(await _fetch_text(url), url)
        page = read_agenda_page(await _fetch_text(there), AgendaLink(there, doc["start_date"], "")) if there else None
    except RobotsBlocked:
        return {}
    except Exception as exc:
        logger.warning("French page of %s failed: %s", url, describe_exception(exc))
        return None
    if page is None:
        return {}
    title = strip_site_tail(_normalise_text(page.title), None)
    text = _normalise_text(_strip_page_builder(_strip_markup(page.text)))
    if content_filter.assess(title, text):
        return {}
    new: Dict[str, str] = {}
    titles, texts = doc.get("title") or {}, doc.get("description") or {}
    # Only what still is the copy of the German one: a word somebody corrected stays.
    if title and title != titles.get("de") and titles.get("fr") == titles.get("de"):
        new["title.fr"] = title
    if text and text != texts.get("de") and texts.get("fr") == texts.get("de") and _in_french(text):
        new.update({"description.fr": text, "short.fr": text[:120]})
    return new


async def _add_french(source: Dict[str, Any], db, deadline: float) -> None:
    """Wiltz and Clervaux have every event in French as well, and a French family read German."""
    waiting = await db.events.find(
        {"source_id": source["id"], "start_date": {"$gte": datetime.now(ZoneInfo("Europe/Luxembourg")).date().isoformat()}, "french_read": {"$exists": False}},
        {"_id": 0, "id": 1, "external_id": 1, "start_date": 1, "title": 1, "description": 1},
    ).sort("start_date", 1).to_list(length=FRENCH_PER_RUN)
    for doc in waiting:
        if _out_of_time(deadline, source.get("name", ""), 0):
            return
        new = await french_words(doc)
        if new is not None:
            await db.events.update_one({"id": doc["id"]}, {"$set": {**new, "french_read": _now_iso()}})


IMPORTERS["agenda"] = _import_agenda


# What of a meeting is compared from one reading to the next. `as_read` keeps the
# calendar's last word on each: only what changes there is changed here, so a
# title somebody corrected by hand stays.
_BY_LANGUAGE = ("title", "short", "description")
_MEETING_FACTS = (
    "title", "short", "description", "start_date", "time", "town", "canton", "venue", "venue_address", "lat", "lng",
    "geocode_precision", "price_adult", "price_child", "price_free", "price_source", "price_label",
    "age_min", "age_max", "age_source", "status")


async def _eltereforum_translated(source: Dict[str, Any], until: str, deadline: float) -> Dict[str, Dict[str, Tuple[str, str]]]:
    """{language: {address of the date: (title, text)}}, as far as it can be read.

    A French family read "Familientreffen" while the same calendar says "La
    rencontre pour familles" one click away. No reason to lose the German one:
    whatever goes wrong here is logged and left out.
    """
    out: Dict[str, Dict[str, Tuple[str, str]]] = {}
    for lang in eltereforum.TRANSLATED:
        out[lang] = {}
        for number in range(1, eltereforum.MAX_PAGES + 1):
            # Half of the time is kept for the calendar itself.
            if _monotonic() > deadline - SOURCE_FETCH_BUDGET_SECONDS / 2:
                return out
            try:
                found = eltereforum.activities(await _fetch_text(eltereforum.page_url(number, lang)))
            except Exception as exc:
                logger.warning("Source %s: no %s pages: %s", source.get("name"), lang, describe_exception(exc))
                break
            out[lang].update(eltereforum.translations(found, lang))
            if not found or max((min(d["startsAt"][:10] for d in a["dates"]) for a in found if a.get("dates")), default="") > until:
                break
    return out


async def _import_eltereforum(source: Dict[str, Any], db) -> Tuple[int, int, int]:
    """The weeks ahead of the Eltereforen, page by page.

    Unlike the others this one also corrects what it brought: a group fills up,
    moves or is called off, and the calendar is the only page that says so.
    """
    today = datetime.now(ZoneInfo("Europe/Luxembourg")).date()
    until, deadline = eltereforum.horizon(today), _fetch_deadline()
    known = {doc["external_id"]: doc async for doc in db.events.find(
        {"source_id": source["id"]}, {"_id": 0, "external_id": 1, "start_date": 1, "status": 1, "as_read": 1, "not_listed": 1})}
    inserted = skipped = blocked = 0
    seen: set = set()
    told: set = set()
    complete = False
    translated = await _eltereforum_translated(source, until, deadline)
    for number in range(1, eltereforum.MAX_PAGES + 1):
        if _out_of_time(deadline, source.get("name", ""), number - 1):
            break
        found = eltereforum.activities(await _fetch_text(eltereforum.page_url(number)))
        if not found:
            # The calendar reaches to summer: an empty page before the weeks
            # ahead are read is a changed or broken page, not its end.
            logger.warning("Source %s: page %d carries no meetings", source.get("name"), number)
            break
        # Everything the page lists, whether it can be read or is taken or not.
        seen |= {eltereforum.date_url(d["id"]) for a in found for d in a.get("dates") or []}
        for meeting in [m for activity in found for m in eltereforum.meetings(activity)]:
            if not today.isoformat() <= meeting.day <= until:
                continue
            # Entered twice, once as a walk in winter and once in autumn.
            same = (meeting.day, meeting.time, meeting.venue, meeting.text)
            old = known.get(meeting.url)
            if old is None and same in told:
                skipped += 1
                continue
            told.add(same)
            doc = _meeting_doc(source, meeting, {lang: words.get(meeting.url) for lang, words in translated.items()}, old)
            if doc is None or (old is None and doc["status"]):
                blocked += 1
                continue
            if old is None:
                await db.events.insert_one(doc)
                inserted += 1
                continue
            skipped += 1
            last_word = old.get("as_read") or {}
            changed = {k: v for k, v in doc["as_read"].items() if k not in _BY_LANGUAGE and last_word.get(k) != v}
            # Each language by itself: a French title that is read for the first
            # time must not take a German one with it that somebody has corrected.
            for field in _BY_LANGUAGE:
                changed.update({f"{field}.{lang}": text for lang, text in doc["as_read"][field].items()
                                if (last_word.get(field) or {}).get(lang) != text})
            if old.get("status") == "gone":
                changed["status"] = doc["status"]
            if changed or old.get("not_listed"):
                await db.events.update_one({"source_id": source["id"], "external_id": meeting.url}, {"$set": {
                    **changed, "as_read": doc["as_read"], "not_listed": False, "updated_at": _now_iso()}})
        if max((min(d["startsAt"][:10] for d in a["dates"]) for a in found if a.get("dates")), default="") > until:
            complete = True
            break
    if complete:
        await _take_off_the_calendar(source, db, known, seen, today.isoformat(), until)
    return inserted, skipped, blocked


async def _take_off_the_calendar(source: Dict[str, Any], db, known: Dict[str, Any], seen: set, today: str, until: str) -> None:
    """Hide what the calendar no longer lists, the second time it is missing.

    While the pages are read one can slip from the next to the last. And when
    half of them are missing at once, it is the page that changed.
    """
    ahead = {url: doc for url, doc in known.items() if today < doc["start_date"] <= until and doc.get("status") != "gone"}
    missing = [url for url in ahead if url not in seen]
    if len(missing) >= 4 and len(missing) * 2 > len(ahead):
        logger.warning("Source %s: %d of %d meetings missing at once, left as they are", source.get("name"), len(missing), len(ahead))
        return
    for url in missing:
        new = {"status": "gone"} if ahead[url].get("not_listed") else {"not_listed": True}
        await db.events.update_one({"source_id": source["id"], "external_id": url}, {"$set": {**new, "updated_at": _now_iso()}})


def _meeting_doc(source: Dict[str, Any], meeting: "eltereforum.Meeting",
                 translated: Optional[Dict[str, Optional[Tuple[str, str]]]] = None, old: Optional[Dict[str, Any]] = None) -> Optional[Dict[str, Any]]:
    commune = eltereforum.commune_of(meeting, json.loads(COMMUNES.read_text(encoding="utf-8")))
    if commune is None:
        logger.warning("Source %s: no commune for %s", source.get("name"), meeting.city)
        return None
    doc = _build_event_doc(
        source={**source, "canton_default": commune["canton"]},
        external_id=meeting.url, title=meeting.title, description=meeting.text,
        start_date=meeting.day, end_date=None, time_str=meeting.time, town=commune["name"],
        lat=meeting.lat or commune["lat"], lng=meeting.lng or commune["lng"],
        tariff="gratis" if meeting.free else "", venue=Venue(meeting.venue, meeting.address),
    )
    if doc is None:
        return None
    if "Treffpunkt" in meeting.text:
        # They meet at the upper end of the lift, and the address is the lower one.
        doc.update(geocode_precision="locality", geocode_source="eltereforum.lu", venue_address="")
    elif meeting.lat and meeting.lng:
        doc.update(geocode_precision="address", geocode_source="eltereforum.lu")
    if meeting.ages:
        doc.update(age_min=meeting.ages[0], age_max=meeting.ages[1], age_source="event")
    before = (old or {}).get("as_read") or {}
    for lang, words in (translated or {}).items():
        if words:
            title, text = _normalise_text(words[0]), _normalise_text(words[1])
            doc["title"][lang], doc["short"][lang], doc["description"][lang] = title, text[:120], text
        # Not read this time: what was read last time still stands, unless the
        # German has changed since.
        elif (before.get("description") or {}).get("de") == doc["description"]["de"] and (before.get("title") or {}).get("de") == doc["title"]["de"]:
            for field in ("title", "short", "description"):
                doc[field][lang] = before[field][lang]
    doc["status"] = "cancelled" if meeting.cancelled else ""
    doc["as_read"] = {fact: doc[fact] for fact in _MEETING_FACTS}
    return doc


IMPORTERS["eltereforum"] = _import_eltereforum


# The houses whose point is known: the Prabbeli from OpenStreetMap (way/609579150),
# the Brandbau from geoportail.lu, which knows its street.
_PRABBELI_HOUSES = {"prabbeli": (49.961403, 5.934567, "address", "openstreetmap"),
                    "brandbau": (49.961403, 5.934991, "street", "geoportail.lu")}


async def _import_prabbeli(source: Dict[str, Any], db) -> Tuple[int, int, int]:
    """The few evenings of the culture house in Wiltz, each with its own page."""
    found = prabbeli.shows(await _fetch_text(prabbeli.PAGE), datetime.now(ZoneInfo("Europe/Luxembourg")).date())
    known_ids = await _known_external_ids(source, db)
    inserted = skipped = blocked = 0
    for show in found:
        if show.url in known_ids:
            skipped += 1
            continue
        try:
            page = prabbeli.show_page(await _fetch_text(show.url), show.title)
        except Exception as exc:
            # Without its page nobody knows where it is. The next run asks again.
            logger.info("No page for %s: %s", show.url, describe_exception(exc))
            continue
        known = _PRABBELI_HOUSES.get(page.house.lower()) if page.town == "Wiltz" else None
        doc = _build_event_doc(
            source=source, external_id=show.url, title=show.title, description=page.text or show.title, start_date=show.day, end_date=None,
            time_str=show.time, town=page.town or "Wiltz", lat=known[0] if known else source["lat_default"],
            lng=known[1] if known else source["lng_default"], kind=show.kind, tariff=page.tariff, venue=Venue(page.house, page.street))
        if doc is None:
            blocked += 1
            continue
        if known:
            doc.update(geocode_precision=known[2], geocode_source=known[3])
        await db.events.insert_one(doc)
        known_ids.add(show.url)
        inserted += 1
    return inserted, skipped, blocked


IMPORTERS["prabbeli"] = _import_prabbeli


# ---------------------------------------------------------------------------
# Sitemap importer — for domain-wide event discovery
# ---------------------------------------------------------------------------
_SITEMAP_EVENT_PATTERNS = re.compile(
    r"/(events?|agenda|manifestations?|veranstaltungen?|programme?|programm"
    r"|expo|expositions?|kalender|calendar|whats?[-_]on"
    r"|actualit(e|é)s?|ateliers?|workshops?"
    r"|concerts?|spectacles?|festivals?|kids?|jeunesse|jeunes|enfants?"
    # "shows" is how the Rockhal names its 998 event pages, and French spells
    # the word with accents that "events?" cannot match.
    r"|shows?|[ée]v[eè]nements?|[ée]v[ée]nements?"
    r"|familles?|familien?)([/_-]|$)",
    re.IGNORECASE,
)


async def _import_sitemap(source: Dict[str, Any], db) -> Tuple[int, int]:
    """Read a domain's sitemap.xml, filter for event-like URLs, then extract
    JSON-LD Event objects from each candidate page.

    Great fit for communes and small venues that don't expose a clean event
    feed but do have sitemap entries for each event page.

    ``source.url`` may point to /sitemap.xml directly, or to any URL on the
    domain (we auto-discover the sitemap via /robots.txt or /sitemap.xml).
    Optional ``selectors.max_pages`` (default 40) caps sub-page fetches.
    """
    from urllib.parse import urlparse

    selectors = source.get("selectors") or {}
    max_pages = int(selectors.get("max_pages") or 20)

    parsed = urlparse(source["url"])
    origin = f"{parsed.scheme}://{parsed.netloc}"

    # The clock starts before the first request, not after the candidate list
    # exists. Everything below spends it: finding the file, expanding an index
    # of sub-sitemaps, and only then the pages themselves.
    deadline = _fetch_deadline()

    sitemap_url, xml = await _find_sitemap(source["url"], origin, deadline)

    all_entries = _collect_sitemap_entries(xml, base=origin)
    all_urls = [u for u, _ in all_entries]

    # Recursively expand sitemap indexes (one level deep). We recurse when
    # a URL looks like another sitemap: ends with .xml OR the path contains
    # "sitemap" (e.g. paginated sitemap indexes like ?page=1).
    def _looks_like_sitemap(u: str) -> bool:
        low = u.lower()
        return low.endswith(".xml") or "sitemap" in low

    nested = [u for u in all_urls if _looks_like_sitemap(u)]
    if nested and len(all_urls) < 30:
        expanded: List[Tuple[str, str]] = []
        for position, nested_url in enumerate(nested[:10]):
            if _out_of_time(deadline, f"[sitemap index] {source['name']}", position):
                break
            try:
                sub_xml = await _fetch_text(nested_url)
                expanded.extend(_collect_sitemap_entries(sub_xml, base=origin))
            except Exception as e:
                logger.info("nested sitemap %s failed: %s", nested_url, e)
        # Replace originals with what we found inside them
        if expanded:
            all_entries = expanded
            all_urls = [u for u, _ in all_entries]

    # Filter to event-like paths and dedup, then spend the page budget on the
    # most recently changed pages rather than on whatever the file happens to
    # list first. Without this, Rockhal's 998-entry show archive gave us
    # twenty concerts from 2022 and no import at all.
    matched: List[Tuple[str, str]] = []
    seen = set()
    for u, mod in all_entries:
        if _SITEMAP_EVENT_PATTERNS.search(u) and u not in seen:
            seen.add(u)
            matched.append((u, mod))

    matched.sort(key=lambda pair: pair[1] or "", reverse=True)
    candidates: List[str] = [u for u, _ in matched[:max_pages]]

    logger.info(
        "[sitemap] %s → %d total sitemap URLs, %d event-like candidates",
        source["name"], len(all_urls), len(candidates),
    )
    if not candidates and all_urls:
        # Log a few examples of what IS in the sitemap so admin can adjust patterns
        logger.info("[sitemap] sample non-matching URLs: %s", all_urls[:5])

    known_ids = await _known_external_ids(source, db)
    inserted = 0
    skipped = 0
    blocked = 0   # refused by content_filter, never stored
    today = datetime.now(timezone.utc).date()

    for position, page_url in enumerate(candidates):
        # Out of time, not out of pages. Everything so far is already in the
        # database; returning normally means the source record says so.
        if _out_of_time(deadline, f"[sitemap] {source['name']}", position):
            break
        try:
            html = await _fetch_text(page_url)
        except RobotsBlocked:
            skipped += 1
            continue
        except Exception as exc:
            logger.info("skip %s: %s", page_url, exc)
            skipped += 1
            continue

        events = _extract_jsonld_events(html, base_url=page_url)
        if not events:
            # Fallback: try OpenGraph metadata as a "lite" event record
            og = _extract_open_graph_event(html, page_url=page_url)
            if og:
                events = [og]
        for ev in events:
            title = ev.get("name") or ""
            if isinstance(title, list):
                title = title[0] if title else ""
            start_iso = _to_iso_date(ev.get("startDate"))
            if not (title and start_iso):
                skipped += 1
                continue
            if datetime.fromisoformat(start_iso).date() < today - timedelta(days=1):
                skipped += 1
                continue

            external_id = ev.get("@id") or ev.get("url") or page_url
            if external_id in known_ids:
                skipped += 1
                continue

            end_iso = _to_iso_date(ev.get("endDate"))
            desc = ev.get("description") or ""
            if isinstance(desc, list):
                desc = desc[0] if desc else ""

            loc = ev.get("location") or {}
            if isinstance(loc, list):
                loc = loc[0] if loc else {}
            town = source.get("town_default", "Luxembourg")
            lat = float(source.get("lat_default", 49.6116))
            lng = float(source.get("lng_default", 6.1319))
            if isinstance(loc, dict):
                addr = loc.get("address") or {}
                if isinstance(addr, dict):
                    town = addr.get("addressLocality") or town
                geo = loc.get("geo") or {}
                if isinstance(geo, dict):
                    try:
                        lat = float(geo.get("latitude", lat))
                        lng = float(geo.get("longitude", lng))
                    except (TypeError, ValueError):
                        pass

            image_val = ev.get("image") or ""
            if isinstance(image_val, list):
                image_val = image_val[0] if image_val else ""
            if isinstance(image_val, dict):
                image_val = image_val.get("url", "")
            image = _abs_url(page_url, str(image_val))

            time_str, last_day = declared_times(ev.get("startDate"), ev.get("endDate"))
            if last_day:
                end_iso = max(last_day.isoformat(), start_iso)
            shown = visible_time(html)
            time_str = time_str if shown is None else shown
            time_str = time_str or time_in_title(str(title), start_iso) or time_on_page(html, start_iso)

            doc = _build_event_doc(
                source=source,
                external_id=str(external_id),
                title=str(title),
                description=str(desc),
                start_date=start_iso,
                end_date=end_iso,
                time_str=time_str,
                town=canonical_town(str(town)),
                lat=lat,
                lng=lng,
                image=image,
                venue=declared_venue(ev.get("location")),
                kind=stated_kind(html),
            )
            if doc is None:
                blocked += 1
                continue
            doc.update(facts_to_store(doc, stated_facts(html)))
            await db.events.insert_one(doc)
            known_ids.add(doc["external_id"])
            inserted += 1

    return inserted, skipped, blocked


def _collect_sitemap_entries(xml_text: str, *, base: str) -> List[Tuple[str, str]]:
    """Every (url, lastmod) pair in a sitemap or sitemap-index XML string.

    lastmod is kept because the page budget is small and the archive is not:
    rockhal.lu lists 998 shows going back years, and spending 20 fetches on
    whichever 20 happen to come first in the file means fetching 2022 concerts
    and importing nothing. The sitemap already says which entries are fresh.
    Missing lastmod sorts last rather than being dropped — unknown is not old,
    but a dated entry is the better bet.
    """
    entries: List[Tuple[str, str]] = []
    try:
        soup = BeautifulSoup(xml_text, "lxml-xml")
    except Exception:
        soup = BeautifulSoup(xml_text, "lxml")
    for node in soup.find_all(["url", "sitemap"]) or []:
        loc = node.find("loc")
        text = (loc.get_text() or "").strip() if loc else ""
        if not text:
            continue
        mod = node.find("lastmod")
        entries.append((text, (mod.get_text() or "").strip() if mod else ""))
    if not entries:
        # Some sitemaps nest <loc> outside <url>/<sitemap>; fall back to those.
        for loc in soup.find_all("loc"):
            text = (loc.get_text() or "").strip()
            if text:
                entries.append((text, ""))
    return entries


def _collect_sitemap_urls(xml_text: str, *, base: str) -> List[str]:
    """Extract every <loc> URL from a sitemap or sitemap-index XML string."""
    return [u for u, _ in _collect_sitemap_entries(xml_text, base=base)]


def _extract_open_graph_event(html: str, *, page_url: str) -> Optional[Dict[str, Any]]:
    """Best-effort: if a page is clearly an event page but lacks JSON-LD,
    return a minimal Event dict from OpenGraph + <time> tags + URL-slug
    date parsing. Returns None if we can't confidently detect a date."""
    soup = BeautifulSoup(html, "lxml")

    def og(prop: str) -> str:
        t = soup.find("meta", attrs={"property": prop}) or soup.find("meta", attrs={"name": prop})
        return (t.get("content") if t else "") or ""

    title = og("og:title") or (soup.title.get_text(strip=True) if soup.title else "")
    desc = og("og:description")
    image = og("og:image")

    # 0. A date the title states outright. Ahead of everything else, because a
    #    venue naming its page "… | 24.10.2026 13:15" is telling us the date in
    #    so many words, while that page's first <time> tag turned out to be the
    #    start time and nothing more.
    start = date_from_title(title)

    # 1. URL-slug date parsing (Mudam etc. embed date in slug — most reliable
    #    for our LU sources because <time> tags often only contain a time-of-day)
    if not start:
        start = _extract_date_from_url(page_url)

    # The day somebody wrote about it is not the day it happens: a bus for New
    # Year's Eve stood on the 30th that way.
    written = og("article:published_time")
    written_on = _to_iso_date(written) if written else None

    # 2. <time datetime="..."> tags (require a value that includes a year)
    if not start:
        for tag in soup.find_all("time"):
            dt = tag.get("datetime") or tag.get_text(strip=True)
            iso = _to_iso_date(dt) if dt else None
            if iso and iso != written_on and iso.startswith(("19", "20")):
                start = iso
                break

    # 3. Meta tags (some CMSes)
    if not start:
        for prop in ("event:start_time", "event:start_date", "startDate"):
            dt = og(prop)
            iso = _to_iso_date(dt) if dt else None
            if iso and iso.startswith(("19", "20")):
                start = iso
                break

    # 4. Last resort: date-like strings in the visible page text. Not in an
    #    article, where the first one is "Publié le" or the closing date.
    if not start and not written_on:
        text_blob = soup.get_text(" ")[:5000]
        date_match = re.search(
            r"\b(\d{1,2}[./-]\d{1,2}[./-]\d{2,4}"
            r"|\d{1,2}\s+(?:January|February|March|April|May|June|July|August|September|October|November|December"
            r"|Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember"
            r"|janvier|février|mars|avril|mai|juin|juillet|août|aout|septembre|octobre|novembre|décembre)"
            r"\s+\d{4})\b",
            text_blob, re.IGNORECASE,
        )
        if date_match and _to_iso_date(date_match.group(1)):
            start = date_match.group(1)

    if not start or not title:
        return None

    return {
        "@id": page_url,
        "name": title,
        "description": desc,
        "startDate": start,
        "image": image,
    }


# Match date fragments in URL slugs: "28-aug-2026", "2-sept-2026",
# "8-ao%C3%BBt-2026" (URL-encoded "août"), "2026-08-28", "28-08-2026".
_URL_DATE_MONTHS = {
    "jan": 1, "januar": 1, "january": 1, "janvier": 1,
    "feb": 2, "februar": 2, "february": 2, "fevrier": 2, "février": 2, "fév": 2,
    "mar": 3, "märz": 3, "marz": 3, "march": 3, "mars": 3,
    "apr": 4, "april": 4, "avril": 4, "avr": 4,
    "mai": 5, "may": 5,
    "jun": 6, "juni": 6, "june": 6, "juin": 6,
    "jul": 7, "juli": 7, "july": 7, "juillet": 7, "juil": 7,
    "aug": 8, "august": 8, "aout": 8, "août": 8,
    "sep": 9, "sept": 9, "september": 9, "septembre": 9,
    "oct": 10, "okt": 10, "october": 10, "oktober": 10, "octobre": 10,
    "nov": 11, "november": 11, "novembre": 11,
    "dec": 12, "dez": 12, "december": 12, "dezember": 12, "décembre": 12, "déc": 12,
}


def _extract_date_from_url(url: str) -> str:
    """Look for date-like patterns in the last segment(s) of a URL slug."""
    from urllib.parse import unquote
    slug = unquote(url).lower()

    # Pattern 1: YYYY-MM-DD anywhere
    m = re.search(r"(20\d{2})[-/](\d{1,2})[-/](\d{1,2})", slug)
    if m:
        y, mo, d = m.groups()
        try:
            return f"{int(y):04d}-{int(mo):02d}-{int(d):02d}"
        except ValueError:
            pass

    # Pattern 2: DD-MMM-YYYY (e.g. "28-aug-2026", "2-sept-2026")
    m = re.search(r"\b(\d{1,2})[-_ ]([a-zàâçéèêëîïôûùüÿñæœ]+)[-_ ](20\d{2})\b", slug)
    if m:
        d, mon_name, y = m.groups()
        mon = _URL_DATE_MONTHS.get(mon_name[:5]) or _URL_DATE_MONTHS.get(mon_name[:4]) or _URL_DATE_MONTHS.get(mon_name[:3])
        if mon:
            try:
                return f"{int(y):04d}-{mon:02d}-{int(d):02d}"
            except ValueError:
                pass

    # Pattern 3: DD-MM-YYYY (numeric)
    m = re.search(r"\b(\d{1,2})[-/](\d{1,2})[-/](20\d{2})\b", slug)
    if m:
        d, mo, y = m.groups()
        try:
            return f"{int(y):04d}-{int(mo):02d}-{int(d):02d}"
        except ValueError:
            pass

    return ""


IMPORTERS["sitemap"] = _import_sitemap


# --- kids-in-lux.com custom crawler --------------------------------------
# Runs the sync crawler in a worker thread and returns (inserted, skipped,
# blocked) so it plugs into the same `run_source` / cron flow as the JSON-LD /
# sitemap importers.
async def _import_kids_in_lux(source: Dict[str, Any], db) -> tuple[int, int, int]:
    import asyncio

    def _run_sync() -> tuple[int, int, int]:
        # Late-import to keep the module boot fast when the source isn't used.
        from crawlers import kids_in_lux as k
        from pymongo import MongoClient

        # A short selection timeout: this runs inside a crawl thread with
        # a fetch budget, and pymongo's 30s default turns an unreachable
        # database into a stalled crawl rather than a quick, clear error.
        client = MongoClient(os.environ["MONGO_URL"],
                             serverSelectionTimeoutMS=SYNC_DB_TIMEOUT_MS)
        sdb    = client[os.environ["DB_NAME"]]

        inserted = updated = failed = blocked = 0
        # This site asks for a 5s Crawl-delay and the three sources between
        # them walk about a hundred detail pages, so a full pass needs several
        # times the watchdog. Before, the crawl died on its first event and the
        # question never came up; now that it runs, it has to know when to stop.
        deadline = _fetch_deadline()
        seen_pages = 0
        name = source.get("name", "kids-in-lux")
        try:
            with httpx.Client() as hx:
                # Every index page first, then the detail pages. The old shape
                # interleaved them, which meant the budget always ran out
                # inside the first index and the later ones were never opened
                # at all.
                # This source's own index page, not all three. See
                # _index_for_source: reading the module's whole list meant
                # every source ran the same crawl, three times over, on a site
                # that asks for five seconds between requests.
                index_url, cats, ev_type = _index_for_source(source, k.INDEX_URLS)
                logger.info("%s: index %s", name, index_url)
                todo: List[Tuple[str, Any, Any]] = [
                    (url, cats, ev_type)
                    for url in k.list_detail_urls(index_url, hx)
                ]
                listed = len(todo)
                todo, next_cursor = _rotate_to_cursor(sdb, source, todo)

                for url, cats, ev_type in todo:
                    if _out_of_time(deadline, name, seen_pages):
                        break
                    seen_pages += 1
                    html = k.fetch(url, hx)
                    if not html:
                        failed += 1
                        continue
                    parsed = k.parse_detail(url, html)
                    if not parsed:
                        failed += 1
                        continue
                    verdict = content_filter.assess(
                        parsed.get("title"), parsed.get("desc"))
                    if verdict:
                        logger.warning(
                            "Refused %s event from %s (%r matched %s)",
                            verdict[0], source.get("name", "?"),
                            verdict[1], url[:120],
                        )
                        blocked += 1
                        continue
                    status = k.upsert_event(sdb, parsed, cats, ev_type, source["id"])
                    if status == "inserted":
                        inserted += 1
                    else:
                        updated += 1
                    # No sleep here. The pacing moved into
                    # crawler_utils.polite_get_sync, which waits the longer of
                    # our baseline and the site's own Crawl-delay; the constant
                    # this line used to read was deleted with it.
                _save_cursor(sdb, source, next_cursor, seen_pages, listed)
        finally:
            client.close()

        if not listed:
            # The index page gave us no link at all. That is a different thing
            # from "crawled it, found nothing", and both used to come out as
            # `no_events` with three zeroes — the same record for a working
            # crawl of an empty site and for an index page that cannot be read.
            # Raising says which one it was, and names the page.
            raise RuntimeError(f"no detail links found on the index page {index_url}")

        # `updated` goes in the skipped slot, the same place the sitemap
        # importer puts an event it already has. Leaving it out of the return
        # value entirely meant a refresh of known venues reported (0, 0, 0),
        # and `run_source` reads three zeroes as "this site has died". These
        # are always-open venues: after the first run every pass is an update,
        # so the source was on course to report itself dead forever.
        #
        # But the two are not the same thing, and the three-number return has
        # nowhere to keep them apart: 37 pages seen and 6 events stored can
        # mean 31 healthy refreshes or 31 pages that would not parse, and those
        # need opposite responses. So the split goes in the log, where a run
        # that looks wrong can be taken apart afterwards.
        _log_breakdown(source, listed, seen_pages, inserted, updated, failed, blocked)
        return inserted, failed + updated, blocked

    return await asyncio.to_thread(_run_sync)


IMPORTERS["kids_in_lux"] = _import_kids_in_lux


# --- visitluxembourg.com Discovery-Tours crawler -------------------------
async def _import_visit_luxembourg(source: Dict[str, Any], db) -> tuple[int, int, int]:
    import asyncio

    def _run_sync() -> tuple[int, int, int]:
        from crawlers import visit_luxembourg as v
        from pymongo import MongoClient

        # A short selection timeout: this runs inside a crawl thread with
        # a fetch budget, and pymongo's 30s default turns an unreachable
        # database into a stalled crawl rather than a quick, clear error.
        client = MongoClient(os.environ["MONGO_URL"],
                             serverSelectionTimeoutMS=SYNC_DB_TIMEOUT_MS)
        sdb    = client[os.environ["DB_NAME"]]
        inserted = updated = failed = blocked = 0
        deadline = _fetch_deadline()
        listed = 0
        try:
            with httpx.Client() as hx:
                urls = list(v.list_detail_urls(hx))
                listed = len(urls)
                for position, url in enumerate(urls):
                    if _out_of_time(
                        deadline, source.get("name", "visit-luxembourg"), position
                    ):
                        break
                    html = v.fetch(url, hx)
                    if not html:
                        failed += 1
                        continue
                    parsed = v.parse_detail(url, html)
                    if not parsed:
                        failed += 1
                        continue
                    verdict = content_filter.assess(
                        parsed.get("title"), parsed.get("desc"))
                    if verdict:
                        logger.warning(
                            "Refused %s event from %s (%r matched %s)",
                            verdict[0], source.get("name", "?"), verdict[1], url[:120],
                        )
                        blocked += 1
                        continue
                    status = v.upsert_event(sdb, parsed, source["id"])
                    if status == "inserted":
                        inserted += 1
                    else:
                        updated += 1
                    # See the note in the kids-in-lux importer: polite_get_sync
                    # owns the pacing now.
        finally:
            client.close()

        # Both as in the kids-in-lux importer above: an unreadable index page
        # says so instead of passing for an empty one, and `updated` is part
        # of the count rather than being dropped on the floor.
        if not listed:
            raise RuntimeError("no detail links found in the pages sitemap")
        _log_breakdown(source, listed, len(urls), inserted, updated, failed, blocked)
        return inserted, failed + updated, blocked

    return await asyncio.to_thread(_run_sync)


IMPORTERS["visit_luxembourg"] = _import_visit_luxembourg


# How many runs of nothing at all before it is worth saying out loud. The
# importer runs three times a day, so this is roughly a day of silence — long
# enough that a site being briefly down does not raise it, short enough that a
# commune which redesigned its calendar is noticed the next morning.
EMPTY_RUNS_BEFORE_WARNING = 3


async def run_source(source: Dict[str, Any], db) -> Dict[str, Any]:
    """Run a single source and persist the result on the source record."""
    kind = source.get("kind")
    importer = IMPORTERS.get(kind)
    started = _now_iso()
    if not importer:
        result = {
            "last_run_at": started,
            "last_status": "error",
            "last_error": f"Unknown source kind: {kind}",
            "last_imported_count": 0,
        }
    else:
        try:
            inserted, skipped, blocked = await importer(source, db)
            # inserted + skipped + blocked is what the page actually yielded:
            # skipped counts events that were read and then set aside, usually
            # for being in the past, and blocked counts the ones content_filter
            # refused. Zero of all three means nothing was parsed at all, which
            # is what a redesigned website looks like from here — and under a
            # plain "ok" it looks identical to a quiet week.
            seen = inserted + skipped + blocked
            empty_runs = 0 if seen else int(source.get("empty_runs") or 0) + 1
            result = {
                "last_run_at": started,
                "last_status": "ok" if seen else "no_events",
                "last_error": None,
                "last_imported_count": inserted,
                "last_skipped_count": skipped,
                "last_blocked_count": blocked,
                "last_seen_count": seen,
                "empty_runs": empty_runs,
            }
            if blocked:
                # Visible on the source, not just in the log. A filter whose
                # work nobody can see is a filter nobody can correct — and the
                # cost of a wrong rule here is a village festival that quietly
                # stops appearing.
                #
                # "refused" and not "refused as not family-safe": _build_event_doc
                # returns None for two different reasons, and this count cannot
                # tell them apart. It said the wrong one for a while — two
                # municipal news archives were reported as unsafe for families.
                # Each refusal logs its own reason as it happens.
                logger.warning(
                    "Source %s: %d event(s) refused (see the lines above for why)",
                    source.get("name"), blocked,
                )
            if empty_runs >= EMPTY_RUNS_BEFORE_WARNING:
                logger.warning(
                    "Source %s has parsed nothing %d runs running — check the page",
                    source.get("name"), empty_runs,
                )
        except RobotsBlocked as rb:
            # Two different outcomes, and for a week they shared one label.
            # "blocked_by_robots" reads as "the site refused us"; a robots.txt
            # that timed out means we never got to ask. Not crawling is right
            # either way — what differs is what a person should do next, and
            # the status is the only place that can say it.
            if rb.unreadable:
                logger.warning(
                    "Source %s: robots.txt could not be read, not crawled: %s",
                    source.get("name"), rb,
                )
            else:
                logger.warning("Source %s blocked by robots.txt: %s", source.get("name"), rb)
            result = {
                "last_run_at": started,
                "last_status": "robots_unreadable" if rb.unreadable else "blocked_by_robots",
                "last_error": str(rb)[:300],
                "last_imported_count": 0,
            }
        except Exception as exc:
            logger.exception("Importer %s failed", source.get("name"))
            result = {
                "last_run_at": started,
                "last_status": "error",
                # The chain, not just the wrapper. `last_error` is usually the
                # only thing anyone sees about a failed source, and a line
                # reading "ConnectError" says nothing about what to fix.
                "last_error": describe_exception(exc)[:300],
                "last_imported_count": 0,
            }

    await db.sources.update_one({"id": source["id"]}, {"$set": result})
    return result


async def run_all_active(db) -> List[Dict[str, Any]]:
    """Crawl every active source, a few at a time.

    These runs are almost entirely network wait, so running them one after
    another made a full pass take as long as the sum of every feed. Concurrency
    is capped so we stay polite to the sites we crawl, and each source gets its
    own timeout so one unresponsive host can't stall the whole pass.
    """
    cursor = db.sources.find({"active": True}, {"_id": 0})
    sources = await cursor.to_list(length=100)
    semaphore = asyncio.Semaphore(MAX_CONCURRENT_SOURCES)

    async def _run_one(s: Dict[str, Any]) -> Dict[str, Any]:
        async with semaphore:
            try:
                result = await asyncio.wait_for(
                    run_source(s, db), timeout=SOURCE_TIMEOUT_SECONDS
                )
            except asyncio.TimeoutError:
                logger.warning("Importer %s timed out", s.get("name"))
                result = {
                    "last_run_at": _now_iso(),
                    "last_status": "error",
                    "last_error": f"Timed out after {SOURCE_TIMEOUT_SECONDS}s",
                    "last_imported_count": 0,
                }
                await db.sources.update_one({"id": s["id"]}, {"$set": result})
            return {"source": s["id"], "name": s.get("name"), **result}

    return list(await asyncio.gather(*(_run_one(s) for s in sources)))
