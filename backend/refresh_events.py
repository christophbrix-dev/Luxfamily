#!/usr/bin/env python3
"""Look again at events we already hold: moved, changed, called off, gone.

An event used to be read once. Rockhal moved a concert to 16:30 after we had
imported it, and the app went on saying 04:00. A cancellation would never have
reached anybody.

    PYTHONPATH=. python3 refresh_events.py            # look, and write a plan
    PYTHONPATH=. python3 refresh_events.py --write    # apply exactly that plan

`refresh_due` is the same thing for the scheduled run: a limited number of
pages, the soonest events first and most often.

Only a clear statement changes anything. A page we cannot read, one listing
several events, or one that no longer mentions a time leaves the event as it
is. Every change is kept in the event's `changes`, with the old value.
"""
from __future__ import annotations

import argparse
import asyncio
import json
import logging
import re
import time
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Awaitable, Callable, Dict, List, NamedTuple, Optional, Tuple
from urllib.parse import urlparse

import httpx

from crawler_utils import describe_exception, polite_get
from event_places import fold
from event_times import declared_times, time_in_title, uses_mec, visible_time
from importers import _extract_jsonld_events, _extract_open_graph_event, _to_iso_date
from duplicates import says_sold_out, without_sold_out
from page_facts import facts_to_store, stated_facts
from page_times import time_on_page

logger = logging.getLogger("lux-backend.refresh")

PLAN = Path(__file__).with_name("refresh_events.plan.json")
PLAN_MAX_AGE_SECONDS = 24 * 3600

# How many pages one scheduled run may ask for. Three runs a day at this size
# see every event of the next two weeks every other day.
PAGES_PER_RUN = 60
# A page that is missing once may be a site being rebuilt.
GONE_AFTER = timedelta(days=1)

_CALLED_OFF = re.compile(
    r"\b(annul[ée]e?s?|abgesagt|entfällt|ofgesot|cancel+ed)\b", re.IGNORECASE)
_PUT_OFF = re.compile(r"\b(report[ée]e?s?|verschoben|verluecht|postponed)\b", re.IGNORECASE)

Reader = Callable[[str], Awaitable[str]]


class Facts(NamedTuple):
    start_date: str
    end_date: Optional[str]
    time: str
    status: str
    declared: bool    # said in JSON-LD, not read out of a page's preview text
    name: str = ""    # as it stands there now


def _first(value: Any) -> str:
    if isinstance(value, list):
        value = value[0] if value else ""
    return value if isinstance(value, str) else ""


def status_of(event: Dict[str, Any]) -> str:
    declared = _first(event.get("eventStatus")).rsplit("/", 1)[-1]
    title = _first(event.get("name"))
    if declared == "EventCancelled" or _CALLED_OFF.search(title):
        return "cancelled"
    if declared == "EventPostponed" or _PUT_OFF.search(title):
        return "postponed"
    return ""


def facts_on_page(html: str, url: str, title: str, known_day: str = "") -> Optional[Facts]:
    """What the page says about this event, or None when that is not clear."""
    events = _extract_jsonld_events(html, base_url=url)
    declared = bool(events)
    if not events:
        preview = _extract_open_graph_event(html, page_url=url)
        events = [preview] if preview else []
    if len(events) > 1:
        same = [e for e in events if fold(_first(e.get("name"))) == fold(title)]
        # The same event printed twice is one statement.
        events = same if len({(str(e.get("startDate")), str(e.get("endDate"))) for e in same}) == 1 else []
    if not events:
        return None
    event = events[0]
    start = _to_iso_date(event.get("startDate"))
    # Without a declaration the day is a guess, and Mudam reuses addresses that
    # end in "24-jul-2026". A page printing our day with a time settles it.
    if not declared and known_day and time_on_page(html, known_day):
        start = known_day
    if not start:
        return None
    clock, last_day = declared_times(event.get("startDate"), event.get("endDate"))
    end = max(last_day.isoformat(), start) if last_day else _to_iso_date(event.get("endDate"))
    if uses_mec(html):
        shown = visible_time(html)
        clock = clock if shown is None else shown
    clock = clock or time_in_title(_first(event.get("name")), start) or time_on_page(html, start)
    name = _first(event.get("name")).strip()
    return Facts(start, end, clock, status_of(event), declared, name)


def seats_in_title(stored: Dict[str, str], now: str) -> Optional[Dict[str, str]]:
    """The stored title with or without "sold out", as the page has it now. None
    when nothing changed, or when the page is called something else by now."""
    was, full = any(says_sold_out(t) for t in stored.values()), says_sold_out(now)
    if was == full or fold(without_sold_out(now)) not in {fold(without_sold_out(t)) for t in stored.values()}:
        return None
    mark = {"de": "ausgebucht", "fr": "complet", "en": "fully booked"}
    return {lang: f"{without_sold_out(t)} ({mark.get(lang, 'ausgebucht')})" if full else without_sold_out(t) for lang, t in stored.items()}


def difference(doc: Dict[str, Any], facts: Facts, today: str, alone: bool) -> Dict[str, Any]:
    """The fields to change. `alone`: no other event of ours shares this page."""
    new: Dict[str, Any] = {}
    if facts.status != (doc.get("status") or ""):
        new["status"] = facts.status
    if facts.start_date != doc["start_date"]:
        # A weekly event has one page and shows its next date there, and a page
        # that names a past day is talking about last year. Neither is a move.
        if not (alone and facts.declared and facts.start_date >= today):
            return new
        new["start_date"] = facts.start_date
    title = seats_in_title(doc.get("title") or {}, facts.name) if alone and facts.name else None
    # Taken away only where it came from here. A house may write "sold out" into
    # its calendar and leave the name in the page's data as it was.
    if title and (says_sold_out(facts.name) or doc.get("seats_read")):
        new.update(title=title, seats_read=says_sold_out(facts.name))
    if facts.time and facts.time != (doc.get("time") or ""):
        new["time"] = facts.time
    if facts.declared and facts.end_date and facts.end_date != doc.get("end_date"):
        # "No end" and "ends the same day" are the same statement.
        if doc.get("end_date") or facts.end_date != facts.start_date:
            new["end_date"] = facts.end_date
    elif "start_date" in new and (doc.get("end_date") or "") < facts.start_date:
        new["end_date"] = facts.end_date
    return new


def _is_missing(exc: Exception) -> bool:
    # Mudam's retired addresses send the visitor round in circles.
    if isinstance(exc, httpx.TooManyRedirects):
        return True
    return isinstance(exc, httpx.HTTPStatusError) and exc.response.status_code in (404, 410)


def gone(doc: Dict[str, Any], now: datetime) -> Dict[str, Any]:
    """The page answers 404. Believed only when it still does a day later."""
    since = doc.get("page_gone_since")
    if not since:
        return {"page_gone_since": now.isoformat()}
    if now - datetime.fromisoformat(since) >= GONE_AFTER and doc.get("status") != "gone":
        return {"status": "gone"}
    return {}


def believable(seen: List[Tuple[Dict[str, Any], Dict[str, Any]]], host: str
               ) -> List[Tuple[Dict[str, Any], Dict[str, Any]]]:
    """Distrust a site where most events moved or vanished at once.

    That is a new website, not a cancelled season. Without this, a commune
    changing its addresses would empty its own calendar in our app.
    """
    def drastic(new: Dict[str, Any]) -> bool:
        return "start_date" in new or new.get("status") == "gone"

    hit = sum(drastic(new) for _, new in seen)
    if hit < 3 or hit * 2 <= len(seen):
        return seen
    logger.warning("%s: %d of %d events moved or vanished at once, left as they are", host, hit, len(seen))
    return [(doc, {} if drastic(new) else new) for doc, new in seen]


async def _read(url: str) -> str:
    return (await polite_get(url, timeout=30)).text


async def look_again(docs: List[Dict[str, Any]], read: Reader, now: datetime,
                     tally: Counter) -> List[Tuple[Dict[str, Any], Dict[str, Any]]]:
    """(event, changes) for every event whose page answered — changes may be empty."""
    today = now.date().isoformat()
    hosts: Dict[str, Dict[str, List[Dict[str, Any]]]] = defaultdict(lambda: defaultdict(list))
    for doc in docs:
        url = str(doc.get("external_id") or "")
        if url.startswith("http"):
            hosts[urlparse(url).netloc][url].append(doc)

    async def one_host(host: str, pages: Dict[str, List[Dict[str, Any]]]):
        seen = []
        for url, sharing in pages.items():
            try:
                html = await read(url)
            except Exception as exc:
                if _is_missing(exc):
                    tally["missing"] += len(sharing)
                    seen += [(doc, gone(doc, now)) for doc in sharing]
                else:
                    tally["unread"] += len(sharing)
                    logger.info("not readable: %s (%s)", url, describe_exception(exc))
                continue
            days = {doc["start_date"] for doc in sharing}
            for doc in sharing:
                title = (doc.get("title") or {}).get("de") or ""
                facts = facts_on_page(html, url, title, doc["start_date"])
                new = difference(doc, facts, today, len(days) == 1) if facts else {}
                if facts and len(sharing) == 1:
                    new.update(facts_to_store(doc, stated_facts(html)))
                tally["read" if facts else "unclear"] += 1
                if doc.get("page_gone_since"):
                    new["page_gone_since"] = None
                    if doc.get("status") == "gone":
                        new.setdefault("status", "")
                seen.append((doc, new))
        return believable(seen, host)

    parts = await asyncio.gather(*(one_host(h, p) for h, p in hosts.items()))
    return [pair for part in parts for pair in part]


def update_for(doc: Dict[str, Any], new: Dict[str, Any], now: datetime) -> Dict[str, Any]:
    """The Mongo update: new values, and what they replaced."""
    update: Dict[str, Any] = {"$set": {**new, "checked_at": now.isoformat()}}
    history = [{"at": now.isoformat(), "field": f, "old": doc.get(f), "new": v}
               for f, v in new.items() if f != "page_gone_since"]
    if history:
        update["$set"]["updated_at"] = now.isoformat()
        update["$push"] = {"changes": {"$each": history}}
    return update


def due(doc: Dict[str, Any], now: datetime) -> bool:
    """Tomorrow's event is checked daily, one in spring every two weeks."""
    checked = doc.get("checked_at")
    if not checked:
        return True
    days = (date.fromisoformat(doc["start_date"]) - now.date()).days
    pause = timedelta(hours=20) if days <= 3 else timedelta(days=2) if days <= 14 else timedelta(days=14)
    return now - datetime.fromisoformat(checked) >= pause


FIELDS = {f: 1 for f in ("id", "title", "start_date", "end_date", "time", "status", "external_id",
                         "source_name", "checked_at", "page_gone_since", "age_source", "price_source", "age_min", "age_max", "price_adult", "price_child", "price_free", "price_label", "seats_read", "sign_up_url")}


def _current(today: str) -> Dict[str, Any]:
    # Not the Eltereforen: their importer reads the weeks ahead and corrects them.
    return {"published": True, "external_id": {"$not": re.compile(r"^https://eltereforum\.lu/")}, "$or": [{"start_date": {"$gte": today}}, {"end_date": {"$gte": today}}]}


async def refresh_due(db, read: Reader = _read, limit: int = PAGES_PER_RUN) -> Counter:
    """The scheduled pass. `db` is the async driver."""
    # The first pass over the whole list is looked at by a person (--write).
    # Until that has happened, the scheduled run changes nothing.
    if not await db.events.find_one({"checked_at": {"$exists": True}}):
        return Counter()
    now = datetime.now(timezone.utc)
    docs = await db.events.find(_current(now.date().isoformat()), FIELDS).sort(
        [("start_date", 1), ("id", 1)]).to_list(length=None)
    pages: Dict[str, None] = {}
    for doc in docs:
        url = str(doc.get("external_id") or "")
        if len(pages) < limit and url.startswith("http") and due(doc, now):
            pages[url] = None
    tally: Counter = Counter()
    for doc, new in await look_again([d for d in docs if d.get("external_id") in pages], read, now, tally):
        if any(f != "page_gone_since" for f in new):
            tally["changed"] += 1
            logger.info("Changed at the source: %s %s", doc.get("id"), new)
        await db.events.update_one({"_id": doc["_id"]}, update_for(doc, new, now))
    return tally


def _show(doc: Dict[str, Any], new: Dict[str, Any]) -> str:
    what = ", ".join(f"{f}: {doc.get(f) or '—'} → {v or '—'}" for f, v in new.items())
    return f"{doc['start_date']}  {str((doc.get('title') or {}).get('de'))[:44]:44} {what}  [{doc.get('source_name')}]"


def main(read: Reader = _read) -> int:
    from pymongo import MongoClient

    from db_config import mongo_settings

    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--write", action="store_true", help="apply the plan")
    args = parser.parse_args()
    url, name = mongo_settings()
    db = MongoClient(url)[name]
    now = datetime.now(timezone.utc)

    if args.write:
        if not PLAN.exists() or time.time() - PLAN.stat().st_mtime > PLAN_MAX_AGE_SECONDS:
            print("Kein aktueller Plan. Erst ohne --write laufen lassen.")
            return 1
        changed = skipped = 0
        for item in json.loads(PLAN.read_text()):
            doc = db.events.find_one({"id": item["id"]})
            if doc is None or any((doc.get(f) or None) != (old or None) for f, old in item["old"].items()):
                skipped += 1
                continue
            db.events.update_one({"_id": doc["_id"]}, update_for(doc, item["new"], now))
            changed += bool(item["new"])
        print(f"{changed} Event(s) geändert, {skipped} übersprungen.")
        PLAN.unlink()
        return 0

    tally: Counter = Counter()
    docs = list(db.events.find(_current(now.date().isoformat()), FIELDS))
    seen = asyncio.run(look_again(docs, read, now, tally))
    for doc, new in sorted(seen, key=lambda pair: (pair[0]["source_name"], pair[0]["start_date"])):
        if new:
            print(_show(doc, new))
    PLAN.write_text(json.dumps([
        {"id": doc["id"], "old": {f: doc.get(f) for f in new}, "new": new} for doc, new in seen
    ], ensure_ascii=False, indent=1))
    print(f"\n{sum(1 for _, new in seen if new)} von {len(seen)} geprüften Events haben sich geändert. {dict(tally)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
