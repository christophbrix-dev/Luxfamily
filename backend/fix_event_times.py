#!/usr/bin/env python3
"""Correct the start times that are stored wrong, and fill in the missing ones.

The importer reads the visible time now, but a stored event is never
overwritten, so a crawl will not fix the ones already here.

    python3 fix_event_times.py            # look, show, and write down a plan
    python3 fix_event_times.py --write    # apply exactly that plan

For events that are not over yet:

  - an all-day event stored as "00:00 - 23:59" loses the time it never had;
  - a time written in the event's own title is used ("| 22.12.2026 19:30");
  - an event from a site running Modern Events Calendar gets the time its own
    page shows. That page is fetched again, politely and through robots.txt.

The first run changes nothing in the database. It leaves its findings in
fix_event_times.plan.json, and --write applies that file instead of asking
every commune's server a second time — so what is written is what was shown.
A plan older than a day is refused, and an event that changed since is skipped.

The old values are kept in `time_before_visible` and `end_date_before_visible`.
Nothing is deleted.
"""
from __future__ import annotations

import argparse
import asyncio
import json
import logging
import re
import time
from collections import Counter, defaultdict
from datetime import date, timedelta
from pathlib import Path
from urllib.parse import urlparse

from pymongo import MongoClient

from crawler_utils import describe_exception, polite_get
from db_config import mongo_settings
from event_times import time_in_title, uses_mec, visible_time

logging.basicConfig(level=logging.WARNING, format="%(message)s")
log = logging.getLogger("fix_times")
log.setLevel(logging.INFO)

PLAN = Path(__file__).with_name("fix_event_times.plan.json")
PLAN_MAX_AGE_SECONDS = 24 * 3600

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


def title_repair(doc: dict) -> dict | None:
    """A missing time that the title has been saying all along."""
    if doc.get("time"):
        return None
    title = doc.get("title") or {}
    found = time_in_title(title.get("de") or title.get("en") or "", doc["start_date"])
    return {"time": found} if found else None


async def repairs_for_host(docs: list[dict]) -> tuple[list[tuple[dict, dict]], Counter]:
    """Read each event's page. Stops after the first on any other calendar."""
    changes, tally = [], Counter()
    pages: dict[str, list[dict]] = defaultdict(list)
    for doc in docs:
        pages[doc["external_id"]].append(doc)
    for url, entries in pages.items():
        try:
            html = (await polite_get(url, timeout=30)).text
        except Exception as exc:
            log.info("  nicht lesbar: %s (%s)", url, describe_exception(exc))
            tally["unread"] += len(entries)
            continue
        if not uses_mec(html):
            break
        shown = visible_time(html)
        for doc in entries:
            if not shown and not doc.get("time"):
                tally["silent"] += 1
            elif shown is not None and shown != doc.get("time"):
                changes.append((doc, {"time": shown}))
    return changes, tally


async def collect(docs: list[dict]) -> tuple[list[tuple[dict, dict]], Counter]:
    changes, hosts, tally = [], defaultdict(list), Counter()
    for doc in docs:
        change = all_day_repair(doc) or title_repair(doc)
        if change:
            changes.append((doc, change))
        elif str(doc.get("external_id")).startswith("http"):
            hosts[urlparse(doc["external_id"]).netloc].append(doc)
    # Hosts side by side, pages of one host one after the other.
    for found, counted in await asyncio.gather(*(repairs_for_host(d) for d in hosts.values())):
        changes.extend(found)
        tally += counted
    return changes, tally


def apply_plan(db, plan: list[dict]) -> tuple[int, int]:
    """Write the plan. Returns (changed, skipped because the event moved on)."""
    changed = 0
    for item in plan:
        doc = db.events.find_one({"id": item["id"]})
        if doc is None or any(doc.get(f) != old for f, old in item["old"].items()):
            continue
        # The first original is the one worth keeping.
        keep = {f"{f}_before_visible": old for f, old in item["old"].items()
                if f in doc and f"{f}_before_visible" not in doc}
        db.events.update_one({"_id": doc["_id"]}, {"$set": {**item["new"], **keep}})
        changed += 1
    return changed, len(plan) - changed


def main() -> int:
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
    }, {"id": 1, "title": 1, "time": 1, "start_date": 1, "end_date": 1,
        "external_id": 1, "source_name": 1}))

    changes, tally = asyncio.run(collect(docs))
    changes.sort(key=lambda c: (c[0]["source_name"], c[0]["start_date"]))
    for doc, change in changes:
        log.info("%s  %-42s %s → %s%s  [%s]", doc["start_date"],
                 str((doc.get("title") or {}).get("de"))[:42], doc.get("time") or "—",
                 change["time"] or "keine Uhrzeit",
                 f", bis {change['end_date']}" if "end_date" in change else "",
                 doc["source_name"])
    PLAN.write_text(json.dumps([
        {"id": doc["id"], "old": {f: doc.get(f) for f in change}, "new": change}
        for doc, change in changes
    ], ensure_ascii=False, indent=1))

    log.info("")
    filled = sum(1 for doc, _ in changes if not doc.get("time"))
    log.info("%d Uhrzeiten würden ergänzt, %d korrigiert. Zum Anwenden: --write",
             filled, len(changes) - filled)
    log.info("%d Event(s) ohne Uhrzeit auf ihrer Seite — bleiben, wie sie sind.", tally["silent"])
    if tally["unread"]:
        log.info("%d Event(s) mit nicht lesbarer Seite — unberührt.", tally["unread"])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
