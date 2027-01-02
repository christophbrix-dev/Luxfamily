"""FastAPI backend for Luxembourg Family Activities.

Provides:
 - JWT-based authentication with bcrypt password hashing
 - Seeded admin account on startup (from .env)
 - Admin-only CRUD for events
 - Public read endpoints used by the mobile app
 - Brute-force protection on /api/auth/login via slowapi
"""

import asyncio
import hashlib
import logging
import os
import re
import secrets
import unicodedata
import uuid
from contextlib import asynccontextmanager
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo
from pathlib import Path
from typing import Any, Dict, List, Literal, Optional, Tuple

import bcrypt
import jwt
import stripe
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from dotenv import load_dotenv
from fastapi import (
    BackgroundTasks,
    Body,
    Depends,
    FastAPI,
    HTTPException,
    Query,
    Request,
    Response,
    status,
)
from fastapi.security import OAuth2PasswordBearer
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, EmailStr, Field, ValidationError, field_validator
from pymongo.errors import DuplicateKeyError, OperationFailure
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address
from starlette.datastructures import MutableHeaders
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.middleware.cors import CORSMiddleware
from starlette.middleware.gzip import GZipMiddleware

from event_ics import event_ics
from duplicates import FIELDS as DUPLICATE_FIELDS, folded, says_sold_out
import google_login
from geo import MAX_RADIUS_KM, bounding_box, near_query, within_radius
from importer_run import (
    acquire_lease,
    release_lease,
    run_once,
)
from importers import run_all_active, run_source
from known_facts import only_known
from readable import is_notice
from sign_up import must_sign_up, no_sign_up
from written_in import languages_in, spoken_there

# ---------------------------------------------------------------------------
# Bootstrap
# ---------------------------------------------------------------------------
ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)
logger = logging.getLogger("lux-backend")


def _require_env(name: str) -> str:
    value = os.environ.get(name)
    if not value:
        raise RuntimeError(f"Missing required env var: {name}")
    return value


MONGO_URL = _require_env("MONGO_URL")
DB_NAME = _require_env("DB_NAME")
JWT_SECRET = _require_env("JWT_SECRET")
if len(JWT_SECRET.encode("utf-8")) < 32:
    # RFC 7518 3.2: an HS256 key shorter than the hash output weakens the
    # signature. Warn loudly rather than fail, so an existing deployment with a
    # short secret still boots.
    logger.warning(
        "JWT_SECRET is only %d bytes; use at least 32 for HS256",
        len(JWT_SECRET.encode("utf-8")),
    )
JWT_ALGORITHM = os.environ.get("JWT_ALGORITHM", "HS256")
JWT_EXPIRE_MINUTES = int(os.environ.get("JWT_EXPIRE_MINUTES", "10080"))
ADMIN_EMAIL = _require_env("ADMIN_EMAIL").lower()
ADMIN_PASSWORD = _require_env("ADMIN_PASSWORD")

STRIPE_SECRET_KEY = os.environ.get("STRIPE_SECRET_KEY", "")
STRIPE_WEBHOOK_SECRET = os.environ.get("STRIPE_WEBHOOK_SECRET", "")
FRONTEND_URL = os.environ.get("FRONTEND_URL", "").rstrip("/")
stripe.api_key = STRIPE_SECRET_KEY

# Comma-separated browser origins allowed to call the API. The native app sends
# no Origin header, so this only gates the Expo web build and the /admin panel.
CORS_ORIGINS = [
    o.strip().rstrip("/") for o in os.environ.get("CORS_ORIGINS", "").split(",") if o.strip()
] or ([FRONTEND_URL] if FRONTEND_URL else ["*"])

# Salt for pseudonymising viewer IPs in the analytics log.
VIEW_IP_SALT = os.environ.get("VIEW_IP_SALT") or JWT_SECRET

# Plan -> (cents, days)
SPONSOR_PLANS: Dict[str, Dict[str, int]] = {
    "1month": {"amount": 4900, "days": 30},
    "3months": {"amount": 12900, "days": 90},
    "6months": {"amount": 22900, "days": 180},
}

client = AsyncIOMotorClient(MONGO_URL)
db = client[DB_NAME]

# ---------------------------------------------------------------------------
# Password & token helpers
# ---------------------------------------------------------------------------
def hash_password(plain: str) -> str:
    return bcrypt.hashpw(plain.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(plain: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(plain.encode("utf-8"), hashed.encode("utf-8"))
    except (ValueError, TypeError):
        return False


def create_access_token(user_id: str, role: str) -> str:
    expire = datetime.now(timezone.utc) + timedelta(minutes=JWT_EXPIRE_MINUTES)
    payload = {"sub": user_id, "role": role, "exp": expire}
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


# ---------------------------------------------------------------------------
# Pydantic models — strict response shapes so MongoDB internals never leak
# ---------------------------------------------------------------------------
LocalizedString = Dict[Literal["en", "de", "fr"], str]


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: "UserResponse"


class UserResponse(BaseModel):
    id: str
    email: EmailStr
    role: str
    name: Optional[str] = None


class EventBase(BaseModel):
    title: LocalizedString
    short: LocalizedString
    description: LocalizedString
    type: Literal["Event", "Indoor", "Outdoor", "Educational"] = "Event"
    canton: str
    town: str
    # The hall and its street, where the source names them.
    venue: str = ""
    venue_address: str = ""
    # How far the coordinate can be trusted; the page draws no pin for a guess.
    geocode_precision: str = "unknown"
    # "cancelled", "postponed" or "gone", read again from the event's own page.
    status: str = ""
    category: List[str] = Field(default_factory=list)
    age_min: int = 0
    age_max: int = 99
    start_date: str  # ISO date (YYYY-MM-DD)
    end_date: Optional[str] = None
    time: str = ""
    # None when the source never stated a price. Declared as float with a 0.0
    # default, these two turned "we were not told" into "free" — and once the
    # database actually held None, the response model rejected every row and
    # /api/events returned 500. Both halves of that were one wrong type.
    price_adult: Optional[float] = None
    price_child: Optional[float] = None
    price_free: bool = False
    price_source: str = "unknown"
    # "event" when the page stated an age, "source" when only the feed's
    # default applied, "unknown" when nobody said. The app shows a note for
    # the last one instead of printing 0–99 as if it were a fact.
    age_source: str = "unknown"
    price_label: LocalizedString
    accessibility: LocalizedString
    weather_fit: LocalizedString
    image: str = ""  # URL or base64 data URI
    lat: float
    lng: float
    bookable: bool = False
    published: bool = True
    # None until somebody rates something. It was 4.5 for every event there is.
    rating: Optional[float] = None
    rating_count: Optional[int] = None
    featured: bool = False
    featured_until: Optional[str] = None
    view_count: int = 0
    source_id: Optional[str] = None
    source_name: Optional[str] = None
    external_id: Optional[str] = None
    # Family-friendly detail fields (added per user feedback Jun 2026).
    website_url: str = ""
    accessibility_wheelchair: bool = False
    sensory_friendly: bool = False
    free_parking: bool = False
    sensory_notes: LocalizedString = Field(default_factory=lambda: {"en": "", "de": "", "fr": ""})
    parking: LocalizedString = Field(default_factory=lambda: {"en": "", "de": "", "fr": ""})
    # None means nobody said. True was the default, so every event page told
    # parents they could bring a picnic.
    food_allowed: Optional[bool] = None
    food_onsite: LocalizedString = Field(default_factory=lambda: {"en": "", "de": "", "fr": ""})
    preparation_tips: LocalizedString = Field(default_factory=lambda: {"en": "", "de": "", "fr": ""})
    payment_methods: List[str] = Field(default_factory=list)
    opening_hours: LocalizedString = Field(default_factory=lambda: {"en": "", "de": "", "fr": ""})
    peak_hours: LocalizedString = Field(default_factory=lambda: {"en": "", "de": "", "fr": ""})
    changing_facilities: bool = False
    restrooms: Optional[bool] = None


class EventCreate(EventBase):
    pass


# Event fields that may legitimately be cleared back to null via PATCH.
NULLABLE_EVENT_FIELDS = {"end_date", "featured_until"}


class EventUpdate(BaseModel):
    title: Optional[LocalizedString] = None
    short: Optional[LocalizedString] = None
    description: Optional[LocalizedString] = None
    type: Optional[str] = None
    canton: Optional[str] = None
    town: Optional[str] = None
    category: Optional[List[str]] = None
    age_min: Optional[int] = None
    age_max: Optional[int] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    time: Optional[str] = None
    price_adult: Optional[float] = None
    price_child: Optional[float] = None
    price_label: Optional[LocalizedString] = None
    accessibility: Optional[LocalizedString] = None
    weather_fit: Optional[LocalizedString] = None
    image: Optional[str] = None
    lat: Optional[float] = None
    lng: Optional[float] = None
    bookable: Optional[bool] = None
    published: Optional[bool] = None
    featured: Optional[bool] = None
    featured_until: Optional[str] = None
    website_url: Optional[str] = None
    accessibility_wheelchair: Optional[bool] = None
    sensory_friendly: Optional[bool] = None
    free_parking: Optional[bool] = None
    sensory_notes: Optional[LocalizedString] = None
    parking: Optional[LocalizedString] = None
    food_allowed: Optional[bool] = None
    food_onsite: Optional[LocalizedString] = None
    preparation_tips: Optional[LocalizedString] = None
    payment_methods: Optional[List[str]] = None
    opening_hours: Optional[LocalizedString] = None
    peak_hours: Optional[LocalizedString] = None
    changing_facilities: Optional[bool] = None
    restrooms: Optional[bool] = None


class EventResponse(EventBase):
    id: str
    # The language of the whole description, or None where it is not clear.
    text_lang: Optional[str] = None
    # Where communes print several below each other: all of them, in order.
    text_langs: List[str] = []
    # Said by the organiser to be spoken there.
    spoken: List[str] = []
    # Where the texts differ by language: what each of them is written in.
    field_langs: Dict[str, str] = {}
    # The village, where the town is the commune: the farm of "Clervaux" is in Munshausen.
    village: str = ""
    # Only with a booking, says the text.
    must_sign_up: bool = False
    # The button "Anmelden" on the event's own page, and where it leads.
    sign_up_url: str = ""
    # The shortest way the text names, in kilometres.
    walk_km: Optional[float] = None
    created_at: str
    updated_at: str
    created_by: Optional[str] = None


class EventSummary(BaseModel):
    """Trimmed shape for list endpoints.

    List screens render a thumbnail, title, town, date and a few badges — they
    never show the long localized prose. Sending whole documents instead cost
    roughly 500 KB for 200 events; this is about a third of that. Detail screens
    fetch /api/events/{id} for the rest.

    Every field the current list screens read is here — events.tsx, explore.tsx
    and the admin list — so adding one here is required before a list screen can
    use it.
    """

    id: str
    title: LocalizedString
    short: LocalizedString
    type: str = "Event"
    canton: str
    town: str
    category: List[str] = Field(default_factory=list)
    # A stored None here means a one-sided age — "bis 12 Joer" has a maximum
    # and no minimum — and the open end is 0 or 99, not a hole. The importers
    # fill it in now, but rows written before that sit in databases this code
    # cannot reach, and an event missing its lower bound is still a perfectly
    # good event: repairing it beats dropping it, and both beat what happened —
    # a plain `int` rejected the None and every request for the whole list came
    # back 500.
    age_min: int = 0
    age_max: int = 99

    @field_validator("age_min", "age_max", mode="before")
    @classmethod
    def _open_end(cls, value, info):
        if value is None:
            return 0 if info.field_name == "age_min" else 99
        return value
    status: str = ""
    start_date: str
    end_date: Optional[str] = None
    time: str = ""
    # None when the source never stated a price. Declared as float with a 0.0
    # default, these two turned "we were not told" into "free" — and once the
    # database actually held None, the response model rejected every row and
    # /api/events returned 500. Both halves of that were one wrong type.
    price_adult: Optional[float] = None
    price_child: Optional[float] = None
    price_free: bool = False
    # The language of the whole description, or None where it is not clear.
    text_lang: Optional[str] = None
    # Where communes print several below each other: all of them, in order.
    text_langs: List[str] = []
    # Said by the organiser to be spoken there.
    spoken: List[str] = []
    # Where the texts differ by language: what each of them is written in.
    field_langs: Dict[str, str] = {}
    # The village, where the town is the commune: the farm of "Clervaux" is in Munshausen.
    village: str = ""
    # Only with a booking, says the text.
    must_sign_up: bool = False
    sign_up_url: str = ""
    walk_km: Optional[float] = None
    price_source: str = "unknown"
    # "event" when the page stated an age, "source" when only the feed's
    # default applied, "unknown" when nobody said. The app shows a note for
    # the last one instead of printing 0–99 as if it were a fact.
    age_source: str = "unknown"
    # How much of the address we actually resolved — "address", "street",
    # "locality", "commune".
    #
    # The same idea as age_source and price_source, for the one field where it
    # was missing. lat/lng are always a number, so a map draws every event as a
    # pin to the metre; but 604 of the 796 events in the list today resolved
    # only to a town or a commune, and their pin is the town's centroid. In
    # Esch that centroid is a car park beside a retirement home, and 55 events
    # sat on it looking like a venue.
    #
    # Shipping it lets the map say which pins are a place and which are a town.
    # It was not in this model at all, so the app had no way to know.
    geocode_precision: str = "unknown"
    image: str = ""
    lat: float
    lng: float
    featured: bool = False
    published: bool = True
    rating: Optional[float] = None
    rating_count: Optional[int] = None
    view_count: int = 0
    source_name: Optional[str] = None
    accessibility_wheelchair: bool = False
    sensory_friendly: bool = False
    free_parking: bool = False


# Mongo projection matching EventSummary, so the trimming happens in the
# database rather than after we've already paid to transfer the documents.
SUMMARY_PROJECTION: Dict[str, Any] = {"_id": 0, **{f: 1 for f in EventSummary.model_fields}}

# What it takes to tell two entries apart and to measure a distance.
MATCH_PROJECTION: Dict[str, Any] = {
    "_id": 0, "category": 1, "lat": 1, "lng": 1, "status": 1, **{f: 1 for f in DUPLICATE_FIELDS}
}


# The computed sort key. Never leaves the pipeline — $project drops it.
RELEVANT_FROM = "_relevant_from"


def _by_relevance(query: Dict[str, Any], today: str) -> List[Dict[str, Any]]:
    """Order events the way somebody asking "what is on" reads them.

    The key is not the start date but the first day the entry is still relevant
    seen from today: `max(start_date, today)`. Sorting by start_date alone was
    right for as long as the list held nothing but future events. The moment
    running ones were let in it put them all at the top, because something that
    has been running since 31 August carries the earliest start date in the
    database — the app opened on an August date and today's events sat nine
    rows down.

    Featured still leads. Inside a day, start_date breaks ties *descending* —
    what begins today before what has been running for weeks. The tiebreak only
    ever matters for today's bucket, because on any future day every entry in
    it starts on that day; and ascending there simply reproduced the original
    complaint, with "since 31 August" back at row one.

    The cost is honest to state: this sorts in memory, where the previous
    `find().sort()` walked pub_featured_start. With 1,435 stored events and
    804 in the default list it sits far inside Mongo's 100 MB sort budget —
    some fifty times over — and the index still serves every other query. If
    the collection ever grows by that much, the fix is a stored field rather
    than a bigger sort.
    """
    return [
        {"$match": query},
        {"$addFields": {
            RELEVANT_FROM: {
                "$cond": [{"$lt": ["$start_date", today]}, today, "$start_date"]
            }
        }},
        # The id settles ties. Dozens of events share a day, and without a last
        # word their order may differ per request — so page 2 could repeat an
        # event from page 1 and leave another out of the app entirely.
        {"$sort": {"featured": -1, RELEVANT_FROM: 1, "start_date": -1, "id": 1}},
    ]


def _summaries(docs: List[Dict[str, Any]]) -> List[EventSummary]:
    """Build the list, and let one bad row cost one row.

    `[EventSummary(**d) for d in docs]` fails the whole request when a single
    stored document is malformed, and FastAPI answers 500. That is how a
    database holding hundreds of good events produced "Server error (500)" and
    "0 Aktivitäten" in the app: one row had `age_min: None`, written by an
    importer that stored a half-stated age ("bis 12 Joer") without filling in
    the open end.

    The importers are fixed too — this is the second layer, not the fix. It
    exists because those rows are already sitting in a database this code
    cannot reach, and because a list should lose one entry rather than
    collapse. The warning names the id, so a skipped row is findable instead
    of merely absent.
    """
    out: List[EventSummary] = []
    for doc in docs:
        try:
            out.append(EventSummary(**only_known(doc)))
        except ValidationError as exc:
            logger.warning(
                "Skipping unusable event %s: %s",
                doc.get("id", "?"),
                "; ".join(
                    f"{'.'.join(str(p) for p in e['loc'])} {e['msg']}"
                    for e in exc.errors()[:3]
                ),
            )
    return out


TokenResponse.model_rebuild()


TEXT_FIELDS = ("title", "short", "description")


_KM = re.compile(r"(?<![\d.,])(\d{1,2}(?:[.,]\d)?)\s?(?:(?:[-–/,+&]|und|et|a|an|and|oder|ou)\s?\d{1,2}(?:[.,]\d)?\s?)*km\b"
                 # "15 km nördlich der Stadt" is where it is, and no walk.
                 r"(?!\s*(?:nördlich|südlich|östlich|westlich|entfernt|weg von|away|from|loin|au (?:nord|sud)|à l'(?:est|ouest)|de (?:la ville|distance)|north|south|east|west))", re.IGNORECASE)
_ON_FOOT = re.compile(r"wander|randonn|trëppel|\bmarche|\bwalk|\bhik|rundweg|sentier|spadséier|spazier|balade|promenade", re.IGNORECASE)


def _shortest_walk(doc: Dict[str, Any]) -> Optional[float]:
    """Of a walk with "6 und 12 km" the six. Only for what is outdoors on foot."""
    if "Nature" not in (doc.get("category") or []):
        return None
    said = " ".join(str(v) for field in ("title", "description") for v in (doc.get(field) or {}).values())
    if not _ON_FOOT.search(said):
        return None
    found = [float(km.replace(",", ".")) for km in _KM.findall(said)]
    return min((km for km in found if km >= 1), default=None)


def _sign_up_url(doc: Dict[str, Any]) -> str:
    """Not beside a text that says one need not: then the button is for something else.
    And not when every seat is gone."""
    if any(says_sold_out(title) for title in (doc.get("title") or {}).values()):
        return ""
    if any(no_sign_up(text) for text in (doc.get("description") or {}).values()):
        return ""
    return doc.get("sign_up_url") or ""


def _languages(doc: Dict[str, Any]) -> Dict[str, Any]:
    """What the description is written in, and what is spoken there. Written in
    several by an editor, everybody reads their own and nothing is said."""
    by_field = {field: text for field, text in (doc.get("description") or {}).items() if text}
    texts = set(by_field.values())
    found = languages_in(next(iter(texts))) if len(texts) == 1 else []
    # A house with a German and a French page and no English one: whoever reads
    # English gets the German text, and has to be told.
    apart = {field: known[0] for field, text in by_field.items() if len(known := languages_in(text)) == 1} if len(texts) > 1 else {}
    titles, prose = doc.get("title") or {}, doc.get("description") or {}
    spoken = next((said for field in ("de", "fr", "en") if (said := spoken_there(titles.get(field), prose.get(field)))), [])
    return {"text_lang": found[0] if len(found) == 1 else None, "text_langs": found if len(found) > 1 else [],
            "spoken": spoken, "field_langs": apart, "must_sign_up": any(must_sign_up(text) for text in texts), "walk_km": _shortest_walk(doc)}


def _in_their_language(doc: Dict[str, Any], pages: Dict[str, Dict[str, Any]]) -> Dict[str, Any]:
    """The event with the words of the house's own page in each language.

    Every page is stored as an entry of its own, whose text stands in all three
    fields. One card is shown for them, and it used to speak German only.
    """
    if not pages:
        return doc
    out = dict(doc)
    for name in TEXT_FIELDS:
        texts = dict(doc.get(name) or {})
        for lang, page in pages.items():
            if lang in texts and (page.get(name) or {}).get(lang):
                texts[lang] = page[name][lang]
        if texts:
            out[name] = texts
    return out


def _event_to_response(doc: Dict[str, Any]) -> EventResponse:
    doc = only_known(doc)
    return EventResponse(
        id=doc["id"],
        title=doc["title"],
        short=doc["short"],
        description=doc["description"],
        type=doc.get("type", "Event"),
        canton=doc["canton"],
        town=doc["town"],
        sign_up_url=_sign_up_url(doc),
        village=doc.get("village") or "",
        venue=doc.get("venue") or "",
        venue_address=doc.get("venue_address") or "",
        geocode_precision=doc.get("geocode_precision") or "unknown",
        status=doc.get("status") or "",
        category=doc.get("category", []),
        age_min=doc.get("age_min", 0),
        age_max=doc.get("age_max", 99),
        start_date=doc["start_date"],
        end_date=doc.get("end_date"),
        time=doc.get("time", ""),
        # No 0.0 default: a missing price is unknown, and defaulting it here
        # would put the "free" claim back after the model stopped allowing it.
        price_adult=doc.get("price_adult"),
        price_child=doc.get("price_child"),
        price_free=bool(doc.get("price_free", False)),
        price_source=doc.get("price_source", "unknown"),
        **_languages(doc),
        age_source=doc.get("age_source", "unknown"),
        price_label=doc["price_label"],
        accessibility=doc["accessibility"],
        weather_fit=doc["weather_fit"],
        image=doc.get("image", ""),
        lat=doc["lat"],
        lng=doc["lng"],
        bookable=doc.get("bookable", False),
        published=doc.get("published", True),
        rating=doc.get("rating"),
        rating_count=doc.get("rating_count"),
        featured=doc.get("featured", False),
        featured_until=doc.get("featured_until"),
        view_count=doc.get("view_count", 0),
        source_id=doc.get("source_id"),
        source_name=doc.get("source_name"),
        external_id=doc.get("external_id"),
        website_url=doc.get("website_url", ""),
        accessibility_wheelchair=doc.get("accessibility_wheelchair", False),
        sensory_friendly=doc.get("sensory_friendly", False),
        free_parking=doc.get("free_parking", False),
        sensory_notes=doc.get("sensory_notes") or {"en": "", "de": "", "fr": ""},
        parking=doc.get("parking") or {"en": "", "de": "", "fr": ""},
        food_allowed=doc.get("food_allowed"),
        food_onsite=doc.get("food_onsite") or {"en": "", "de": "", "fr": ""},
        preparation_tips=doc.get("preparation_tips") or {"en": "", "de": "", "fr": ""},
        payment_methods=doc.get("payment_methods", []),
        opening_hours=doc.get("opening_hours") or {"en": "", "de": "", "fr": ""},
        peak_hours=doc.get("peak_hours") or {"en": "", "de": "", "fr": ""},
        changing_facilities=doc.get("changing_facilities", False),
        restrooms=doc.get("restrooms"),
        created_at=doc["created_at"],
        updated_at=doc["updated_at"],
        created_by=doc.get("created_by"),
    )


# ---- Source models ----
class SourceBase(BaseModel):
    name: str
    kind: Literal["ical", "data_public_lu", "html_scraper", "json_ld", "sitemap", "agenda", "eltereforum", "prabbeli", "kids_in_lux", "visit_luxembourg"]
    url: str
    active: bool = True
    canton_default: str = "Luxembourg"
    town_default: str = "Luxembourg"
    category_default: List[str] = Field(default_factory=lambda: ["Culture"])
    age_min_default: int = 0
    age_max_default: int = 99
    lat_default: float = 49.6116
    lng_default: float = 6.1319
    image_default: str = ""
    selectors: Optional[Dict[str, str]] = None


class SourceCreate(SourceBase):
    pass


class SourceUpdate(BaseModel):
    name: Optional[str] = None
    kind: Optional[Literal["ical", "data_public_lu", "html_scraper", "json_ld", "sitemap", "agenda", "eltereforum", "prabbeli", "kids_in_lux", "visit_luxembourg"]] = None
    url: Optional[str] = None
    active: Optional[bool] = None
    canton_default: Optional[str] = None
    town_default: Optional[str] = None
    category_default: Optional[List[str]] = None
    age_min_default: Optional[int] = None
    age_max_default: Optional[int] = None
    lat_default: Optional[float] = None
    lng_default: Optional[float] = None
    image_default: Optional[str] = None
    selectors: Optional[Dict[str, str]] = None


class SourceResponse(SourceBase):
    id: str
    created_at: str
    last_run_at: Optional[str] = None
    last_status: Optional[str] = None
    last_error: Optional[str] = None
    last_imported_count: Optional[int] = None
    last_skipped_count: Optional[int] = None
    # inserted + skipped: what the page yielded before any filtering. Zero of
    # both means nothing was parsed, which under a plain "ok" looks the same as
    # a quiet week — the admin console needs to tell the two apart.
    last_seen_count: Optional[int] = None
    empty_runs: Optional[int] = None


def _source_to_response(doc: Dict[str, Any]) -> SourceResponse:
    return SourceResponse(**{k: v for k, v in doc.items() if k != "_id"})


# ---------------------------------------------------------------------------
# Auth dependencies
# ---------------------------------------------------------------------------
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login", auto_error=False)


async def get_current_user(token: Optional[str] = Depends(oauth2_scheme)) -> Dict[str, Any]:
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated"
        )

    # Path 1: Google-Auth session token — look up in user_sessions collection.
    session = await db.user_sessions.find_one({"session_token": token}, {"_id": 0})
    if session:
        expires_at = session.get("expires_at")
        if isinstance(expires_at, datetime):
            # Normalize to timezone-aware for comparison.
            if expires_at.tzinfo is None:
                expires_at = expires_at.replace(tzinfo=timezone.utc)
            if expires_at < datetime.now(timezone.utc):
                raise HTTPException(status_code=401, detail="Session expired")
        user = await db.users.find_one({"id": session["user_id"]}, {"_id": 0})
        if user:
            return user
        raise HTTPException(status_code=401, detail="User not found")

    # Path 2: Legacy JWT (used by admin email/password login).
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        user_id = payload.get("sub")
        if not user_id:
            raise HTTPException(status_code=401, detail="Invalid token")
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid token")

    user = await db.users.find_one({"id": user_id}, {"_id": 0})
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    return user


async def require_admin(current: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
    if current.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Admin privileges required")
    return current


# ---------------------------------------------------------------------------
# Lifespan: indexes + seed admin
# ---------------------------------------------------------------------------
# The lease and the run itself live in importer_run, because a second caller
# needs them: run_importers.py, the one-shot command launchd invokes. See the
# module docstring there for why an in-process scheduler was not enough.


async def _ensure_index(collection, keys, **opts) -> None:
    """create_index that survives an options conflict with an older index.

    Adding `unique` or a TTL to an index that already exists raises
    IndexOptionsConflict rather than migrating it. Log and carry on instead of
    failing startup — the index simply stays as it was until someone drops it.
    """
    try:
        await collection.create_index(keys, **opts)
    except OperationFailure as exc:
        logger.warning(
            "Could not create index %s on %s: %s", opts.get("name", keys), collection.name, exc
        )


@asynccontextmanager
async def lifespan(_: FastAPI):
    await db.users.create_index("email", unique=True)
    await db.users.create_index("id", unique=True)
    await db.events.create_index("id", unique=True)
    await db.events.create_index("start_date")

    # Compound indexes matching the actual list queries. Without them Mongo
    # scans on `published` and sorts the whole result set in memory.
    await _ensure_index(
        db.events,
        [("published", 1), ("featured", -1), ("start_date", 1)],
        name="pub_featured_start",
    )
    await _ensure_index(
        db.events,
        [("published", 1), ("canton", 1), ("featured", -1), ("start_date", 1)],
        name="pub_canton_featured_start",
    )
    # Category became a real server-side filter rather than something the app
    # did to whatever it had downloaded, so it is now a first-class query.
    # Multikey on the array, then the same sort as the other two.
    await _ensure_index(
        db.events,
        [("published", 1), ("category", 1), ("featured", -1), ("start_date", 1)],
        name="pub_category_featured_start",
    )
    # Backs the analytics top-events sort.
    await _ensure_index(db.events, [("published", 1), ("view_count", -1)], name="pub_viewcount")
    await db.events.create_index([("source_id", 1), ("external_id", 1)], sparse=True)

    await db.sources.create_index("id", unique=True)
    await db.event_views.create_index("event_id")
    await db.event_views.create_index("viewed_at")
    # The per-IP/minute dedup buckets carry `expires_at` but nothing ever
    # deleted them, so the collection grew without bound. This is the TTL that
    # actually reaps it.
    await _ensure_index(
        db.event_views_dedup, "expires_at", expireAfterSeconds=0, name="dedup_ttl"
    )
    await db.partners.create_index("id", unique=True)
    await db.partners.create_index("created_at")
    await db.sponsorships.create_index("session_id", unique=True)
    await db.sponsorships.create_index("event_id")
    # OSM POI collection
    await db.places.create_index("id", unique=True)
    await db.places.create_index("kind")
    await db.places.create_index("group")
    await db.places.create_index([("lat", 1), ("lng", 1)])
    # Routes are lines and have no lat/lng; they are found by the box they lie
    # in instead. Two of the four comparisons are ranges, so the index earns
    # its keep on the leading field and the rest is a cheap filter.
    await db.places.create_index([("bbox_south", 1), ("bbox_north", 1)], sparse=True)
    await db.places.create_index([("bbox_west", 1), ("bbox_east", 1)], sparse=True)
    await db.places.create_index("family_score")
    # A sign-in on its way: ten minutes at most, then the database drops it.
    await _ensure_index(db.google_logins, "expires_at", expireAfterSeconds=0, name="google_logins_ttl")
    # Google Auth session storage
    await db.user_sessions.create_index("session_token", unique=True)
    await db.user_sessions.create_index("user_id")
    # TTL index — MongoDB auto-removes rows after expires_at.
    try:
        await db.user_sessions.create_index("expires_at", expireAfterSeconds=0)
    except Exception:
        pass  # already exists with different options — non-fatal

    # Admin seeding. ADMIN_PASSWORD is the way in and the way back in, not a
    # standing instruction.
    #
    # It used to compare the variable against the stored hash on every boot and
    # overwrite the hash whenever they differed. That made the variable the only
    # possible source of the password: change it anywhere else and the next
    # restart silently undid you — which is why the console can now offer a
    # change form at all.
    #
    # What is compared instead is the *variable* against what it was last time,
    # recorded as a fingerprint. Editing it in the environment still rotates the
    # password, so a forgotten one is still recoverable; leaving it alone leaves
    # a password changed in the console alone.
    #
    # The fingerprint is a salted hash. It never has to be checked against a
    # candidate, only against itself, so nothing here can be used to test
    # guesses even by someone holding the database.
    env_fingerprint = hashlib.sha256(
        f"{ADMIN_EMAIL}:{ADMIN_PASSWORD}".encode()
    ).hexdigest()

    existing = await db.users.find_one({"email": ADMIN_EMAIL})
    if not existing:
        admin_doc = {
            "id": str(uuid.uuid4()),
            "email": ADMIN_EMAIL,
            "hashed_password": hash_password(ADMIN_PASSWORD),
            "admin_password_env_fingerprint": env_fingerprint,
            "role": "admin",
            "name": "Administrator",
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        await db.users.insert_one(admin_doc)
        logger.info("Seeded admin user %s", ADMIN_EMAIL)
    elif existing.get("admin_password_env_fingerprint") != env_fingerprint:
        await db.users.update_one(
            {"email": ADMIN_EMAIL},
            {
                "$set": {
                    "hashed_password": hash_password(ADMIN_PASSWORD),
                    "admin_password_env_fingerprint": env_fingerprint,
                    "password_rotated_at": datetime.now(timezone.utc).isoformat(),
                }
            },
        )
        logger.warning("Admin password rotated from ADMIN_PASSWORD for %s", ADMIN_EMAIL)
    else:
        logger.info("Admin user already exists: %s", ADMIN_EMAIL)

    # Background importer cron: 3x daily at 05:00, 12:00, 18:00 Europe/Luxembourg.
    # We skip the scheduler in pytest runs to keep the test suite hermetic
    # (toggle with DISABLE_SCHEDULER=1).
    scheduler: Optional[AsyncIOScheduler] = None
    if os.environ.get("DISABLE_SCHEDULER") != "1":
        from apscheduler.triggers.cron import CronTrigger

        scheduler = AsyncIOScheduler(timezone="Europe/Luxembourg")
        scheduler.add_job(
            run_once,
            CronTrigger(hour="5,12,18", minute=0, timezone="Europe/Luxembourg"),
            args=[db],
            id="importers",
            replace_existing=True,
            max_instances=1,
            coalesce=True,
        )
        scheduler.start()
        logger.info("Importer scheduler started (3x daily: 05:00, 12:00, 18:00 Europe/Luxembourg)")

    try:
        yield
    finally:
        if scheduler:
            scheduler.shutdown(wait=False)
        client.close()


# ---------------------------------------------------------------------------
# App
# ---------------------------------------------------------------------------
limiter = Limiter(key_func=get_remote_address)
app = FastAPI(lifespan=lifespan, title="Wat Elo? API")
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

def _if_none_match_matches(header: Optional[str], etag: str) -> bool:
    """RFC 7232 comparison for If-None-Match.

    A literal string compare is not enough. Proxies rewrite a strong ETag into
    its weak form when they re-encode the body — Cloudflare does exactly this in
    front of this API — and clients echo back whatever they received. So the
    server would emit `"abc"`, the client would return `W/"abc"`, the compare
    would fail, and the 304 path never fired in production even though it worked
    against the container directly.

    Also handles the comma-separated list and `*` that the header allows.
    """
    if not header:
        return False
    candidates = [c.strip() for c in header.split(",") if c.strip()]
    if "*" in candidates:
        return True

    def unweak(tag: str) -> str:
        return tag[2:] if tag.startswith("W/") else tag

    return any(unweak(c) == unweak(etag) for c in candidates)


class ETagMiddleware(BaseHTTPMiddleware):
    """Strong ETag on GET responses, answering If-None-Match with a 304.

    The event list barely changes between app launches, but every pull-to-refresh
    re-downloaded the whole payload because nothing on the response said
    otherwise. Hashing the rendered body is enough here — the payloads are small
    and already buffered.
    """

    async def dispatch(self, request: Request, call_next):
        response = await call_next(request)
        if request.method != "GET" or response.status_code != 200:
            return response
        if not hasattr(response, "body_iterator"):
            return response

        body = b"".join([chunk async for chunk in response.body_iterator])
        etag = '"%s"' % hashlib.sha256(body).hexdigest()[:32]

        headers = MutableHeaders(raw=list(response.raw_headers))
        headers["ETag"] = etag
        headers.setdefault("Cache-Control", "private, max-age=60, must-revalidate")
        del headers["content-length"]  # recomputed by Response below

        if _if_none_match_matches(request.headers.get("if-none-match"), etag):
            return Response(status_code=304, headers=dict(headers))
        return Response(content=body, status_code=200, headers=dict(headers))


# Middleware order matters: add_middleware puts the newest one outermost, so
# this registers as CORS(GZip(ETag(app))). ETag therefore hashes the raw JSON
# rather than the compressed bytes — keeping the tag stable across encodings —
# and CORS still decorates 304 responses.
app.add_middleware(ETagMiddleware)
app.add_middleware(GZipMiddleware, minimum_size=1024)

if CORS_ORIGINS == ["*"]:
    logger.warning("CORS_ORIGINS not set — allowing every origin. Set it in production.")

# allow_credentials stays False: auth is a Bearer token, never a cookie, and
# browsers reject `allow_origins=["*"]` combined with credentials anyway, so the
# previous pairing was both permissive and non-functional.
app.add_middleware(
    CORSMiddleware,
    allow_credentials=False,
    allow_origins=CORS_ORIGINS,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------
@app.get("/api/")
async def root():
    return {"service": "Wat Elo? API", "version": "1.0"}


# ---- Auth ----
class PasswordChangeRequest(BaseModel):
    current_password: str
    new_password: str


# Short enough not to be a nuisance, long enough that guessing is hopeless
# against a 5/minute limit. Nothing longer is enforced: a passphrase someone
# will actually remember beats a short one they write on a sticky note.
MIN_PASSWORD_LENGTH = 12


@app.post("/api/admin/password", status_code=204)
@limiter.limit("5/minute")
async def change_admin_password(
    request: Request,
    body: PasswordChangeRequest = Body(...),
    user: Dict[str, Any] = Depends(require_admin),
):
    """Change the signed-in admin's password.

    The current password is required even though the caller already holds a
    valid token. A token lives seven days and travels in browser storage; an
    unattended console should not be enough to lock the owner out of their own
    admin account.

    This survives a restart. The boot code used to overwrite the stored hash
    whenever it differed from ADMIN_PASSWORD, which would have undone this at
    the next deploy; it now rotates only when the variable itself changes, so
    the environment stays the way back in without being a standing order.

    Neither password is logged, not even its length.
    """
    stored = await db.users.find_one({"id": user["id"]})
    if not stored or not verify_password(body.current_password, stored.get("hashed_password", "")):
        raise HTTPException(status_code=403, detail="Current password is not correct")

    new = body.new_password
    if len(new) < MIN_PASSWORD_LENGTH:
        raise HTTPException(
            status_code=400,
            detail=f"New password must be at least {MIN_PASSWORD_LENGTH} characters",
        )
    if verify_password(new, stored.get("hashed_password", "")):
        raise HTTPException(status_code=400, detail="New password must differ from the old one")

    await db.users.update_one(
        {"id": user["id"]},
        {"$set": {
            "hashed_password": hash_password(new),
            "password_changed_at": datetime.now(timezone.utc).isoformat(),
        }},
    )
    logger.info("Admin password changed via the console for %s", stored.get("email"))
    return Response(status_code=204)


@app.post("/api/auth/login", response_model=TokenResponse)
@limiter.limit("10/minute")
async def login(request: Request, body: LoginRequest = Body(...)):
    user = await db.users.find_one({"email": body.email.lower()}, {"_id": 0})
    if not user or not verify_password(body.password, user["hashed_password"]):
        raise HTTPException(status_code=401, detail="Incorrect email or password")
    token = create_access_token(user["id"], user["role"])
    return TokenResponse(
        access_token=token,
        user=UserResponse(
            id=user["id"], email=user["email"], role=user["role"], name=user.get("name")
        ),
    )


@app.get("/api/auth/me", response_model=UserResponse)
async def me(current: Dict[str, Any] = Depends(get_current_user)):
    return UserResponse(
        id=current["id"],
        email=current["email"],
        role=current["role"],
        name=current.get("name"),
    )


# ---------------------------------------------------------------------------
# Signing in with Google. How it goes is told in google_login.py.
# ---------------------------------------------------------------------------
class GoogleStartRequest(BaseModel):
    return_to: str = Field(max_length=300)


class GoogleSessionRequest(BaseModel):
    session_id: str = Field(min_length=1, max_length=200)
    key: str = Field(min_length=1, max_length=200)


class GoogleAuthUser(BaseModel):
    id: str
    email: str
    name: Optional[str] = None
    role: str = "user"


class GoogleSessionResponse(BaseModel):
    session_token: str
    user: GoogleAuthUser


# Optional: everything else in the app works without them, so the server starts
# and only the sign-in refuses, saying what is missing.
GOOGLE_CLIENT_ID = os.environ.get("GOOGLE_CLIENT_ID", "").strip()
GOOGLE_CLIENT_SECRET = os.environ.get("GOOGLE_CLIENT_SECRET", "").strip()
# Exactly as entered at Google, letter by letter.
GOOGLE_REDIRECT_URI = os.environ.get("GOOGLE_REDIRECT_URI", "").strip() or "http://localhost:8001/api/auth/google/callback"


def _in_minutes(minutes: int) -> datetime:
    return datetime.now(timezone.utc) + timedelta(minutes=minutes)


@app.post("/api/auth/google/start")
@limiter.limit("10/minute")
async def google_start(request: Request, body: GoogleStartRequest = Body(...)):
    missing = [name for name, value in (("GOOGLE_CLIENT_ID", GOOGLE_CLIENT_ID), ("GOOGLE_CLIENT_SECRET", GOOGLE_CLIENT_SECRET)) if not value]
    if missing:
        # 503, not 500: configured out, not broken.
        raise HTTPException(status_code=503, detail=f"Google sign-in is not configured on this server ({', '.join(missing)} unset).")
    if not google_login.may_return_to(body.return_to, [FRONTEND_URL, *CORS_ORIGINS]):
        raise HTTPException(status_code=400, detail="This address is not part of the app")
    state, nonce, verifier, key = (secrets.token_urlsafe(32) for _ in range(4))
    await db.google_logins.insert_one({
        "_id": google_login.hashed(state), "step": "asked", "return_to": body.return_to, "nonce": nonce,
        "verifier": verifier, "key": google_login.hashed(key), "expires_at": _in_minutes(10),
    })
    return {"url": google_login.authorize_url(GOOGLE_CLIENT_ID, GOOGLE_REDIRECT_URI, state, nonce, verifier), "key": key}


@app.get("/api/auth/google/callback", include_in_schema=False)
@limiter.limit("20/minute")
async def google_callback(request: Request, state: str = "", code: str = "", error: str = ""):
    """Where Google sends the reader. Never shows a page unless it does not know where to go."""
    asked = await db.google_logins.find_one_and_delete(
        {"_id": google_login.hashed(state), "step": "asked", "expires_at": {"$gt": datetime.now(timezone.utc)}})
    if not asked:
        return Response("Wat Elo?\n\nDës Umeldung ass ofgelaf. Probéier et w.e.g. an der App nach eng Kéier.\n"
                        "Diese Anmeldung ist abgelaufen. Bitte versuche es in der App noch einmal.\n"
                        "Cette connexion a expiré. Veuillez réessayer dans l'application.\n",
                        status_code=400, media_type="text/plain; charset=utf-8", headers={"Cache-Control": "no-store"})

    def back(name: str, value: str) -> Response:
        return Response(status_code=303, headers={
            "Location": google_login.with_answer(asked["return_to"], name, value),
            "Cache-Control": "no-store", "Referrer-Policy": "no-referrer"})

    if error == "access_denied":
        return back("login_error", "cancelled")
    try:
        if not code:
            raise google_login.LoginRefused("no code")
        who = await google_login.fetch_identity(
            code, asked["verifier"], asked["nonce"],
            client_id=GOOGLE_CLIENT_ID, client_secret=GOOGLE_CLIENT_SECRET, redirect_uri=GOOGLE_REDIRECT_URI)
    except google_login.LoginRefused as exc:
        logger.warning("Google sign-in refused: %s", exc)
        return back("login_error", "failed")
    session_id = secrets.token_urlsafe(32)
    await db.google_logins.insert_one({
        "_id": google_login.hashed(session_id), "step": "answered", "key": asked["key"],
        "sub": who.sub, "email": who.email, "name": who.name, "expires_at": _in_minutes(3),
    })
    return back("session_id", session_id)


async def _google_user(sub: str, email: str, name: str) -> Dict[str, Any]:
    """The reader's row, made on the first visit. Google's number for the account
    is what identifies it; an address can change hands."""
    now = datetime.now(timezone.utc).isoformat()
    user = await db.users.find_one({"google_sub": sub}, {"_id": 0})
    if not user:
        user = await db.users.find_one({"email": email}, {"_id": 0})
        if user and user.get("google_sub"):
            raise HTTPException(status_code=409, detail="This address belongs to another account")
    # The editors' account has a password and only that door.
    if (user or {}).get("role") == "admin" or email == (ADMIN_EMAIL or "").lower():
        raise HTTPException(status_code=403, detail="The admin account signs in with its password")
    if user:
        name = name or user.get("name") or ""
        await db.users.update_one({"id": user["id"]}, {"$set": {"google_sub": sub, "name": name, "last_login_at": now}, "$unset": {"picture": ""}})
        return {**user, "name": name}
    user = {"id": f"user_{uuid.uuid4().hex[:12]}", "email": email, "name": name, "provider": "google", "google_sub": sub,
            "role": "user", "hashed_password": "", "created_at": now, "last_login_at": now}
    try:
        await db.users.insert_one({**user})
    except DuplicateKeyError:
        raise HTTPException(status_code=409, detail="Please try again")
    return user


@app.post("/api/auth/session", response_model=GoogleSessionResponse)
@limiter.limit("10/minute")
async def exchange_google_session(request: Request, body: GoogleSessionRequest = Body(...)):
    """Redeem the one-time code, together with the key of the app that began."""
    answered = await db.google_logins.find_one_and_delete({
        "_id": google_login.hashed(body.session_id.strip()), "step": "answered",
        "key": google_login.hashed(body.key), "expires_at": {"$gt": datetime.now(timezone.utc)}})
    if not answered:
        raise HTTPException(status_code=401, detail="Invalid or expired session")
    user = await _google_user(answered["sub"], answered["email"], answered["name"])
    now = datetime.now(timezone.utc)
    token = secrets.token_urlsafe(32)
    await db.user_sessions.insert_one({"session_token": token, "user_id": user["id"], "created_at": now, "expires_at": now + timedelta(days=7)})
    return GoogleSessionResponse(session_token=token, user=GoogleAuthUser(
        id=user["id"], email=user["email"], name=user.get("name") or None, role=user.get("role", "user")))


@app.post("/api/auth/logout", status_code=204)
async def logout(current: Dict[str, Any] = Depends(get_current_user),
                  token: Optional[str] = Depends(oauth2_scheme)):
    """Invalidate the current session token (if it's a Google session)."""
    if token:
        await db.user_sessions.delete_one({"session_token": token})
    return None


@app.delete("/api/auth/me", status_code=204)
async def delete_my_account(current: Dict[str, Any] = Depends(get_current_user)):
    """GDPR / Apple App Store requirement: user-initiated permanent account deletion.

    Removes the user's row, all of their sessions, and any personal data
    they created. Public content (events they submitted, bookings that
    reference partner venues) is anonymised — the `created_by` field is
    replaced with 'deleted_user', not deleted, so downstream analytics
    stay consistent.
    """
    # The seed admin account does not go this way. Asked first: refusing after
    # the clean-up had already cut the sessions and renamed the events.
    if current.get("email", "").lower() == (ADMIN_EMAIL or "").lower():
        raise HTTPException(status_code=400,
                             detail="Admin account cannot be deleted this way.")
    uid = current["id"]
    # Anonymise anything they created but keep the content itself.
    await db.events.update_many(
        {"created_by": uid},
        {"$set": {"created_by": "deleted_user"}},
    )
    await db.users.delete_one({"id": uid})
    # The sessions last. They went first, and when a later step failed the
    # account was still there with nobody signed in who could ask again.
    await db.user_sessions.delete_many({"user_id": uid})
    return None


# ---- Public events ----
# The calendar this app answers in.
#
# "Today" was `datetime.now(timezone.utc).date()`, which is a different day
# from the reader's between midnight and 01:00 or 02:00 local time. For that
# hour the list kept yesterday's events and the app, which works in the
# device's own calendar, labelled them as having started yesterday — two
# answers to the same question, both defensible, neither agreeing. The app is
# for Luxembourg; its day is Luxembourg's day. The importer scheduler already
# runs on this clock.
LOCAL_TZ = ZoneInfo("Europe/Luxembourg")


def today_here() -> str:
    return datetime.now(LOCAL_TZ).date().isoformat()


def _still_current(today: str) -> Dict[str, Any]:
    """The filter for "this has not finished yet".

    `upcoming` used to mean `start_date >= today`, which quietly says that an
    event is over the day after it begins. For most entries that is true. For
    135 of them it is not, and the ones it got wrong were the ones that matter
    most to a family looking for something to do: "Mount vum Bongert" runs the
    whole of October, the Actionbound trail in Reisdorf likewise, an exhibition
    for six weeks. Nine events were running on the day this was written and
    none of them was in the app — one of them had been invisible since August.

    So the question is not when an event started but whether it has ended:

      * it states an end, and that end has not passed, or
      * it states no end, and it begins today or later.

    The second clause had three days of grace until December 2026: a guess that
    kept a street party visible through the weekend it probably still ran in.
    What it mostly kept were evenings that were over. On 27 December fourteen of
    the first thirty rows had finished, and the app dated them "27 DEZ", because
    something that started earlier is shown under today. A family could have
    stood at a locked door. So now it errs the other way, on purpose: a festival
    that never says it lasts three days leaves the list after its first.

    `end_date: None` also matches documents where the field is absent, which is
    what Mongo does with a null equality and what we want here.
    """
    return {
        "$or": [
            {"end_date": {"$gte": today}},
            {"end_date": None, "start_date": {"$gte": today}},
        ]
    }


def _events_query(
    *,
    canton: Optional[str],
    category: Optional[List[str]],
    type_: Optional[str],
    age_min: Optional[int],
    age_max: Optional[int],
    wheelchair: bool,
    sensory: bool,
    free_parking: bool,
    date_from: Optional[str],
    date_to: Optional[str],
    q: Optional[str],
    upcoming: bool,
    near: Optional[Tuple[float, float]] = None,
    radius_km: float = 10.0,
) -> Dict[str, Any]:
    """The filter the list screens were applying by hand, in Mongo's language.

    All of this used to happen in the app, on whatever had been downloaded —
    which was 200 events out of 479. Choosing "Playgrounds" searched 200 rows
    and returned what happened to be among them; the endpoint did not even
    accept the parameter, so `?category=Playgrounds` was silently dropped and
    answered with everything.

    Two of these are easy to get backwards, so they are spelled out:

    * The three family-needs switches only ever *narrow*. `wheelchair=false`
      means "do not care", never "only events without wheelchair access" — the
      app's toggles are off by default, and reading them as an exclusion would
      hide most of the calendar the moment somebody left one alone.
    * Ages *overlap*, they are not contained. An event for 4-to-10-year-olds
      belongs in a search for "0-3"'s siblings only if the ranges actually
      meet, which is `age_min <= wanted_max and age_max >= wanted_min`.
    """
    query: Dict[str, Any] = {"published": True}
    if near is not None:
        # Only the enclosing box goes into Mongo; the caller measures the real
        # circle afterwards. See backend/geo.py for why the box alone is not
        # good enough — its corners are 41 % further out than the radius asked
        # for, which is how a place 13.2 km away came back from a 10 km search.
        query.update(bounding_box(near[0], near[1], radius_km))
    if canton:
        query["canton"] = canton
    if category:
        query["category"] = {"$in": category}
    if type_:
        query["type"] = type_

    if age_min is not None or age_max is not None:
        # Overlap, both directions. See the note above.
        if age_max is not None:
            query["age_min"] = {"$lte": age_max}
        if age_min is not None:
            query["age_max"] = {"$gte": age_min}

    # Only ever narrowing — never "show me the inaccessible ones".
    for flag, field in (
        (wheelchair, "accessibility_wheelchair"),
        (sensory, "sensory_friendly"),
        (free_parking, "free_parking"),
    ):
        if flag:
            query[field] = True

    start: Dict[str, str] = {}
    if upcoming and not date_from:
        # An explicit window wins over the general "not over yet" — somebody
        # asking for last March wants last March.
        query.update(_still_current(today_here()))
    if date_from:
        start["$gte"] = date_from
    if date_to:
        start["$lte"] = date_to
    if start:
        query["start_date"] = start

    if q:
        # Substring, case-insensitive, over the same fields the app searched:
        # the title and teaser in every language, plus the town. re.escape
        # matters — this is caller-supplied text going into a regex, and
        # without it a stray "(" is a 500 and ".*.*.*" is a way to make the
        # database work very hard.
        needle = re.escape(q.strip())
        if needle:
            # en/de/fr and not lb: the backend's LocalizedString has three
            # languages, and no stored event carries a Luxembourgish title —
            # checked against all 528. The app translates its own interface
            # into Lëtzebuergesch, but event text arrives in the language the
            # source wrote it in. Searching `title.lb` would be a branch that
            # can never match.
            fields = [f"{part}.{lang}" for part in ("title", "short")
                      for lang in ("en", "de", "fr")] + ["town"]
            query["$or"] = [{f: {"$regex": needle, "$options": "i"}} for f in fields]

    return query


@app.get("/api/events", response_model=List[EventSummary])
async def list_events(
    response: Response,
    canton: Optional[str] = None,
    category: Optional[List[str]] = Query(None),
    type: Optional[str] = Query(None),
    age_min: Optional[int] = Query(None, ge=0, le=99),
    age_max: Optional[int] = Query(None, ge=0, le=99),
    wheelchair: bool = False,
    sensory: bool = False,
    free_parking: bool = False,
    date_from: Optional[str] = Query(None, pattern=r"^\d{4}-\d{2}-\d{2}$"),
    date_to: Optional[str] = Query(None, pattern=r"^\d{4}-\d{2}-\d{2}$"),
    q: Optional[str] = Query(None, max_length=80),
    upcoming: bool = True,
    near_lat: Optional[float] = Query(None, ge=-90, le=90),
    near_lng: Optional[float] = Query(None, ge=-180, le=180),
    radius_km: float = Query(25.0, gt=0, le=MAX_RADIUS_KM),
    limit: int = Query(100, ge=1, le=200),
    skip: int = Query(0, ge=0),
):
    """Paginated, filtered event list in the trimmed EventSummary shape.

    `limit` is capped: it used to be an unbounded caller-supplied number, so a
    single `?limit=1000000` could force a full-collection scan and serialize the
    lot. The total goes out in X-Total-Count so clients can page — and paging
    is the point, because the cap is below the number of events we hold.

    A position *narrows* the list and never reorders it. The date stays in
    charge: sorting an agenda by distance would put a concert three months away
    two streets from the door above tomorrow's village fete, and somebody
    opening the events tab is asking what is on, not what is closest. Places
    are the other way round, and are sorted by distance.
    """
    near = None if near_lat is None or near_lng is None else (near_lat, near_lng)

    query = _events_query(
        canton=canton, category=category, type_=type,
        age_min=age_min, age_max=age_max,
        wheelchair=wheelchair, sensory=sensory, free_parking=free_parking,
        date_from=date_from, date_to=date_to, q=q, upcoming=upcoming,
        near=near, radius_km=radius_km,
    )

    today = today_here()

    # Everything that matches is read once, in a trimmed form, before the page
    # is cut. Two things need the whole set: folding duplicates, and the exact
    # circle, which the corners of the search box overshoot. Doing either after
    # the cut would make X-Total-Count promise rows that then disappear — and
    # paging against a wrong total is how a list repeats one event and never
    # shows another. `upcoming` keeps this at around 800 rows.
    matches = await db.events.aggregate(
        _by_relevance(query, today) + [{"$project": MATCH_PROJECTION}]
    ).to_list(length=None)
    if near is not None:
        matches = [doc for _, doc in
                   within_radius(matches, near[0], near[1], radius_km, sort=False)]
    # The glass collection and the general assemblies stay reachable by link and
    # in the admin list; they are just not suggestions for a family.
    # An event called off stays, and says so: somebody may have planned for it.
    # One whose page has vanished does not.
    matches = folded(
        m for m in matches if m.get("status") != "gone" and not is_notice(m.get("title"))
    )
    response.headers["X-Total-Count"] = str(len(matches))

    shown = {best["id"]: (best, pages) for best, pages in matches[skip:skip + limit]}
    docs = await db.events.find(
        {"id": {"$in": list(shown)}, "published": True}, SUMMARY_PROJECTION
    ).to_list(length=limit)
    place = {event_id: i for i, event_id in enumerate(shown)}
    for doc in docs:
        best, pages = shown[doc["id"]]
        # Judged by the whole text, which the list itself does not carry.
        languages = _languages(_in_their_language(best, pages))
        doc.update(_in_their_language(doc, pages), **languages)
        doc["sign_up_url"] = _sign_up_url({**best, "sign_up_url": doc.get("sign_up_url")})
    return _summaries(sorted(docs, key=lambda doc: place[doc["id"]]))


async def _with_its_pages(doc: Dict[str, Any]) -> Dict[str, Any]:
    """The event in the words of its other pages, as the list shows it."""
    if not doc.get("source_id") or not str(doc.get("external_id") or "").startswith("http"):
        return doc
    rows = await db.events.find(
        {"source_id": doc["source_id"], "start_date": doc["start_date"], "published": True, "status": {"$ne": "gone"}},
        MATCH_PROJECTION).to_list(length=200)
    for best, pages in folded(rows):
        if best["id"] == doc["id"]:
            return _in_their_language(doc, pages)
    return doc


@app.get("/api/events/{event_id}", response_model=EventResponse)
async def get_event(event_id: str):
    doc = await db.events.find_one({"id": event_id, "published": True}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Event not found")
    if not str(doc.get("external_id") or "").startswith("http") and not doc.get("website_url"):
        # Found in a list without pages of its own: then the list is the source.
        source = await db.sources.find_one({"id": doc.get("source_id")}, {"_id": 0, "url": 1}) or {}
        doc["website_url"] = source.get("url") or ""
    return _event_to_response(await _with_its_pages(doc))


@app.get("/api/events/{event_id}/calendar.ics")
async def get_event_calendar(event_id: str, lang: str = "de"):
    """The event as a file every phone's own calendar opens."""
    doc = await db.events.find_one({"id": event_id, "published": True}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Event not found")
    return Response(event_ics(only_known(await _with_its_pages(doc)), lang), media_type="text/calendar",
                    headers={"Content-Disposition": 'inline; filename="event.ics"'})


def _hash_ip(ip: str) -> str:
    """Stable pseudonym for a viewer IP.

    Python's builtin hash() is salted per process, so `str(hash(ip))` produced a
    different value after every restart — useless as a pseudonym and not a hash
    anyone should rely on.
    """
    return hashlib.sha256(f"{VIEW_IP_SALT}:{ip}".encode("utf-8")).hexdigest()[:16]


@app.post("/api/events/{event_id}/view", status_code=204)
async def event_view(event_id: str, request: Request):
    # Fire-and-forget ping. We count anonymous views but rate-limit per IP+event
    # so a refresh loop can't inflate stats. The upsert *is* the dedup: one
    # atomic operation instead of find-then-insert, which two concurrent
    # requests could both pass.
    now = datetime.now(timezone.utc)
    ip_hash = _hash_ip(get_remote_address(request))
    bucket_id = f"{event_id}:{ip_hash}:{now:%Y%m%d%H%M}"
    result = await db.event_views_dedup.update_one(
        {"_id": bucket_id},
        {"$setOnInsert": {"expires_at": now + timedelta(hours=1)}},
        upsert=True,
    )
    if result.upserted_id is None:
        return  # already counted this IP for this event in this minute

    counted = await db.events.update_one({"id": event_id}, {"$inc": {"view_count": 1}})
    if counted.matched_count == 0:
        return  # unknown event — don't log a view for it
    await db.event_views.insert_one(
        {
            "event_id": event_id,
            # A real BSON date, not an ISO string: TTL indexes only expire date
            # fields, so the string form could never be reaped.
            "viewed_at": now,
            "ip_hash": ip_hash,
        }
    )


# ---- Admin events ----
@app.get("/api/admin/events", response_model=List[EventSummary])
async def admin_list_events(
    response: Response,
    limit: int = Query(200, ge=1, le=500),
    skip: int = Query(0, ge=0),
    _: Dict[str, Any] = Depends(require_admin),
):
    cursor = db.events.find({}, SUMMARY_PROJECTION).sort([("start_date", 1), ("id", 1)]).skip(skip).limit(limit)
    docs, total = await asyncio.gather(
        cursor.to_list(length=limit),
        db.events.count_documents({}),
    )
    response.headers["X-Total-Count"] = str(total)
    return _summaries(docs)


@app.get("/api/admin/events/{event_id}", response_model=EventResponse)
async def admin_get_event(event_id: str, _: Dict[str, Any] = Depends(require_admin)):
    """Full document for the admin editor.

    The editor used to pull the whole list and find its event client-side, which
    is what forced the admin list to carry full documents.
    """
    doc = await db.events.find_one({"id": event_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Event not found")
    return _event_to_response(doc)


@app.post("/api/admin/events", response_model=EventResponse, status_code=201)
async def admin_create_event(
    body: EventCreate, admin: Dict[str, Any] = Depends(require_admin)
):
    now = datetime.now(timezone.utc).isoformat()
    doc = {
        **body.model_dump(),
        "id": str(uuid.uuid4()),
        "created_at": now,
        "updated_at": now,
        "created_by": admin["id"],
    }
    if (body.age_min, body.age_max) != (0, 99):
        doc["age_source"] = "event"   # typed in by hand, so somebody stated it
    await db.events.insert_one(doc)
    doc.pop("_id", None)
    return _event_to_response(doc)


@app.patch("/api/admin/events/{event_id}", response_model=EventResponse)
async def admin_update_event(
    event_id: str,
    body: EventUpdate,
    _: Dict[str, Any] = Depends(require_admin),
):
    # exclude_unset already drops fields the client didn't send, so an explicit
    # null is a deliberate "clear this". Dropping every None meant end_date and
    # featured_until could be set but never un-set.
    updates = {
        k: v
        for k, v in body.model_dump(exclude_unset=True).items()
        if v is not None or k in NULLABLE_EVENT_FIELDS
    }
    if not updates:
        raise HTTPException(status_code=400, detail="No fields to update")
    # An age an editor changed is a stated one. Without this it stayed marked as
    # an estimate, and the app went on saying that nobody had given an age. The
    # editor sends the whole form, so unchanged numbers prove nothing.
    ages = {k: updates[k] for k in ("age_min", "age_max") if k in updates}
    if ages:
        before = await db.events.find_one({"id": event_id}, {"_id": 0, "age_min": 1, "age_max": 1}) or {}
        if any(before.get(k, 0 if k == "age_min" else 99) != v for k, v in ages.items()):
            updates["age_source"] = "event"
    updates["updated_at"] = datetime.now(timezone.utc).isoformat()
    result = await db.events.find_one_and_update(
        {"id": event_id},
        {"$set": updates},
        return_document=True,
        projection={"_id": 0},
    )
    if not result:
        raise HTTPException(status_code=404, detail="Event not found")
    return _event_to_response(result)


@app.delete("/api/admin/events/{event_id}", status_code=204)
async def admin_delete_event(
    event_id: str, _: Dict[str, Any] = Depends(require_admin)
):
    result = await db.events.delete_one({"id": event_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Event not found")


# ---------------------------------------------------------------------------
# Partner submissions + Stripe sponsored slots
# ---------------------------------------------------------------------------
class PartnerCreate(BaseModel):
    name: str
    venue: str
    email: EmailStr
    website: Optional[str] = ""
    instagram: Optional[str] = ""
    facebook: Optional[str] = ""
    message: Optional[str] = ""


@app.post("/api/partners", status_code=201)
@limiter.limit("5/minute")
async def submit_partner(request: Request, body: PartnerCreate = Body(...)):
    doc = {
        **body.model_dump(),
        "id": str(uuid.uuid4()),
        "status": "pending",
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.partners.insert_one(doc)
    return {"id": doc["id"], "status": "pending"}


@app.get("/api/admin/partners")
async def admin_list_partners(_: Dict[str, Any] = Depends(require_admin)):
    cursor = db.partners.find({}, {"_id": 0}).sort("created_at", -1)
    return await cursor.to_list(length=500)


@app.patch("/api/admin/partners/{partner_id}")
async def admin_update_partner(
    partner_id: str,
    body: Dict[str, Any] = Body(...),
    _: Dict[str, Any] = Depends(require_admin),
):
    allowed = {k: v for k, v in body.items() if k in {"status", "message"}}
    if not allowed:
        raise HTTPException(400, "No allowed fields")
    result = await db.partners.find_one_and_update(
        {"id": partner_id}, {"$set": allowed}, return_document=True, projection={"_id": 0}
    )
    if not result:
        raise HTTPException(404, "Partner not found")
    return result


class ReportCreate(BaseModel):
    """"Stëmmt eppes net?" A reason and, if they like, a sentence. No name and no
    address: whoever reports is not asked who they are."""
    event_id: str = Field(max_length=64)    # or a place: "osm:way/123", "pick:migo"
    reason: Literal["date", "place", "price", "over", "children", "hours", "other"]
    note: str = Field(default="", max_length=500)
    lang: Literal["lb", "de", "fr", "pt", "en"] = "lb"


@app.post("/api/reports", status_code=201)
@limiter.limit("5/minute")
async def submit_report(request: Request, body: ReportCreate = Body(...)):
    if body.event_id.startswith("osm:"):
        place = await db.places.find_one({"id": body.event_id}, {"_id": 0, "name": 1, "source_ref": 1})
        event = place and {"title": {"de": place.get("name") or ""}, "external_id": place.get("source_ref")}
    elif re.fullmatch(r"pick:[a-z0-9-]{2,40}", body.event_id):
        # They are written in the app, and the server has no list of them.
        event = {"title": {"de": body.event_id}}
    else:
        event = await db.events.find_one({"id": body.event_id, "published": True}, {"_id": 0, "title": 1, "start_date": 1, "external_id": 1})
    if not event:
        raise HTTPException(status_code=404, detail="Event not found")
    # Enough people have said so, or somebody is playing: thanked, not kept.
    if (await db.reports.count_documents({"event_id": body.event_id, "status": "open"}) >= 10
            or await db.reports.count_documents({"status": "open"}) >= 500):
        return {"status": "open"}
    await db.reports.insert_one({
        "id": str(uuid.uuid4()), "event_id": body.event_id, "reason": body.reason, "note": body.note.strip(), "lang": body.lang,
        # As it stood when somebody wondered; by the time it is read it may be corrected.
        "event": {"title": (event.get("title") or {}).get("de", ""), "start_date": event.get("start_date"), "page": event.get("external_id")},
        # The day only. To the second it could be laid beside the count of views.
        "status": "open", "created_at": datetime.now(timezone.utc).date().isoformat(),
    })
    return {"status": "open"}


@app.get("/api/admin/reports")
async def admin_list_reports(_: Dict[str, Any] = Depends(require_admin)):
    return await db.reports.find({"status": "open"}, {"_id": 0}).sort("created_at", -1).to_list(length=500)


class ReportUpdate(BaseModel):
    status: Literal["open", "done"]


@app.patch("/api/admin/reports/{report_id}")
async def admin_update_report(report_id: str, body: ReportUpdate, _: Dict[str, Any] = Depends(require_admin)):
    result = await db.reports.find_one_and_update(
        {"id": report_id}, {"$set": {"status": body.status}}, return_document=True, projection={"_id": 0})
    if not result:
        raise HTTPException(404, "Report not found")
    return result


class CheckoutRequest(BaseModel):
    event_id: str
    plan: str


@app.post("/api/sponsor/checkout")
@limiter.limit("10/hour")
async def create_sponsor_checkout(request: Request, body: CheckoutRequest = Body(...)):
    if body.plan not in SPONSOR_PLANS:
        raise HTTPException(400, "Invalid plan")
    event = await db.events.find_one({"id": body.event_id}, {"_id": 0, "title": 1})
    if not event:
        raise HTTPException(404, "Event not found")
    plan = SPONSOR_PLANS[body.plan]
    try:
        session = stripe.checkout.Session.create(
            mode="payment",
            payment_method_types=["card"],
            line_items=[
                {
                    "price_data": {
                        "currency": "eur",
                        "product_data": {
                            "name": f"Featured slot ({body.plan}) — {event['title'].get('en', 'Event')}"
                        },
                        "unit_amount": plan["amount"],
                    },
                    "quantity": 1,
                }
            ],
            success_url=f"{FRONTEND_URL}/sponsor/success?session_id={{CHECKOUT_SESSION_ID}}",
            cancel_url=f"{FRONTEND_URL}/sponsor/cancel",
            metadata={"event_id": body.event_id, "plan": body.plan},
        )
    except stripe.StripeError as exc:
        raise HTTPException(502, f"Stripe error: {exc.user_message or str(exc)}")
    return {"url": session.url, "session_id": session.id}


@app.get("/api/sponsor/session/{session_id}")
@limiter.limit("60/hour")
async def get_sponsor_session(session_id: str, request: Request):
    """Frontend polls this on the success page so the partner sees confirmation
    even if our webhook hasn't been wired in this environment."""
    try:
        session = stripe.checkout.Session.retrieve(session_id)
    except stripe.StripeError as exc:
        raise HTTPException(404, str(exc))
    paid = session.payment_status == "paid"
    if paid:
        await _grant_featured(session)
    return {
        "paid": paid,
        "payment_status": session.payment_status,
        "amount_total": session.amount_total,
        "event_id": (session.metadata or {}).get("event_id"),
        "plan": (session.metadata or {}).get("plan"),
    }


async def _grant_featured(session) -> None:
    session_id = session.id if hasattr(session, "id") else session["id"]
    metadata = session.metadata if hasattr(session, "metadata") else session.get("metadata", {})
    event_id = metadata.get("event_id")
    plan = metadata.get("plan")
    amount_total = session.amount_total if hasattr(session, "amount_total") else session.get("amount_total", 0)
    if not (event_id and plan and plan in SPONSOR_PLANS):
        return
    result = await db.sponsorships.update_one(
        {"session_id": session_id},
        {
            "$setOnInsert": {
                "session_id": session_id,
                "event_id": event_id,
                "plan": plan,
                "amount_total": amount_total,
                "status": "paid",
                "created_at": datetime.now(timezone.utc).isoformat(),
            }
        },
        upsert=True,
    )
    if not result.upserted_id:
        return  # duplicate, already processed
    days = SPONSOR_PLANS[plan]["days"]
    ev = await db.events.find_one({"id": event_id}, {"_id": 0, "featured_until": 1})
    now = datetime.now(timezone.utc)
    base = now
    if ev and ev.get("featured_until"):
        try:
            existing = datetime.fromisoformat(ev["featured_until"].replace("Z", "+00:00"))
            if existing > now:
                base = existing
        except (ValueError, TypeError):
            pass
    new_until = (base + timedelta(days=days)).date().isoformat()
    await db.events.update_one(
        {"id": event_id},
        {"$set": {"featured": True, "featured_until": new_until}},
    )


@app.post("/api/sponsor/webhook")
async def stripe_webhook(request: Request):
    # A missing secret must close this endpoint, not open it. Without signature
    # verification anyone who knows the URL could POST a fabricated
    # "checkout.session.completed" and grant themselves a paid featured slot.
    if not STRIPE_WEBHOOK_SECRET:
        logger.error(
            "Rejected Stripe webhook: STRIPE_WEBHOOK_SECRET is not configured. "
            "Set it in the environment so incoming events can be verified."
        )
        raise HTTPException(
            status_code=503,
            detail="Webhook processing is not configured on this server.",
        )

    payload = await request.body()
    sig = request.headers.get("stripe-signature", "")
    try:
        event = stripe.Webhook.construct_event(payload, sig, STRIPE_WEBHOOK_SECRET)
    except (ValueError, stripe.SignatureVerificationError):
        raise HTTPException(400, "Invalid webhook signature")

    if event.get("type") == "checkout.session.completed":
        # construct_event already returns StripeObjects all the way down.
        # stripe.util.convert_to_stripe_object() was removed in stripe 12, so
        # calling it here raised AttributeError on every verified webhook.
        session = event["data"]["object"]
        if session.get("payment_status") == "paid":
            await _grant_featured(session)
    return {"received": True}


# Health probe used by tests / supervisor.
@app.get("/api/health")
async def health():
    try:
        await db.command("ping")
        return {"status": "ok"}
    except Exception as exc:  # pragma: no cover
        return {"status": "error", "detail": str(exc)}


# ---------------------------------------------------------------------------
# Admin: Sources (auto-importer configuration)
# ---------------------------------------------------------------------------
@app.get("/api/admin/sources", response_model=List[SourceResponse])
async def admin_list_sources(_: Dict[str, Any] = Depends(require_admin)):
    cursor = db.sources.find({}, {"_id": 0}).sort("created_at", 1)
    docs = await cursor.to_list(length=200)
    return [_source_to_response(d) for d in docs]


@app.post("/api/admin/sources", response_model=SourceResponse, status_code=201)
async def admin_create_source(
    body: SourceCreate = Body(...), _: Dict[str, Any] = Depends(require_admin)
):
    doc = {
        **body.model_dump(),
        "id": str(uuid.uuid4()),
        "created_at": datetime.now(timezone.utc).isoformat(),
        "last_run_at": None,
        "last_status": None,
        "last_error": None,
        "last_imported_count": None,
        "last_skipped_count": None,
    }
    await db.sources.insert_one(doc)
    doc.pop("_id", None)
    return _source_to_response(doc)


@app.patch("/api/admin/sources/{source_id}", response_model=SourceResponse)
async def admin_update_source(
    source_id: str,
    body: SourceUpdate = Body(...),
    _: Dict[str, Any] = Depends(require_admin),
):
    updates = {k: v for k, v in body.model_dump(exclude_unset=True).items() if v is not None}
    if not updates:
        raise HTTPException(status_code=400, detail="No fields to update")
    result = await db.sources.find_one_and_update(
        {"id": source_id}, {"$set": updates}, return_document=True, projection={"_id": 0}
    )
    if not result:
        raise HTTPException(status_code=404, detail="Source not found")
    return _source_to_response(result)


@app.delete("/api/admin/sources/{source_id}", status_code=204)
async def admin_delete_source(
    source_id: str, _: Dict[str, Any] = Depends(require_admin)
):
    result = await db.sources.delete_one({"id": source_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Source not found")


@app.post("/api/admin/sources/{source_id}/run")
async def admin_run_source(
    source_id: str, _: Dict[str, Any] = Depends(require_admin)
):
    source = await db.sources.find_one({"id": source_id}, {"_id": 0})
    if not source:
        raise HTTPException(status_code=404, detail="Source not found")
    return await run_source(source, db)


@app.post("/api/admin/sources/run-all", status_code=202)
async def admin_run_all(
    background: BackgroundTasks, _: Dict[str, Any] = Depends(require_admin)
):
    """Kick off a full crawl and return immediately.

    Running every source inline could take minutes and reliably tripped the
    gateway timeout, leaving the admin looking at a failed request while the
    import carried on regardless. Progress shows up on each source's
    last_run_at / last_status, which the sources screen already polls.
    """
    if not await acquire_lease(db):
        raise HTTPException(409, "An import is already running")

    async def _run() -> None:
        try:
            await run_all_active(db)
        except Exception:
            logger.exception("Manual run-all failed")
        finally:
            await release_lease(db)

    background.add_task(_run)
    return {"status": "started"}


class RobotsCheckRequest(BaseModel):
    url: str


@app.post("/api/admin/sources/robots-check")
async def admin_robots_check(
    payload: RobotsCheckRequest,
    _: Dict[str, Any] = Depends(require_admin),
):
    """Diagnostic: probe a URL to see whether our crawler is allowed and what
    Crawl-delay the site publishes."""
    from crawler_utils import robots_check

    try:
        return await robots_check(payload.url)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"robots-check failed: {exc}")


# ---------------------------------------------------------------------------
# Admin analytics
# ---------------------------------------------------------------------------
@app.get("/api/admin/analytics/overview")
async def admin_analytics(_: Dict[str, Any] = Depends(require_admin)):
    # A single $facet instead of five sequential round-trips (three counts, a
    # sum aggregation and a find), each of which scanned the collection again.
    rows = await db.events.aggregate(
        [
            {
                "$facet": {
                    "counts": [
                        {
                            "$group": {
                                "_id": None,
                                "total": {"$sum": 1},
                                "published": {"$sum": {"$cond": ["$published", 1, 0]}},
                                "featured": {
                                    "$sum": {
                                        "$cond": [{"$and": ["$published", "$featured"]}, 1, 0]
                                    }
                                },
                                "total_views": {"$sum": {"$ifNull": ["$view_count", 0]}},
                            }
                        }
                    ],
                    "top": [
                        {"$match": {"published": True}},
                        {"$sort": {"view_count": -1}},
                        {"$limit": 5},
                        {"$project": {"_id": 0, "id": 1, "title": 1, "view_count": 1}},
                    ],
                }
            }
        ]
    ).to_list(1)

    facet = rows[0] if rows else {}
    counts = (facet.get("counts") or [{}])[0]
    total = counts.get("total", 0)
    published = counts.get("published", 0)
    featured = counts.get("featured", 0)
    total_views = counts.get("total_views", 0)
    drafts = total - published
    top = facet.get("top") or []
    return {
        "total_events": total,
        "published": published,
        "drafts": drafts,
        "featured": featured,
        "total_views": total_views,
        "top_events": [
            {"id": t["id"], "title": t["title"].get("en", ""), "view_count": t.get("view_count", 0)}
            for t in top
        ],
    }


# ---------------------------------------------------------------------------
# OSM POI (Places) — populated by osm_ingest.py
# ---------------------------------------------------------------------------
from osm_taxonomy import CATEGORIES as OSM_CATEGORIES, GROUPS as OSM_GROUPS  # noqa: E402
from osm_ingest import ingest_all as osm_ingest_all, JOB_STATE as OSM_JOB_STATE  # noqa: E402


def _place_to_dict(doc: Dict[str, Any]) -> Dict[str, Any]:
    doc.pop("_id", None)
    # Don't expose the huge tags_raw blob on list endpoints; detail endpoint keeps it.
    return doc


@app.get("/api/places/meta")
async def places_meta():
    """Return the OSM taxonomy so the frontend can build category filters."""
    return {
        "groups": OSM_GROUPS,
        "categories": {
            k: {
                "label_de": v["label_de"],
                "label_fr": v["label_fr"],
                "label_lb": v["label_lb"],
                "label_en": v["label_en"],
                "label_pt": v["label_pt"],
                "group": v["group"],
                "base_score": v["base_score"],
            }
            for k, v in OSM_CATEGORIES.items()
        },
    }


_ALIKE = {c: f"[{group}]" for group in ("aàâäá", "eéèêë", "iîïí", "oôöó", "uùûüú", "cç") for c in group}


def _accents_aside(text: str) -> str:
    """A pattern in which "reidener" also finds "Réidener"."""
    return "".join(_ALIKE.get(c, re.escape(c)) for c in unicodedata.normalize("NFC", text).lower())


def _plain(text: str) -> str:
    spread = unicodedata.normalize("NFD", text.lower())
    return "".join(c for c in spread if not unicodedata.combining(c))


def _kinds_named(q: str) -> List[str]:
    """"piscine" and "aire de jeux" ask for a kind of place and not for its name:
    the pool of Hosingen is called AquaNat'Our, and was not found."""
    asked = _singular(q)
    if len(asked) < 4:
        return []
    # "Spielplätze" is more than "Spielplatz"; "Park" is a part of the name only
    # where it stands by itself, or it would bring the skateparks.
    return [kind for kind, entry in OSM_CATEGORIES.items()
            if any(part == asked or (len(asked) >= 5 and (part.startswith(asked) or (len(part) >= 5 and asked.startswith(part) and len(asked) - len(part) <= 2)))
                   for key, text in entry.items() if key.startswith("label_")
                   for part in map(_singular, re.split(r"\s*[/,]\s*", str(text))))]


def _part_of_kind(q: str, kinds: List[str]) -> Dict[str, Any]:
    """Bowling alleys and trampoline parks are one kind here. Who asks for a
    trampoline gets no bowling alley, and the other way round."""
    if kinds != ["bowling_etc"]:
        return {}
    return {"tags_raw.leisure": "trampoline_park" if _plain(q).startswith("tramp") else "bowling_alley"}


def _singular(text: str) -> str:
    """"Aires de jeux" as "aire de jeux"."""
    return " ".join(word[:-1] if len(word) > 4 and word.endswith("s") else word for word in _plain(text).split())


@app.get("/api/pick-hours")
async def pick_hours():
    """The hours of the coming days for the hand-picked places, each with the
    page they were read from. Yesterday as well: open until one is open at half past twelve."""
    today = (date.fromisoformat(today_here()) - timedelta(days=1)).isoformat()
    rows = await db.pick_hours.find({}, {"_id": 0}).to_list(length=100)
    return [{**row, "days": {day: hours for day, hours in (row.get("days") or {}).items() if day >= today}} for row in rows]


@app.get("/api/places")
async def list_places(
    response: Response,
    kind: Optional[str] = None,
    group: Optional[str] = None,
    min_score: int = 0,
    limit: int = 200,
    # "MIGO" found nothing: the search in the app knew the events only.
    q: Optional[str] = Query(None, max_length=60),
    # "Wanseler" is Winseler on the map. The app knows both names and sends ours along.
    town: Optional[List[str]] = Query(None, max_length=10),
    # There are 7,856 places and this endpoint could return at most 200 of
    # them, with no way to ask for the next ones. The events list has had skip
    # since it was written; this one never did, so the app showed the first
    # page and stopped there.
    skip: int = 0,
    near_lat: Optional[float] = Query(None, ge=-90, le=90),
    near_lng: Optional[float] = Query(None, ge=-180, le=180),
    radius_km: float = Query(10.0, gt=0, le=MAX_RADIUS_KM),
    geometry: bool = False,
    # Just these: the hand-picked lists ask for the hours of the places on them.
    ids: Optional[List[str]] = Query(None, max_length=50),
):
    """Public list of OSM POIs with optional filters.

    Keeping the projection light — clients wanting `tags_raw` should hit the
    detail endpoint.

    With a position, the answer is the nearest places first and nothing outside
    the circle; each row carries the `distance_km` it was ranked by, so the app
    shows the number the server actually sorted on rather than recomputing a
    second, subtly different one. Without a position, nothing changes: the old
    `family_score` ordering is still what a caller who did not ask about
    distance gets.
    """
    # `hidden`: looked at and found to be no place to go, see fix_wrong_entries.py.
    query: Dict[str, Any] = {"family_score": {"$gte": min_score}, "hidden": {"$ne": True}}
    # "PC21 planned": asked each time and not marked, so it appears once it is built.
    query["name"] = {"$not": re.compile(r"\bplanned\b|\bgeplant\b|\ben projet\b", re.IGNORECASE)}
    if kind:
        query["kind"] = kind
    if group:
        query["group"] = group
    if ids:
        query["id"] = {"$in": ids}
    if q and q.strip():
        needle = {"$regex": _accents_aside(q.strip()), "$options": "i"}
        # Under $and: a position brings an $or of its own.
        by_name: List[Dict[str, Any]] = [{field: needle} for field in ("name", "village", "near_street", "commune")]
        if kinds := _kinds_named(q):
            by_name.append({"kind": {"$in": kinds}, **_part_of_kind(q, kinds)})
        if town:
            by_name += [{field: {"$in": town}} for field in ("village", "commune")]
        query["$and"] = [{"$or": by_name}]

    projection: Dict[str, Any] = {"_id": 0, "tags_raw": 0}
    if not geometry:
        # A route carries up to 200 points, and 39 routes among 300 places were
        # 70 KB of a 331 KB answer. The list screens draw a row and a distance
        # and have no use for the shape; only the map does, and it asks.
        projection["path_parts"] = 0
    limit = min(max(limit, 1), 1000)
    skip = max(skip, 0)

    if near_lat is None or near_lng is None:
        cursor = (
            db.places.find(query, projection)
            # family_score first, then id: without a tiebreak Mongo may order
            # two equally scored places differently between calls, and with
            # paging that means a place appearing on two pages while another
            # appears on none.
            .sort([("family_score", -1), ("id", 1)])
            .skip(skip)
            .limit(limit)
        )
        docs, total = await asyncio.gather(
            cursor.to_list(length=limit),
            db.places.count_documents(query),
        )
        response.headers["X-Total-Count"] = str(total)
        return docs

    # The box is a prefilter the (lat, lng) index can walk; `within_radius`
    # then measures properly and drops the corners. Ranking runs on id and
    # coordinates alone — 412 KB for a 50 km box against 5,483 KB if whole
    # documents were fetched for every candidate — and only the page that is
    # actually returned is read in full.
    # near_query rather than bounding_box: 865 of our places are hiking and
    # cycle routes, which are lines and have no lat/lng at all. They matched
    # nothing here and so never reached the arithmetic that would have found
    # them — named, well scored, and absent from every question about distance.
    query.update(near_query(near_lat, near_lng, radius_km))
    candidates = await db.places.find(
        query, {"_id": 0, "id": 1, "lat": 1, "lng": 1, "path_parts": 1}
    ).to_list(length=None)

    ranked = within_radius(candidates, near_lat, near_lng, radius_km)
    response.headers["X-Total-Count"] = str(len(ranked))

    page = ranked[skip:skip + limit]
    if not page:
        return []

    distances = {doc["id"]: distance for distance, doc in page}
    docs = await db.places.find(
        {"id": {"$in": list(distances)}}, projection
    ).to_list(length=len(distances))

    # `$in` answers in whatever order it likes; the ranking is the point here.
    order = {doc["id"]: position for position, (_, doc) in enumerate(page)}
    docs.sort(key=lambda doc: order[doc["id"]])
    for doc in docs:
        doc["distance_km"] = round(distances[doc["id"]], 1)
    return docs


@app.get("/api/places/{place_id}")
async def get_place(place_id: str):
    doc = await db.places.find_one({"id": place_id, "hidden": {"$ne": True}}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Place not found")
    return doc


# ---- Admin OSM ingest ----------------------------------------------
@app.post("/api/admin/osm/ingest")
async def admin_osm_ingest(
    request: Request,
    _: Dict[str, Any] = Depends(require_admin),
):
    """Kick off an OSM POI ingest.

    Body (optional JSON):
        {"categories": ["playground", "castle"]}   # subset
        {}                                           # all categories

    Returns immediately — the job runs as a background asyncio task and
    progress can be polled via GET /api/admin/osm/status.
    """
    if OSM_JOB_STATE.get("status") == "running":
        return {
            "accepted": False,
            "message": "An ingest job is already running.",
            "job": OSM_JOB_STATE,
        }

    body: Dict[str, Any] = {}
    try:
        body = await request.json()
    except Exception:
        pass

    categories = body.get("categories") if isinstance(body, dict) else None
    if categories:
        unknown = [c for c in categories if c not in OSM_CATEGORIES]
        if unknown:
            raise HTTPException(400, f"Unknown categories: {unknown}")

    async def _run():
        try:
            await osm_ingest_all(categories=categories, db=db)
        except Exception:
            logger.exception("OSM ingest failed")

    import asyncio as _asyncio
    _asyncio.create_task(_run())
    return {
        "accepted": True,
        "message": "OSM ingest started",
        "categories": categories or "all",
    }


@app.get("/api/admin/osm/status")
async def admin_osm_status(_: Dict[str, Any] = Depends(require_admin)):
    """Poll the status of the most recent OSM ingest job."""
    place_count = await db.places.count_documents({})
    by_kind_cursor = db.places.aggregate([
        {"$group": {"_id": "$kind", "count": {"$sum": 1}}},
        {"$sort": {"count": -1}},
    ])
    by_kind = {doc["_id"]: doc["count"] async for doc in by_kind_cursor}
    return {
        "job": OSM_JOB_STATE,
        "place_count": place_count,
        "by_kind": by_kind,
    }
