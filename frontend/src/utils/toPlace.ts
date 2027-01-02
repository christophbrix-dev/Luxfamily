// Bridge between what the API returns and what the screens already render.
//
// Home, Saved, Calendar, Detail and Booking were written against `Place`, the
// shape of the eight hard-coded demo entries in src/data/places.ts. The API
// returns `ApiEventSummary`. Rather than rewrite five screens and AppCard, this
// maps one onto the other — the same data, in the shape the components expect.
//
// The two differ in naming (camelCase against snake_case) and in reach: the
// summary deliberately leaves out the long prose, which lives on the detail
// endpoint. Fields that only exist there come back empty here, which is honest:
// a card never showed them anyway.

import type { Href } from "expo-router";

import type { Canton, LocalizedString, Place } from "@/src/data/places";
import type { ApiEventSummary, LocalizedString as ApiLocalizedString } from "@/src/utils/api";

const EMPTY: LocalizedString = { en: "", de: "", fr: "", lb: "", pt: "" };

/**
 * Guarantee a Luxembourgish and a Portuguese field on text that came from the API.
 *
 * Our own texts all carry both — the type enforces it. API events cannot: they
 * are crawled from sources that publish in French or German, and inventing a
 * translated title for them would be worse than showing the original.
 * So the gap is closed here, with the same fallback pickLang() has always
 * used: lb, then de, then en; and for Portuguese pt, then fr, then en.
 */
function withAll(s: ApiLocalizedString): LocalizedString {
  return { ...s, lb: s.lb || s.de || s.en || "", pt: s.pt || s.fr || s.en || "" };
}

/**
 * The age range to print, or "" when the event never stated one.
 *
 * "0-99" used to be printed for both cases. In a family app that reads as
 * "newborns welcome", and 400 of 528 events were showing it because nobody
 * had told us anything — a Trivium concert among them. An empty string lets
 * the components say so instead, and leaves the judgement with the parent.
 */
export function ageLabel(min: number, max: number, stated: boolean): string {
  if (!stated) return "";
  if (min <= 0 && max >= 99) return "0-99";
  // "from 6" for something open at the top: "6-99" reads as a limit.
  if (max >= 99) return `${min}+`;
  return min === max ? `${min}` : `${min}-${max}`;
}

/**
 * One API event in the shape the existing screens render.
 *
 * `distanceKm` is deliberately left undefined. The demo entries carried a fixed
 * number each — "2.4 km" was written into the file, not measured — and the app
 * has no location permission to compute a real one. Showing "0.0 km" on every
 * card would look like a measurement and be a lie; the components hide the
 * pill when the value is missing.
 */
export function toPlace(ev: ApiEventSummary): Place {
  return {
    // Place.id is numeric because the demo entries were numbered 1-8. Real ids
    // are uuids, so the numeric field carries a stable hash and `sourceId`
    // keeps the value routing actually needs.
    id: hashId(ev.id),
    sourceId: ev.id,
    startDate: ev.start_date,
    endDate: ev.end_date,
    status: ev.status,
    title: withAll(ev.title),
    short: withAll(ev.short),
    type: ev.type,
    // Only what the event itself says. "source" is one number for a whole
    // house: everything at the Rockhal "from 10", everything at the
    // Philharmonie "from 6", next to a concert announced for "5-9 Jahre". The
    // filter goes on using it, because hiding too much from a toddler is the
    // smaller mistake; a card must not print it as a fact.
    age: ageLabel(ev.age_min, ev.age_max, ev.age_source === "event"),
    ageStated: ev.age_source === "event",
    textLang: ev.text_lang,
    precision: ev.geocode_precision,
    textLangs: ev.text_langs,
    fieldLangs: ev.field_langs,
    village: ev.village,
    mustSignUp: ev.must_sign_up,
    signUpUrl: ev.sign_up_url,
    walkKm: ev.walk_km,
    spoken: ev.spoken,
    ageMin: ev.age_min,
    ageMax: ev.age_max,
    town: ev.town,
    canton: ev.canton as Canton,
    category: ev.category,
    image: ev.image,
    time: ev.time,
    priceFree: ev.price_free,
    priceSource: ev.price_source,
    priceAdult: ev.price_adult,
    priceChild: ev.price_child,
    lat: ev.lat,
    lng: ev.lng,
    rating: ev.rating,
    wheelchair: ev.accessibility_wheelchair,
    sensoryFriendly: ev.sensory_friendly,
    freeParking: ev.free_parking,

    // Detail-only. The list endpoint omits them on purpose — carrying them for
    // every row is what made the payload roughly three times bigger.
    date: EMPTY,
    weatherFit: EMPTY,
    priceLabel: EMPTY,
    accessibility: EMPTY,
    description: EMPTY,
    bookable: false,
  };
}

export function toPlaces(events: readonly ApiEventSummary[]): Place[] {
  return events.map(toPlace);
}

/** Stable small integer from a uuid, so React keys stay put across reloads. */
function hashId(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 31 + id.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

/** Where a card leads. Every record comes from the API and carries its real id. */
export function detailHref(item: Pick<Place, "id" | "sourceId">): Href {
  return eventHref(item.sourceId ?? String(item.id));
}

/**
 * Where a live API event leads. Its id is already the real one.
 *
 * The return type is Href, not string. app.json sets typedRoutes, so a typo
 * here is a compile error rather than a screen that does nothing when tapped.
 */
export function eventHref(id: string): Href {
  return `/event/${id}`;
}
