#!/usr/bin/env python3
"""Give the stored events the hall and the street their pages name.

The importer keeps both now, but a stored event is never overwritten, so a
crawl will not fix the ones already here.

    PYTHONPATH=. python3 fix_event_places.py            # look, and write a plan
    PYTHONPATH=. python3 fix_event_places.py --write    # apply exactly that plan

For events that are not over yet:

  - the name and address of the venue, from the event's own page — only for
    sites running Modern Events Calendar, and only when not stored already, so
    running this twice does not ask a commune's server twice;
  - the point on the map, from that address;
  - a point that was never true. "Mamer" had matched "Mamerlach", a forest near
    Mersch, and was stored as an exact address.

Safe to run while the address service is down: the names go in, the points stay
as they are, and the next run needs only the service.

Old values are kept in `lat_before_visible` and its neighbours, as
fix_event_times does. Nothing is deleted.
"""
from __future__ import annotations

import argparse
import asyncio
import json
import logging
import time
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path
from typing import Awaitable, Callable, Dict, List, Optional
from urllib.parse import urlparse

from pymongo import MongoClient

from crawler_utils import describe_exception, polite_get
from db_config import mongo_settings
from event_places import Venue, declared_venue
from event_times import uses_mec
from fix_event_times import PLAN_MAX_AGE_SECONDS, apply_plan
from geo import haversine_km
from geocode_events import clean_town, commune_centre, resolve, resolve_venue, venue_village
from geocoders import DEFAULT_COUNTRY, geocoder_for
from importers import _extract_jsonld_events
from town_names import is_commune

logging.basicConfig(level=logging.WARNING, format="%(message)s")
log = logging.getLogger("fix_places")
log.setLevel(logging.INFO)

PLAN = Path(__file__).with_name("fix_event_places.plan.json")
# Closer than this is the same door, measured twice.
SAME_POINT_KM = 0.02

Reader = Callable[[str], Awaitable[str]]


async def _read(url: str) -> str:
    return (await polite_get(url, timeout=30)).text


def venue_on_page(html: str, url: str) -> Venue:
    events = _extract_jsonld_events(html, base_url=url)
    return declared_venue(events[0].get("location")) if events else Venue()


async def venues_for_host(urls: List[str], read: Reader, tally: Counter) -> Dict[str, Venue]:
    """One host's pages, one after the other. Stops at any other calendar."""
    found: Dict[str, Venue] = {}
    for url in urls:
        try:
            html = await read(url)
        except Exception as exc:
            log.info("  nicht lesbar: %s (%s)", url, describe_exception(exc))
            tally["unread"] += 1
            continue
        if not uses_mec(html):
            break
        found[url] = venue_on_page(html, url)
    return found


async def collect_venues(docs: List[dict], read: Reader, tally: Counter) -> Dict[str, Venue]:
    hosts: Dict[str, Dict[str, None]] = defaultdict(dict)
    for doc in docs:
        url = str(doc.get("external_id") or "")
        if url.startswith("http") and not (doc.get("venue") or doc.get("venue_address")):
            hosts[urlparse(url).netloc][url] = None
    found: Dict[str, Venue] = {}
    for part in await asyncio.gather(*(venues_for_host(list(u), read, tally) for u in hosts.values())):
        found.update(part)
    return found


def never_was_exact(doc: dict) -> bool:
    """A commune's name matched some place on our map and passed for an address."""
    return (doc.get("geocode_source") == "places" and doc.get("geocode_precision") == "address"
            and is_commune(clean_town(doc)))


def point_change(db, doc: dict, cache: dict) -> Optional[dict]:
    geocoder = geocoder_for((doc.get("country") or DEFAULT_COUNTRY).upper())
    # Once it is down, every further question costs a full timeout.
    down = bool(geocoder and geocoder.unreachable)
    hit = None if down else resolve_venue(db, doc, cache)
    if hit is None and never_was_exact(doc):
        hit = commune_centre(db, clean_town(doc)) if down else resolve(
            db, {**doc, "venue": "", "venue_address": ""}, cache)
    if hit is None and doc.get("geocode_precision") not in ("address", "street"):
        # Never in place of a door that was found before.
        hit = venue_village(doc)
    if hit is None:
        return None
    if (hit.precision == doc.get("geocode_precision")
            and haversine_km(hit.lat, hit.lng, doc["lat"], doc["lng"]) < SAME_POINT_KM):
        return None
    return {"lat": hit.lat, "lng": hit.lng,
            "geocode_precision": hit.precision, "geocode_source": hit.source}


def build_plan(db, docs: List[dict], venues: Dict[str, Venue], tally: Counter) -> List[tuple]:
    changes, cache = [], {}
    for doc in docs:
        venue = venues.get(str(doc.get("external_id")))
        new = {}
        if venue and any(venue):
            new = {"venue": venue.name, "venue_address": venue.address}
            tally["named"] += 1
        point = point_change(db, {**doc, **new}, cache)
        if point:
            new.update(point)
            tally["moved"] += 1
        if new:
            changes.append((doc, new))
    return changes


def show(doc: dict, new: dict) -> str:
    where = " · ".join(filter(None, (new.get("venue", doc.get("venue")),
                                     new.get("venue_address", doc.get("venue_address")))))
    text = f"{doc['start_date']}  {str((doc.get('title') or {}).get('de'))[:34]:34} {doc['town']}: {where or '—'}"
    if "lat" in new:
        km = haversine_km(new["lat"], new["lng"], doc["lat"], doc["lng"])
        text += f"  → {new['geocode_precision']}, {km:.1f} km weiter ({new['lat']:.5f}, {new['lng']:.5f})"
    return text


def main(read: Reader = _read) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--write", action="store_true", help="apply the plan")
    args = parser.parse_args()

    url, name = mongo_settings()
    db = MongoClient(url)[name]

    if args.write:
        if not PLAN.exists() or time.time() - PLAN.stat().st_mtime > PLAN_MAX_AGE_SECONDS:
            log.info("Kein aktueller Plan. Erst ohne --write laufen lassen.")
            return 1
        changed, skipped = apply_plan(db, json.loads(PLAN.read_text()))
        log.info("%d Event(s) geändert.", changed)
        if skipped:
            log.info("%d übersprungen: seit dem Plan verändert oder verschwunden.", skipped)
        PLAN.unlink()
        return 0

    today = date.today().isoformat()
    docs = list(db.events.find({
        "published": True,
        "$or": [{"start_date": {"$gte": today}}, {"end_date": {"$gte": today}}],
    }))
    tally: Counter = Counter()
    venues = asyncio.run(collect_venues(docs, read, tally))
    changes = build_plan(db, docs, venues, tally)
    changes.sort(key=lambda c: (c[0]["town"], c[0]["start_date"]))
    for doc, new in changes:
        log.info("%s", show(doc, new))
    PLAN.write_text(json.dumps([
        {"id": doc["id"], "old": {f: doc.get(f) for f in new}, "new": new}
        for doc, new in changes
    ], ensure_ascii=False, indent=1))

    log.info("")
    log.info("%d Event(s) bekämen den Namen ihres Ortes, %d einen besseren Punkt. "
             "Zum Anwenden: --write", tally["named"], tally["moved"])
    if tally["unread"]:
        log.info("%d Seite(n) nicht lesbar — unberührt.", tally["unread"])
    if any(g.unreachable for g in [geocoder_for()] if g):
        log.info("Der Adressdienst antwortet nicht. Später noch einmal laufen lassen.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
