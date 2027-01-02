#!/usr/bin/env python3
"""Register the communes whose calendar only the `agenda` reader understands.

    PYTHONPATH=. python3 seed_agenda_sources.py            # show them
    PYTHONPATH=. python3 seed_agenda_sources.py --write    # create them, active

Wiltz and Clervaux were registered in the summer as sitemaps, never delivered an
event and stand switched off; those rows stay as they are. Winseler had no source
at all. Its events page is empty at the moment, and with a source in place the
first event the commune enters there shows up by itself.

A source that exists already, by name, is left alone.
"""
from __future__ import annotations

import argparse
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List

from seed_commune_sources import DEFAULT_CATEGORIES, load_communes, match_commune

CALENDARS = [
    ("Wiltz", "agenda", "https://www.wiltz.lu/de/agenda", "https://www.wiltz.lu/"),
    ("Clervaux", "agenda", "https://www.clervaux.lu/de/agenda", "https://www.clervaux.lu/"),
    ("Winseler", "json_ld", "https://winseler.lu/events/", "https://winseler.lu/"),
]


def sources() -> List[Dict[str, Any]]:
    communes = load_communes()
    out = []
    for name, kind, url, homepage in CALENDARS:
        commune = match_commune(name, communes)
        if commune is None:
            raise SystemExit(f"{name}: not in the commune list")
        out.append({
            "name": f"{commune['name']} (Gemeng) — Agenda", "kind": kind, "url": url, "homepage": homepage,
            "canton_default": commune["canton"], "town_default": commune["name"],
            "category_default": DEFAULT_CATEGORIES, "age_min_default": 0, "age_max_default": 99,
            "lat_default": commune["lat"], "lng_default": commune["lng"],
            "geocode_precision_default": "commune", "selectors": None,
            "discovered_from": "seed_agenda_sources.py",
        })
    out.append({
        "name": "Eltereforum — Agenda", "kind": "eltereforum",
        "url": "https://eltereforum.lu/de/notre-agenda", "homepage": "https://eltereforum.lu/",
        # Ten towns; each meeting brings its own.
        "canton_default": "Luxembourg", "town_default": "Luxembourg",
        "category_default": ["Culture"], "age_min_default": 0, "age_max_default": 99,
        "lat_default": 49.6116, "lng_default": 6.1319,
        "geocode_precision_default": "commune", "selectors": None,
        "discovered_from": "seed_agenda_sources.py",
    })
    wiltz = match_commune("Wiltz", communes)
    out.append({
        "name": "Prabbeli — Programm", "kind": "prabbeli",
        "url": "https://www.prabbeli.lu/de/culture/programme", "homepage": "https://www.prabbeli.lu/",
        "canton_default": "Wiltz", "town_default": "Wiltz",
        "category_default": ["Culture"], "age_min_default": 0, "age_max_default": 99,
        "lat_default": wiltz["lat"], "lng_default": wiltz["lng"],
        "geocode_precision_default": "commune", "selectors": None,
        "discovered_from": "seed_agenda_sources.py",
    })
    return out


def create(db, rows: List[Dict[str, Any]]) -> List[str]:
    created = []
    for row in rows:
        if db.sources.find_one({"name": row["name"]}):
            continue
        db.sources.insert_one({
            **row, "id": str(uuid.uuid4()), "active": True,
            "created_at": datetime.now(timezone.utc).isoformat(),
            "last_run_at": None, "last_status": None, "last_error": None, "last_imported_count": 0,
        })
        created.append(row["name"])
    return created


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--write", action="store_true", help="create them")
    args = parser.parse_args()
    rows = sources()
    for row in rows:
        print(f"{row['name']:32} {row['kind']:8} {row['url']}  [{row['canton_default']}, "
              f"{row['lat_default']}, {row['lng_default']}]")
    if not args.write:
        print("\nNichts gespeichert. Mit --write werden sie angelegt und eingeschaltet.")
        return 0

    from pymongo import MongoClient

    from db_config import mongo_settings

    url, name = mongo_settings()
    print(f"\nAngelegt: {', '.join(create(MongoClient(url)[name], rows)) or 'nichts, alle da'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
