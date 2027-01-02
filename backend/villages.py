"""The village, where we only know the commune.

The farm in Munshausen stood in the app as "Clervaux", five kilometres from
where it is, and Wiltz had eight playgrounds of one name. The commune is right
for filters and lists. Where to drive to is the village, and the cadastre's
address service names it, with the street, for every point in the country.

`village` and `near_street` are added beside what is stored; nothing else
changes. An answer counts only when it is in the same commune and close by.
"""
from __future__ import annotations

import argparse
import logging
import time
from typing import Any, Dict, Optional, Tuple

import httpx
from pymongo import MongoClient

from crawler_utils import USER_AGENT, describe_exception
from db_config import mongo_settings
from town_names import canonical_town, is_commune

logger = logging.getLogger("lux-backend.villages")

URL = "https://api.geoportail.lu/geocode/reverse"
PAUSE_SECONDS = 0.4
# A point that is itself only the middle of a commune has no village to name.
# The middle of a village has: "Centre Culturel Eschweiler" stood there as Wiltz.
EXACT = ("address", "street", "place", "exact", "locality")
# Three quarters of these have no name, and a list of them no use without one.
KINDS = ("playground", "water_playground", "skatepark", "minigolf", "swimming", "farm", "picnic", "bbq", "park")
PER_RUN = 150
NEAR_VILLAGE, NEAR_STREET = 1500.0, 200.0


def village_at(lat: float, lng: float, commune: str, client: httpx.Client) -> Optional[Dict[str, str]]:
    """{} when the service has no answer we believe, None when it could not be asked."""
    try:
        answer = client.get(URL, params={"lat": lat, "lon": lng}, timeout=15)
        answer.raise_for_status()
        results = (answer.json() or {}).get("results") or []
    except Exception as exc:
        logger.warning("geoportail.lu could not be asked: %s", describe_exception(exc))
        return None
    hit = results[0] if results else {}
    far = hit.get("distance")
    if not hit.get("locality") or far is None or far > NEAR_VILLAGE or canonical_town(hit.get("commune")) != canonical_town(commune):
        return {}
    return {"village": hit["locality"], "near_street": (hit.get("street") or "") if far <= NEAR_STREET else ""}


def _point(doc: Dict[str, Any]) -> str:
    return f"{doc['lat']:.5f},{doc['lng']:.5f}"


def _waiting(db, limit: int):
    events = db.events.find({"published": True, "geocode_precision": {"$in": list(EXACT)},
                             "start_date": {"$gte": time.strftime("%Y-%m-%d")}},
                            {"lat": 1, "lng": 1, "town": 1, "village_of": 1, "geocode_precision": 1}).sort("start_date", 1)
    # "Kirchberg" is a quarter and as near as it gets.
    yield from ((db.events, doc, doc["town"]) for doc in events
                # Asked once for each point, and again when the event moves.
                if is_commune(doc.get("town")) and doc.get("village_of") != _point(doc))
    for kind in KINDS:
        found = db.places.find({"village": {"$exists": False}, "kind": kind, "lat": {"$ne": None}},
                               {"lat": 1, "lng": 1, "commune": 1}).limit(limit)
        yield from ((db.places, doc, doc.get("commune")) for doc in found)


def name_villages(db, limit: int = PER_RUN, write: bool = True) -> Tuple[int, int]:
    """(named, asked). Stops at the first question nobody answers."""
    named = asked = 0
    if write:
        # Now known by its commune only, or moved to a meeting point: the old village is no longer it.
        db.events.update_many({"village": {"$nin": ["", None]}, "geocode_precision": {"$nin": list(EXACT)}},
                              {"$set": {"village": "", "near_street": ""}, "$unset": {"village_of": ""}})
    with httpx.Client(headers={"User-Agent": USER_AGENT}) as client:
        for collection, doc, commune in _waiting(db, limit):
            if asked >= limit:
                break
            found = village_at(doc["lat"], doc["lng"], commune or "", client)
            if found is None:
                break
            asked += 1
            if found and doc.get("geocode_precision") == "locality":
                found["near_street"] = ""  # the street beside the middle of the village is not where it is
            named += bool(found)
            if write:
                collection.update_one({"_id": doc["_id"]}, {"$set": {**(found or {"village": "", "near_street": ""}), "village_of": _point(doc)}})
            else:
                logger.info("%s: %s", commune, found or "-")
            time.sleep(PAUSE_SECONDS)
    return named, asked


def name_waiting() -> Tuple[int, int]:
    """For the scheduled run, with a connection of its own."""
    url, name = mongo_settings()
    client: Any = MongoClient(url, serverSelectionTimeoutMS=20_000)
    try:
        return name_villages(client[name])
    finally:
        client.close()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--write", action="store_true", help="store what is found")
    parser.add_argument("--limit", type=int, default=20)
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)
    url, name = mongo_settings()
    named, asked = name_villages(MongoClient(url)[name], args.limit, args.write)
    logger.info("%d von %d Punkten haben ein Dorf%s.", named, asked, "" if args.write else " (nur Probelauf)")


if __name__ == "__main__":
    main()
