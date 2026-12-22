#!/usr/bin/env python3
"""Sort the events we already hold into the categories they belong to.

The importer categorises what arrives; an event stored earlier keeps what it
was given then. In December 2026 that was "Culture" for 633 of 718.

    PYTHONPATH=. python3 fix_categories.py            # look, and write a plan
    PYTHONPATH=. python3 fix_categories.py --write    # apply exactly that plan

For every event that is not over: its page is read for what the organiser
calls it (page_kind.py), and categorise() decides. The kind is stored, so the
next time nobody has to be asked. Sources whose default was a guess that every
one of their events then carried get an honest one.

The old categories are kept in `category_before`. A plan older than a day is
refused, and an event whose categories changed since is skipped.
"""
from __future__ import annotations

import argparse
import asyncio
import json
import time
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path
from typing import Any, Awaitable, Callable, Dict, List, Tuple
from urllib.parse import urlparse

from categorise import CATEGORIES, categorise
from crawler_utils import polite_get
from page_kind import stated_kind

PLAN = Path(__file__).with_name("fix_categories.plan.json")
PLAN_MAX_AGE_SECONDS = 24 * 3600
NEUTRAL = ["Culture"]

# A hall that publishes nothing but concerts, and a place that runs courses.
HOUSES = {"rockhal": ["Music"], "philharmonie luxembourg": ["Music"], "geo-expo": ["Workshops"]}
# Placeholders: somebody had to put something.
GUESSES = (["Culture", "Festivals"], ["Culture", "Workshops"], ["Culture"])

Reader = Callable[[str], Awaitable[str]]


def source_default(name: str, current: List[str]) -> List[str]:
    """What a source should fall back to; a considered choice is left alone."""
    if current not in GUESSES:
        return current
    for prefix, default in HOUSES.items():
        if name.lower().startswith(prefix):
            return default
    return NEUTRAL


async def _read(url: str) -> str:
    return (await polite_get(url, timeout=30)).text


async def kinds(docs: List[Dict[str, Any]], read: Reader, tally: Counter) -> Dict[str, str]:
    """{page: what it calls the event}. One host after the other's page."""
    hosts: Dict[str, List[str]] = defaultdict(list)
    for url in dict.fromkeys(str(d.get("external_id") or "") for d in docs if not d.get("kind")):
        if url.startswith("http"):
            hosts[urlparse(url).netloc].append(url)
    found: Dict[str, str] = {}

    async def one_host(urls: List[str]) -> None:
        for url in urls:
            try:
                found[url] = stated_kind(await read(url))
            except Exception:
                tally["unread"] += 1

    await asyncio.gather(*(one_host(u) for u in hosts.values()))
    return found


def _text(doc: Dict[str, Any], field: str) -> str:
    value = doc.get(field) or ""
    return value.get("de") or value.get("en") or "" if isinstance(value, dict) else value


def changes(docs: List[Dict[str, Any]], defaults: Dict[str, List[str]],
            pages: Dict[str, str]) -> List[Tuple[Dict[str, Any], Dict[str, Any]]]:
    out = []
    for doc in docs:
        kind = doc.get("kind") or pages.get(str(doc.get("external_id")), "")
        new = categorise(_text(doc, "title"), _text(doc, "description"), kind=kind,
                         default=defaults.get(doc.get("source_id"), NEUTRAL))
        change: Dict[str, Any] = {}
        if new != (doc.get("category") or []):
            change["category"] = new
        if kind and kind != doc.get("kind"):
            change["kind"] = kind
        if change:
            out.append((doc, change))
    return out


def apply_plan(db, plan: Dict[str, Any]) -> Tuple[int, int, int]:
    """(sources changed, events changed, skipped because they moved on)."""
    sources = events = skipped = 0
    for item in plan["sources"]:
        result = db.sources.update_one({"id": item["id"], "category_default": item["old"]},
                                       {"$set": {"category_default": item["new"]}})
        sources += result.modified_count
    for item in plan["events"]:
        doc = db.events.find_one({"id": item["id"]})
        if doc is None or (doc.get("category") or []) != item["old"]:
            skipped += 1
            continue
        keep = {}
        if "category" in item["new"] and "category_before" not in doc:
            keep["category_before"] = item["old"]
        db.events.update_one({"_id": doc["_id"]}, {"$set": {**item["new"], **keep}})
        events += 1
    return sources, events, skipped


def main(read: Reader = _read) -> int:
    from pymongo import MongoClient

    from db_config import mongo_settings

    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--write", action="store_true", help="apply the plan")
    args = parser.parse_args()
    url, name = mongo_settings()
    db = MongoClient(url)[name]

    if args.write:
        if not PLAN.exists() or time.time() - PLAN.stat().st_mtime > PLAN_MAX_AGE_SECONDS:
            print("Kein aktueller Plan. Erst ohne --write laufen lassen.")
            return 1
        sources, events, skipped = apply_plan(db, json.loads(PLAN.read_text()))
        print(f"{sources} Quelle(n) und {events} Event(s) geändert, {skipped} übersprungen.")
        PLAN.unlink()
        return 0

    today = date.today().isoformat()
    defaults, source_plan = {}, []
    for src in db.sources.find({}, {"id": 1, "name": 1, "category_default": 1}):
        old = src.get("category_default") or NEUTRAL
        defaults[src["id"]] = new = source_default(src.get("name") or "", old)
        if new != old:
            source_plan.append({"id": src["id"], "name": src.get("name"), "old": old, "new": new})
    docs = list(db.events.find({
        "published": True, "$or": [{"start_date": {"$gte": today}}, {"end_date": {"$gte": today}}],
    }, {"id": 1, "title": 1, "description": 1, "category": 1, "kind": 1, "source_id": 1,
        "source_name": 1, "external_id": 1, "start_date": 1}))

    tally: Counter = Counter()
    found = changes(docs, defaults, asyncio.run(kinds(docs, read, tally)))
    moved = [(d, c) for d, c in found if "category" in c]
    for doc, change in sorted(moved, key=lambda pair: (pair[1]["category"], pair[0]["start_date"])):
        print(f"{', '.join(change['category']):22} ← {', '.join(doc.get('category') or []):19} "
              f"{_text(doc, 'title')[:52]}  [{doc.get('source_name')}]")
    before, after = Counter(), Counter()
    new_of = {doc["id"]: change["category"] for doc, change in moved}
    for doc in docs:
        before.update(doc.get("category") or [])
        after.update(new_of.get(doc["id"], doc.get("category") or []))
    print()
    for category in CATEGORIES:
        print(f"  {category:12} {before[category]:4} → {after[category]:4}")
    for item in source_plan:
        print(f"  Quelle {item['name']}: {', '.join(item['old'])} → {', '.join(item['new'])}")
    PLAN.write_text(json.dumps({
        "sources": [{k: s[k] for k in ("id", "old", "new")} for s in source_plan],
        "events": [{"id": d["id"], "old": d.get("category") or [], "new": c} for d, c in found],
    }, ensure_ascii=False, indent=1))
    print(f"\n{len(moved)} von {len(docs)} Events und {len(source_plan)} Quellen würden sich ändern. {dict(tally)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
