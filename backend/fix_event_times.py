#!/usr/bin/env python3
"""Correct the start times that are already stored wrong.

The importer reads the visible time now, but a stored event is never
overwritten, so a crawl will not fix the ones already here.

    python3 fix_event_times.py            # show what would change
    python3 fix_event_times.py --write    # change it

Two repairs, for events that are not over yet:

  - an all-day event stored as "00:00 - 23:59" loses the time it never had;
  - an event from a site running Modern Events Calendar gets the time its own
    page shows. That page is fetched again, politely and through robots.txt.

Dry run by default. The old values are kept in `time_before_visible` and
`end_date_before_visible`. Nothing is deleted, and an event whose page cannot
be read is left alone and counted.
"""
from __future__ import annotations

import argparse
import asyncio
import logging
import re
from collections import defaultdict
from datetime import date, timedelta
from urllib.parse import urlparse

from pymongo import MongoClient

from crawler_utils import describe_exception, polite_get
from db_config import mongo_settings
from event_times import uses_mec, visible_time

logging.basicConfig(level=logging.WARNING, format="%(message)s")
log = logging.getLogger("fix_times")
log.setLevel(logging.INFO)

_SPAN = re.compile(r"^(\d\d):(\d\d) - (\d\d):(\d\d)$")
_MINUTES = 24 * 60


def all_day_repair(doc: dict) -> dict | None:
    """The change for a stored all-day event, or None when it is not one."""
    match = _SPAN.match(doc.get("time") or "")
    if not match:
        return None
    h1, m1, h2, m2 = map(int, match.groups())
    begins, ends = h1 * 60 + m1, h2 * 60 + m2
    if (ends - begins) % _MINUTES < _MINUTES - 1:
        return None
    change = {"time": ""}
    # 02:00 to 01:59 the next day is one day, shifted. Its last day is not real.
    if begins and doc.get("end_date") and doc["end_date"] > doc["start_date"]:
        last = date.fromisoformat(doc["end_date"]) - timedelta(days=1)
        change["end_date"] = last.isoformat()
    return change


async def repairs_for_host(docs: list[dict]) -> tuple[list[tuple[dict, dict]], int]:
    """Read each event's page. Stops after the first on any other calendar."""
    changes, unread = [], 0
    for doc in docs:
        try:
            html = (await polite_get(doc["external_id"], timeout=30)).text
        except Exception as exc:
            log.info("  nicht lesbar: %s (%s)", doc["external_id"], describe_exception(exc))
            unread += 1
            continue
        if not uses_mec(html):
            break
        shown = visible_time(html)
        if shown is None:
            unread += 1
        elif shown != doc["time"]:
            changes.append((doc, {"time": shown}))
    return changes, unread


async def collect(docs: list[dict]) -> tuple[list[tuple[dict, dict]], int]:
    changes, hosts = [], defaultdict(list)
    for doc in docs:
        change = all_day_repair(doc)
        if change:
            changes.append((doc, change))
        elif str(doc.get("external_id")).startswith("http"):
            hosts[urlparse(doc["external_id"]).netloc].append(doc)
    # Hosts side by side, pages of one host one after the other.
    results = await asyncio.gather(*(repairs_for_host(d) for d in hosts.values()))
    for found, _ in results:
        changes.extend(found)
    return changes, sum(n for _, n in results)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--write", action="store_true", help="apply the changes")
    args = parser.parse_args()

    url, name = mongo_settings()
    db = MongoClient(url)[name]
    today = date.today().isoformat()
    docs = list(db.events.find({
        "time": {"$nin": ["", None]},
        "$or": [{"start_date": {"$gte": today}}, {"end_date": {"$gte": today}}],
    }, {"id": 1, "title": 1, "time": 1, "start_date": 1, "end_date": 1,
        "external_id": 1, "source_name": 1}))

    changes, unread = asyncio.run(collect(docs))
    for doc, change in sorted(changes, key=lambda c: (c[0]["source_name"], c[0]["start_date"])):
        log.info("%s  %-42s %s → %s%s  [%s]", doc["start_date"],
                 str((doc.get("title") or {}).get("de"))[:42], doc["time"],
                 change["time"] or "keine Uhrzeit",
                 f", bis {change['end_date']}" if "end_date" in change else "",
                 doc["source_name"])
        if args.write:
            keep = {f"{field}_before_visible": doc.get(field) for field in change}
            db.events.update_one({"_id": doc["_id"]}, {"$set": {**change, **keep}})

    log.info("")
    log.info("%d von %d Events mit Uhrzeit %s.", len(changes), len(docs),
             "korrigiert" if args.write else "würden korrigiert. Zum Anwenden: --write")
    if unread:
        log.info("%d Seite(n) nicht lesbar — unberührt gelassen.", unread)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
