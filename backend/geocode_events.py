"""Fill in coordinates for events that still sit at lat=0, lng=0.

Three steps per event, in order, stopping at the first that answers:

1. **Our own places collection.** The OSM ingest already holds thousands of
   Luxembourg parks, playgrounds, museums and zoos with coordinates. A venue
   *name* — "Escher Déierepark", "Parc Merveilleux" — is far more likely to
   match there than in any address service, and it costs no network call.
2. **The country's cadastral geocoder** (see geocoders.py). Good at addresses,
   poor at names, which is why it comes second.
3. **The canton centroid**, so a marker still appears somewhere plausible.

Every record keeps `geocode_precision` and `geocode_source`, because a canton
centroid and a rooftop match are otherwise indistinguishable afterwards — and
the map would present both with the same confidence.

Run:
    cd /app/backend && python geocode_events.py

Idempotent: events that already have coordinates are skipped, so re-running is
safe.
"""
import json
import os
import re
import time
from datetime import datetime, timedelta, timezone
from typing import Dict, Optional, Tuple

from dotenv import load_dotenv
from pymongo import MongoClient

from event_places import ZIP, fold, hall_address, street_queries, village_point
from geo import haversine_km
from geocoders import DEFAULT_COUNTRY, GeoResult, geocoder_for
from town_names import is_commune

load_dotenv()

REQUEST_PAUSE_S = 0.5  # gentle spacing between calls to the address service


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()

# Rough centroids per Luxembourg canton — last resort, so an event still lands
# somewhere plausible rather than at (0, 0) in the Gulf of Guinea.
CANTON_FALLBACK: Dict[str, Tuple[float, float]] = {
    "Luxembourg":         (49.6117, 6.1319),
    "Esch-sur-Alzette":   (49.4959, 5.9807),
    "Diekirch":           (49.8683, 6.1560),
    "Clervaux":           (50.0546, 6.0289),
    "Wiltz":              (49.9663, 5.9333),
    "Vianden":            (49.9333, 6.2036),
    "Echternach":         (49.8119, 6.4217),
    "Grevenmacher":       (49.6800, 6.4400),
    "Remich":             (49.5453, 6.3667),
    "Mersch":             (49.7500, 6.1067),
    "Capellen":           (49.6461, 5.9906),
    "Redange":            (49.7639, 5.8850),
}


def clean_title(ev: dict) -> str:
    """Venue name without the trailing marketing tail.

    "MIGO — Minigolf & more" becomes "MIGO", which is what a place lookup can
    actually match.
    """
    title = (ev.get("title") or {}).get("de") or (ev.get("title") or {}).get("en") or ""
    return re.split(r" [—\-–|]", title)[0].strip()


def clean_town(ev: dict) -> str:
    """"Luxembourg-Stadt (Kirchberg)" becomes "Kirchberg"."""
    town = (ev.get("town") or "").strip()
    inner = re.search(r"\(([^)]+)\)", town)
    return inner.group(1).strip() if inner else town


def lookup_local_place(db, name: str, town: str) -> Optional[GeoResult]:
    """Search our own OSM places for this venue name.

    Anchored, case-insensitive, and escaped — a venue called "Parc (Merveilleux)"
    must not be read as a regular expression.
    """
    if len(name) < 4:
        return None
    pattern = {"$regex": f"^{re.escape(name)}", "$options": "i"}
    # Places record their municipality as `commune`; nothing in that collection
    # has ever had a `town`. Narrowing by "town" therefore matched no document
    # at all, so the narrowed lookup silently did nothing and every venue fell
    # through to the wider name-only search or out to the geoportal — with
    # 6,857 places carrying exactly the answer being asked for. 70 events sat
    # on a canton centroid because of it.
    # Outside the commune only the whole name counts. "Mamer" matched the start
    # of "Mamerlach", a forest near Mersch, and every event in Mamer was put
    # there — as an exact address.
    whole = {"$regex": f"^{re.escape(name)}$", "$options": "i"}
    for query in ({"name": pattern, "commune": town} if town else None, {"name": whole}):
        if query is None:
            continue
        hit = db.places.find_one(query, {"_id": 0, "lat": 1, "lng": 1, "name": 1})
        if hit and hit.get("lat") and hit.get("lng"):
            return GeoResult(
                float(hit["lat"]), float(hit["lng"]), "address", "places", hit.get("name", "")
            )
    return None


def commune_centre(db, town: str) -> Optional[GeoResult]:
    """The middle of the OSM places we hold inside this commune, or None.

    A last resort before the canton centroid, and a much closer one. Averaging
    is crude, but a Luxembourg commune is a few kilometres across, so the mean
    lands in or beside the village; the canton fallback puts every commune in
    the canton on one pin, often twenty kilometres away.

    Requires a handful of places, because the mean of two scattered ones says
    less than nothing, and it reports "commune" precision so the result is
    never mistaken for a real address.
    """
    if not town:
        return None
    points = list(
        db.places.find(
            {"commune": town, "lat": {"$ne": None}, "lng": {"$ne": None}},
            {"_id": 0, "lat": 1, "lng": 1},
        ).limit(400)
    )
    if len(points) < 5:
        return None
    lat = sum(float(p["lat"]) for p in points) / len(points)
    lng = sum(float(p["lng"]) for p in points) / len(points)
    return GeoResult(lat, lng, "commune", "places", town)


# How far from its commune an address may be. With a postcode the source has
# said which town it means — Ell holds its swimming day in Redange — so that
# only has to be the neighbourhood. Without one it has to be the commune.
NEAR_KM = 8.0
NEAR_WITH_ZIP_KM = 30.0
# Words every address shares, so sharing one proves nothing.
_NO_PROOF = {"route", "place", "avenue", "boulevard", "strooss", "saint", "luxembourg"}


def _ask(geocoder, query: str, cache: Dict[str, Optional[dict]]) -> Optional[GeoResult]:
    """One question to the address service, remembered unless it was down."""
    if query in cache:
        return GeoResult(**cache[query]) if cache[query] else None
    hit = geocoder.geocode(query)
    if hit or not geocoder.unreachable:
        cache[query] = hit._asdict() if hit else None
    time.sleep(REQUEST_PAUSE_S)
    return hit


def believable(query: str, hit: GeoResult, centre: Optional[GeoResult]) -> bool:
    """Is this the street that was asked for?

    The service returns its nearest guess rather than nothing, and there is a
    rue de l'Église in every second village. So the answer has to repeat a
    word of the street, agree on the postcode when there is one, and lie near
    the commune that announced the event.
    """
    asked = {w for w in fold(query).split() if len(w) >= 4 and not w.isdigit()} - _NO_PROOF
    if not asked & set(fold(hit.label).split()):
        return False
    wanted, given = ZIP.search(query), ZIP.search(hit.label)
    if wanted and given and wanted.group(1) != given.group(1):
        return False
    if centre is None:
        return bool(wanted and given)
    limit = NEAR_WITH_ZIP_KM if wanted else NEAR_KM
    return haversine_km(hit.lat, hit.lng, centre.lat, centre.lng) <= limit


def resolve_venue(db, ev: dict, cache: Dict[str, Optional[dict]]) -> Optional[GeoResult]:
    """The building the source names, or None when it cannot be found."""
    name = ev.get("venue") or ""
    address = ev.get("venue_address") or hall_address(name)
    if not (name or address):
        return None
    town = clean_town(ev)
    centre = commune_centre(db, town)

    geocoder = geocoder_for((ev.get("country") or DEFAULT_COUNTRY).upper())
    for query in street_queries(name, address, town) if geocoder else ():
        hit = _ask(geocoder, query, cache)
        if hit and hit.precision in ("address", "street") and believable(query, hit, centre):
            return hit

    # No street, or none the service knows: perhaps the building is on our map.
    return lookup_local_place(db, name, town) if name else None


def venue_village(ev: dict) -> Optional[GeoResult]:
    """At least the village: "Centre Culturel Lieler" is not in Clervaux."""
    point = village_point(ev.get("venue") or "", clean_town(ev))
    return GeoResult(*point, "locality", "villages", ev["venue"]) if point else None


def build_address_query(ev: dict) -> str:
    """An address-shaped query for the cadastral service.

    The venue name is left out on purpose: address geocoders match streets and
    house numbers, and a name in the query only pulls the result towards an
    unrelated locality. Names are handled by the places lookup instead.

    So is the canton, which used to be appended and did real damage. Luxembourg
    names its cantons after their main town, and the service latches onto the
    part it recognises: "Bech, Echternach" came back as Echternach, "Boulaide,
    Wiltz" as Wiltz, "Bettendorf, Diekirch" as Diekirch. Every commune in a
    canton collapsed onto its cantonal seat, and the guard against a wrong
    locality could not see it — the address it got back did echo a word from
    the query, just the wrong one.

    The service covers Luxembourg and nothing else, so the town alone is the
    whole question. Where that is ambiguous the guard rejects the answer and
    the event keeps a canton centroid, marked as one.
    """
    return clean_town(ev)


def narrowed_address_query(ev: dict) -> str:
    """A second query for places the service does not know by name alone.

    "Kirchberg" returns nothing; "Kirchberg, Luxembourg" returns the right
    district. Same for a venue: "Théâtre des Capucins" is unknown, with the
    town appended it resolves to its street.

    Appending the canton is exactly what build_address_query stopped doing,
    and for good reason — so this is deliberately restricted to towns that are
    not communes. The old damage was that every commune collapsed onto its
    cantonal seat, and that can only happen to a commune. Re-measured today
    against the live service: "Bech" alone gives 49.75255, its own village,
    while "Bech, Echternach" gives 49.80967, which is Echternach. Bech is a
    commune, so it never reaches this function.

    What does reach it are city quarters and venue names, which the service
    cannot place without a town — and which no commune list will ever contain.
    """
    town = clean_town(ev)
    if not town or is_commune(town):
        return ""
    canton = (ev.get("canton") or "").strip()
    return f"{town}, {canton}" if canton else ""


def resolve(db, ev: dict, cache: Dict[str, Optional[dict]]) -> GeoResult:
    """Coordinates for one event, best available source first."""
    venue = resolve_venue(db, ev, cache)
    if venue:
        return venue

    name, town = clean_title(ev), clean_town(ev)

    # The town field first, then the title.
    #
    # Only the title was tried, and an event is rarely named after the building
    # it happens in: "Museum Break : Layers of summer" matches nothing, while
    # its town field holds "Lëtzebuerg City Museum", which is in our own places
    # with a coordinate. Both museum events in Luxembourg City fell through to
    # the city centre, on the same point as everything else.
    #
    # Only when it is not a commune: a commune's name is not a building, and
    # looking for one finds whatever happens to be called like it.
    if town and town != name and not is_commune(town):
        local = lookup_local_place(db, town, "")
        if local:
            return local

    local = lookup_local_place(db, name, town)
    if local:
        return local

    village = venue_village(ev)
    if village:
        return village

    country = (ev.get("country") or DEFAULT_COUNTRY).upper()
    geocoder = geocoder_for(country)
    if geocoder:
        # The bare town first. The narrowed form is only tried when that finds
        # nothing, so a commune — which always answers on its own — never sees
        # it and cannot collapse onto its cantonal seat again.
        for query in (build_address_query(ev), narrowed_address_query(ev)):
            if not query:
                continue
            hit = _ask(geocoder, query, cache)
            if hit:
                return hit

    # Before giving up on the canton: we usually hold hundreds of OSM places
    # inside the commune this event names, each with a real coordinate. Their
    # centre is a few hundred metres from the village — a canton centroid can
    # be twenty kilometres out, and puts every commune in the canton on the
    # same pin. It is still an approximation and is labelled as one.
    centre = commune_centre(db, town)
    if centre:
        return centre

    lat, lng = CANTON_FALLBACK.get((ev.get("canton") or "").strip(), (49.61, 6.13))
    return GeoResult(lat, lng, "canton", "fallback")


# Events that have never been geocoded, or only landed on a fallback.
#
# This used to look for lat == 0 or a missing lat, which no imported event ever
# has: every importer writes the source's lat_default. So the query matched
# nothing, the script printed "0 events to geocode" and stopped, and 122 of 304
# events sat on 49.6117, 6.1319 — the generic point for Luxembourg City — with
# 92% of all events sharing a coordinate with another. On a map that is a
# handful of pins where there should be hundreds.
#
# geocode_precision records how a coordinate was arrived at. "exact" and "place"
# are real; the rest are stand-ins worth retrying, since a venue may since have
# been added to our own OSM places.
# How long an imprecise result is left alone before it is tried again.
#
# "canton" and "commune" stay in the pending set on purpose: they are
# approximations, and a later run may do better once the town spelling is
# fixed or new places are ingested. Without a cooldown, though, "later" meant
# "every single run" — four consecutive passes each re-resolved the same 69
# events and each re-asked the geoportal the same questions that had never
# worked. Nothing improved and a public service was queried for it repeatedly.
RETRY_IMPRECISE_AFTER = timedelta(days=7)


def _retry_cutoff() -> str:
    return (datetime.now(timezone.utc) - RETRY_IMPRECISE_AFTER).isoformat()


def pending_query() -> dict:
    """Events worth (re)resolving right now."""
    return {
        "$and": [
            {"$or": [
                {"lat": 0}, {"lat": {"$exists": False}}, {"lat": None},
                {"geocode_precision": {"$exists": False}},
                {"geocode_precision": {"$in": [
                    None, "", "canton", "commune", "fallback", "source_default",
                ]}},
            ]},
            # Never attempted, or attempted long enough ago to be worth redoing.
            {"$or": [
                {"geocoded_at": {"$exists": False}},
                {"geocoded_at": None},
                {"geocoded_at": {"$lt": _retry_cutoff()}},
            ]},
        ],
    }

# How many to resolve in one scheduled pass. Each unresolved event may cost a
# request to the geoportal, and that is somebody else's service: three passes a
# day at this size is a few hundred lookups, which clears a backlog over a
# couple of days without ever arriving as a burst.
SCHEDULED_BATCH = 150


def geocode_pending(limit: int = SCHEDULED_BATCH) -> Dict[str, int]:
    """Resolve a batch of events, for the scheduler to call after an import.

    Synchronous and opening its own connection on purpose: everything below —
    resolve(), the local place lookup, the geocoders — works against pymongo,
    and the server runs this in a worker thread rather than having two database
    drivers understand each other.

    Returns the count per source of coordinate, so the caller can log what a
    pass actually achieved.
    """
    client = MongoClient(os.environ["MONGO_URL"])
    try:
        db = client[os.environ["DB_NAME"]]
        todo = list(db.events.find(pending_query()).limit(max(1, limit)))
        if not todo:
            return {}

        cache: Dict[str, Optional[dict]] = {}
        counts: Dict[str, int] = {}
        for ev in todo:
            try:
                result = resolve(db, ev, cache)
            except Exception:
                # One unreachable address must not abandon the rest of the
                # batch; the next pass picks this event up again.
                counts["error"] = counts.get("error", 0) + 1
                continue
            # The service is down. What is left to try would be written down as
            # the answer and not looked at again for a week, and every further
            # event would cost another timeout. The next pass takes over.
            geocoder = geocoder_for((ev.get("country") or DEFAULT_COUNTRY).upper())
            if geocoder and geocoder.unreachable and result.precision not in ("address", "street"):
                counts["unreachable"] = counts.get("unreachable", 0) + 1
                break
            counts[result.source] = counts.get(result.source, 0) + 1
            db.events.update_one(
                {"_id": ev["_id"]},
                {"$set": {
                    "lat": result.lat,
                    "lng": result.lng,
                    "country": (ev.get("country") or DEFAULT_COUNTRY).upper(),
                    "geocode_precision": result.precision,
                    "geocode_source": result.source,
                    "geocoded_at": _now_iso(),
                }},
            )
        return counts
    finally:
        client.close()


def main() -> None:
    client = MongoClient(os.environ["MONGO_URL"])
    db = client[os.environ["DB_NAME"]]

    # Events that have never been geocoded, or only landed on a fallback.
    #
    # This used to look for lat == 0 or a missing lat, which no imported event
    # ever has: every importer writes the source's lat_default. So the query
    # matched nothing, the script printed "0 events to geocode" and stopped,
    # and 122 of 304 events sat on 49.6117, 6.1319 — the generic point for
    # Luxembourg City — with 92% of all events sharing a coordinate with
    # another. On a map that is a handful of pins where there should be
    # hundreds.
    #
    # geocode_precision records how a coordinate was arrived at. "exact" and
    # "place" are real; "canton" and "commune" are stand-ins worth retrying,
    # since a venue may since have been added to our own OSM places.
    todo = list(db.events.find(pending_query()))
    print(f"[geocode] {len(todo)} events to geocode")

    cache_path = "/tmp/geocode_cache.json"
    try:
        with open(cache_path, "r", encoding="utf-8") as f:
            cache = json.load(f)
    except Exception:
        cache = {}

    counts: Dict[str, int] = {}
    for i, ev in enumerate(todo, 1):
        result = resolve(db, ev, cache)
        counts[result.source] = counts.get(result.source, 0) + 1

        db.events.update_one(
            {"_id": ev["_id"]},
            {"$set": {
                "lat": result.lat,
                "lng": result.lng,
                "country": (ev.get("country") or DEFAULT_COUNTRY).upper(),
                "geocode_precision": result.precision,
                "geocode_source": result.source,
                "geocoded_at": _now_iso(),
            }},
        )

        if i % 10 == 0 or i == len(todo):
            summary = "  ".join(f"{k}={v}" for k, v in sorted(counts.items()))
            print(f"[geocode] {i}/{len(todo)}  {summary}")
            with open(cache_path, "w", encoding="utf-8") as f:
                json.dump(cache, f, ensure_ascii=False)

    print("[geocode] done. " + "  ".join(f"{k}={v}" for k, v in sorted(counts.items())))
    fallbacks = counts.get("fallback", 0)
    if fallbacks:
        print(f"[geocode] {fallbacks} events only have a canton centroid — "
              "find them with geocode_precision='canton' and fix them by hand.")


if __name__ == "__main__":
    main()
