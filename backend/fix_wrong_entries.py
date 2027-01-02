#!/usr/bin/env python3
"""Take back what the simulation of December 2026 found to be wrong.

    PYTHONPATH=. python3 fix_wrong_entries.py            # look, and write a plan
    PYTHONPATH=. python3 fix_wrong_entries.py --write    # apply exactly that plan

Bank holidays that a commune entered in its calendar without a
word about anything happening. Boarding houses for cats and dogs that stood
among the farms. And events whose own text names another town than the commune
that announced them. And the price of a course that looked like an entrance
fee. Nothing is deleted: an entry is hidden with the reason
beside it, or corrected with the old values in `wrong_before`. A plan older
than a day is refused, and an entry that changed since is skipped.
"""
from __future__ import annotations

import argparse
import json
import re
import time
from datetime import date
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from importers import is_bare_holiday
from event_times import one_time
from osm_taxonomy import HOURS_FROM_THEIR_OWN_PAGE
from price_hints import is_course_price
from town_names import canton_of, is_house

PLAN = Path(__file__).with_name("fix_wrong_entries.plan.json")
PLAN_MAX_AGE_SECONDS = 24 * 3600

# By page, because each was looked at by hand.
TOWNS = {
    # "Centre FIT 360 Weidingen / Wiltz", announced by Wincrange.
    "https://wincrange.lu/events/journee-televie-centre-fit-360-weidingen-wiltz/":
        {"town": "Wiltz", "canton": "Wiltz", "lat": 49.9663, "lng": 5.9333, "geocode_precision": "commune"},
    # Schrondweiler belongs to the commune of Nommern, whatever park runs the course.
    "https://www.naturpark-mellerdall.lu/event/obstbaumschnitt-alte-baeume-7/": {"canton": "Mersch"},
}


def _said(doc: Dict[str, Any]) -> List[str]:
    """Everything known beside the title, each language for itself."""
    texts = [str(v or "") for field in ("description", "short") for v in (doc.get(field) or {}).values()]
    return texts + [str(doc.get(field) or "") for field in ("time", "venue", "venue_address")]


def event_change(doc: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    if is_bare_holiday((doc.get("title") or {}).get("de") or "", *_said(doc)):
        return {"published": False, "hidden_reason": "a bank holiday, not an event"}
    stated = re.search(r".*\bTarif: (.*)$", str((doc.get("description") or {}).get("de") or ""), re.S)
    if stated and doc.get("price_source") == "event" and is_course_price(stated.group(1), doc.get("price_adult")):
        return {"price_source": "course"}
    known = TOWNS.get(str(doc.get("external_id") or ""))
    if known:
        return known
    new: Dict[str, Any] = {}
    if doc.get("source_name") == "Ville de Luxembourg — Agenda" and is_house(doc.get("town")):
        new.update(town="Luxembourg", venue=doc.get("venue") or doc["town"])
    canton = canton_of(new.get("town") or doc.get("town"), doc.get("canton"))
    if canton and canton != doc.get("canton"):
        new["canton"] = canton
    if doc.get("time") and one_time(doc["time"]) != doc["time"]:
        new["time"] = one_time(doc["time"])
    return new or None


def place_change(doc: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    tags = doc.get("tags_raw") or {}
    if tags.get("amenity") == "animal_boarding" and tags.get("shop") != "farm" and tags.get("tourism") != "farm":
        return {"hidden": True, "hidden_reason": "boards animals, nothing to visit"}
    if str(tags.get("min_age") or "").startswith("18"):
        return {"hidden": True, "hidden_reason": "for grown-ups only, by its own entry"}
    if doc.get("kind") == "swimming":
        # "Sentosa Spa Privatif" is a sauna for couples, "Piscine scolaire" a school's.
        if tags.get("leisure") == "sauna":
            return {"hidden": True, "hidden_reason": "a sauna, not a pool"}
        # "Private wellness", says oa6.lu: its pool is hired with the house, by booking.
        if "oa6.lu" in str(tags.get("website") or ""):
            return {"hidden": True, "hidden_reason": "a wellness house to hire, not a public pool"}
        if re.search(r"piscine scolaire|schoulschw[äa]mm", str(doc.get("name") or ""), re.I):
            return {"hidden": True, "hidden_reason": "a school's own pool"}
    if doc.get("id") in HOURS_FROM_THEIR_OWN_PAGE:
        return {"opening_hours": HOURS_FROM_THEIR_OWN_PAGE[doc["id"]]}
    return None


def apply_plan(db, plan: List[Dict[str, Any]]) -> Tuple[int, int]:
    """(changed, skipped because they moved on)."""
    changed = 0
    for item in plan:
        result = db[item["collection"]].update_one(
            {"id": item["id"], **item["old"]}, {"$set": {**item["new"], "wrong_before": item["old"]}})
        changed += result.modified_count
    return changed, len(plan) - changed


def main() -> int:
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
        changed, skipped = apply_plan(db, json.loads(PLAN.read_text()))
        print(f"{changed} Eintrag/Einträge geändert, {skipped} übersprungen.")
        PLAN.unlink()
        return 0

    today = date.today().isoformat()
    plan = []
    for collection, query, change in (
        ("events", {"published": True, "$or": [{"start_date": {"$gte": today}}, {"end_date": {"$gte": today}}]}, event_change),
        ("places", {"$or": [{"kind": {"$in": ["farm", "swimming"]}}, {"tags_raw.min_age": {"$regex": "^18"}}, {"id": {"$in": list(HOURS_FROM_THEIR_OWN_PAGE)}}],
                    "hidden": {"$ne": True}}, place_change),
    ):
        for doc in db[collection].find(query):
            new = change(doc)
            if not new:
                continue
            old = {field: doc.get(field) for field in new}
            if old == new:
                continue
            title = (doc.get("title") or {}).get("de") if collection == "events" else doc.get("name")
            plan.append({"collection": collection, "id": doc["id"], "title": title,
                         "url": doc.get("external_id") or doc.get("source_ref"), "old": old, "new": new})
            print(f"{collection:7} {doc.get('start_date', ''):10}  {str(title)[:60]:60}  {new.get('hidden_reason') or new}")
    PLAN.write_text(json.dumps(plan, ensure_ascii=False, indent=1))
    print(f"\n{len(plan)} Einträge würden sich ändern. Nichts gespeichert.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
