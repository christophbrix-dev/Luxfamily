#!/usr/bin/env python3
"""Bring the capital's events up to what their own pages say.

The calendar of vdl.lu was read without its links: no hour, no age, no word on
what it is, and a workshop from a quarter past ten stood under "today" in the
afternoon. New ones are read whole; this does it for those already stored.

    python3 fix_city_agenda.py            # look, show, and write down a plan
    python3 fix_city_agenda.py --write    # apply exactly that plan

Old values are kept in `before_its_page`. Nothing is deleted.
"""
from __future__ import annotations

import argparse
import asyncio
import json
import re
import time
from datetime import date
from pathlib import Path
from typing import Any, Dict, List

from bs4 import BeautifulSoup
from pymongo import MongoClient

from age_hints import read_age
from crawler_utils import polite_get
from db_config import mongo_settings
from importers import _abs_url, _city_page, _normalise_text, _pick, _to_iso_date
from page_facts import facts_to_store
from page_times import first_time

PLAN = Path(__file__).with_name("fix_city_agenda.plan.json")
PLAN_MAX_AGE_SECONDS = 24 * 3600


async def changes_for(source: Dict[str, Any], stored: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    selectors = source["selectors"]
    unnamed = {doc["external_id"]: doc for doc in stored if not doc["external_id"].startswith("http")}
    plan: List[Dict[str, Any]] = []
    for el in BeautifulSoup((await polite_get(source["url"])).text, "lxml").select(selectors["item"]):
        title, raw = _pick(el, selectors["title"]), _pick(el, selectors["date"])
        day, link = _to_iso_date(raw), _abs_url(source["url"], el.get("href") or "")
        # The second showing of one title finds nothing left: it is a new event.
        doc = unnamed.pop(f"{source['id']}:{day}:{title[:60]}", None)
        if doc is None or not link:
            continue
        new: Dict[str, Any] = {"external_id": link}
        hour = first_time(re.sub(r"\s+", " ", raw), day or "")
        if hour and not doc.get("time"):
            new["time"] = hour
        page = await _city_page(link)
        if page:
            text = _normalise_text(page[0])
            if text:
                new["description"] = {lang: text for lang in ("en", "de", "fr")}
                new["short"] = {lang: text[:120] for lang in ("en", "de", "fr")}
            # "Ab 6 Jahre, in Begleitung" stands in the text itself.
            new.update(facts_to_store(doc, page[1]._replace(age=said) if (said := read_age(text)).source == "event" else page[1]))
        plan.append({"id": doc["id"], "title": title, "old": {f: doc.get(f) for f in new}, "new": new})
    return plan


def apply_plan(db, plan: List[Dict[str, Any]]) -> int:
    changed = 0
    for item in plan:
        doc = db.events.find_one({"id": item["id"]})
        if doc is None or any(doc.get(f) != old for f, old in item["old"].items()):
            continue
        keep = {} if "before_its_page" in doc else {"before_its_page": item["old"]}
        db.events.update_one({"_id": doc["_id"]}, {"$set": {**item["new"], **keep}})
        changed += 1
    return changed


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--write", action="store_true", help="apply the plan")
    args = parser.parse_args()
    url, name = mongo_settings()
    db = MongoClient(url)[name]
    source = db.sources.find_one({"name": "Ville de Luxembourg — Agenda"})
    if args.write:
        if not PLAN.exists() or time.time() - PLAN.stat().st_mtime > PLAN_MAX_AGE_SECONDS:
            print("Kein aktueller Plan. Erst ohne --write laufen lassen.")
            return 1
        print(f"{apply_plan(db, json.loads(PLAN.read_text()))} Event(s) geändert.")
        db.sources.update_one({"_id": source["_id"]}, {"$set": {"selectors.page": "city"}})
        PLAN.unlink()
        return 0
    stored = list(db.events.find({"source_id": source["id"], "start_date": {"$gte": date.today().isoformat()}}))
    plan = asyncio.run(changes_for(source, stored))
    for item in plan:
        print(json.dumps({**item, "new": {f: v if f not in ("description", "short") else v["fr"][:90] for f, v in item["new"].items()}, "old": None}, ensure_ascii=False))
    print(f"{len(plan)} von {len(stored)} gespeicherten Events würden geändert. Zum Anwenden: --write")
    PLAN.write_text(json.dumps(plan, ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
