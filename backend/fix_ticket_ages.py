#!/usr/bin/env python3
"""Take ticket prices back out of the ages of the events we already hold.

"Kinder (6-12 Jahre): 6 €" was read as "for children from 6 to 12". The reader
knows better now, but a stored event is never read again.

    PYTHONPATH=. python3 fix_ticket_ages.py            # look, and write a plan
    PYTHONPATH=. python3 fix_ticket_ages.py --write    # apply exactly that plan

Only events that are not over, and only two kinds of change: an age that is
exactly the misread price goes back to what its source says, and an age the
text states but nobody had read is filled in. An age an editor typed in stays
unless it happens to be the ticket's own numbers; nothing in the record tells
those two apart, so read the list first. The old values are kept in
`age_before`. A plan older than a day is refused, and an event whose age
changed since is skipped.
"""
from __future__ import annotations

import argparse
import json
import time
from datetime import date
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from age_hints import AgeHint, read_age
from known_facts import is_whole_life

PLAN = Path(__file__).with_name("fix_ticket_ages.plan.json")
PLAN_MAX_AGE_SECONDS = 24 * 3600
FIELDS = ("age_min", "age_max", "age_source")


def _parts(doc: Dict[str, Any]) -> List[str]:
    """Title, short and description, without a short that is only a cut-off copy.

    Importers cut `short` out of the description after so many characters, and
    "Kinder (6-12 Jahre)" without its ": 6 €" looks like an age.
    """
    def words(field: str, lang: str) -> str:
        return " ".join(str((doc.get(field) or {}).get(lang) or "").split())

    out = []
    for lang in ("de", "fr", "en", "lb"):
        title, short, description = (words(f, lang) for f in ("title", "short", "description"))
        copied = description.startswith(short.rstrip(" .…"))
        out += [title, "" if copied else short, description]
    return [part for part in out if part]


def _stored(low: Optional[int], high: Optional[int], source: str) -> Dict[str, Any]:
    return {"age_min": 0 if low is None else low, "age_max": 99 if high is None else high, "age_source": source}


def _from_ticket(doc: Dict[str, Any], misread: AgeHint) -> bool:
    if misread.source != "event":
        return False
    wrong = _stored(misread.minimum, misread.maximum, "event")
    # "vu 6 bis 12 Joer" was once read as "bis 12 Joer", hence the zero.
    return doc.get("age_max") == wrong["age_max"] and doc.get("age_min") in (0, wrong["age_min"])


def change(doc: Dict[str, Any], source: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    text = _parts(doc)
    stated = read_age(*text)
    if doc.get("age_source") == "event":
        if stated.source == "event" or not _from_ticket(doc, read_age(*text, tickets=True)):
            return None
        low, high = source.get("age_min_default"), source.get("age_max_default")
        return _stored(low, high, "unknown" if is_whole_life(low, high) else "source")
    if stated.source == "event":
        return _stored(stated.minimum, stated.maximum, "event")
    return None


def apply_plan(db, plan: List[Dict[str, Any]]) -> Tuple[int, int]:
    """(changed, skipped because they moved on)."""
    changed = 0
    for item in plan:
        result = db.events.update_one(
            {"id": item["id"], **item["old"]}, {"$set": {**item["new"], "age_before": item["old"]}})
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
        print(f"{changed} Event(s) geändert, {skipped} übersprungen.")
        PLAN.unlink()
        return 0

    today = date.today().isoformat()
    sources = {s["id"]: s for s in db.sources.find({}, {"id": 1, "age_min_default": 1, "age_max_default": 1})}
    docs = list(db.events.find({
        "published": True, "$or": [{"start_date": {"$gte": today}}, {"end_date": {"$gte": today}}],
    }, {"id": 1, "title": 1, "short": 1, "description": 1, "start_date": 1, "external_id": 1,
        "source_id": 1, "source_name": 1, **dict.fromkeys(FIELDS, 1)}))
    plan = []
    for doc in sorted(docs, key=lambda d: d["start_date"]):
        new = change(doc, sources.get(doc.get("source_id"), {}))
        old = {field: doc.get(field) for field in FIELDS}
        if new is None or new == old:
            continue
        title = (doc.get("title") or {}).get("de", "")
        plan.append({"id": doc["id"], "title": title, "start_date": doc["start_date"],
                     "url": doc.get("external_id"), "old": old, "new": new})
        print(f"{doc['start_date']}  {old['age_min']}-{old['age_max']} ({old['age_source']}) → "
              f"{new['age_min']}-{new['age_max']} ({new['age_source']})  {title[:52]}  [{doc.get('source_name')}]")
    PLAN.write_text(json.dumps(plan, ensure_ascii=False, indent=1))
    print(f"\n{len(plan)} von {len(docs)} Events würden sich ändern. Nichts gespeichert.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
