// What the detail page may say about an event, and when it says nothing.
//
// The page used to print a line for everything it had a field for. For an
// imported event those fields were defaults, so all 3,430 of them were "great
// for today: Any weather", allowed picnics and had restrooms. The rule now: a
// line appears when somebody stated it.
//
// No imports on purpose — scripts/test-only-known.mjs runs this directly.

type Text = { en: string; de: string; fr: string; lb?: string };

export type PriceFacts = {
  price_free?: boolean;
  price_adult: number | null;
  price_label?: Text;
  price_source?: string;
};

export type PriceNote =
  | { kind: "free" }
  | { kind: "amount"; text: string }
  /** For all its evenings together: 135 € is not what one hour of pilates costs. */
  | { kind: "course"; text: string }
  | { kind: "label"; label: Text }
  | { kind: "unknown" };

/**
 * `price_label` is English in every language on imported events, so the
 * numbers decide first and the app's own translations do the talking. The
 * label only counts when an editor wrote one by hand.
 */
export function priceNote(ev: PriceFacts): PriceNote {
  if (ev.price_free) return { kind: "free" };
  if (ev.price_adult !== null && ev.price_adult > 0) {
    return { kind: ev.price_source === "course" ? "course" : "amount", text: `${ev.price_adult.toFixed(2)} €` };
  }
  if (ev.price_label?.en && ev.price_label.en !== "Price not stated") {
    return { kind: "label", label: ev.price_label };
  }
  return { kind: "unknown" };
}

/**
 * For a card: 0 is free, two numbers are grown-up and child. Null where nobody
 * said, and for a course, whose price is for all its evenings.
 */
export function cardPrice(free: boolean | undefined, adult: number | null | undefined, child: number | null | undefined, source?: string): number[] | null {
  if (free) return [0];
  if (source === "course" || !adult) return null;
  return child != null && child < adult ? [adult, child] : [adult];
}

/**
 * The page the event came from.
 *
 * No imported event has a `website_url`, but nearly all keep the address they
 * were read from as `external_id`. Showing it lets a parent check, and gives
 * the commune whose event it is the click.
 */
export function originalPage(ev: { website_url?: string; external_id?: string | null }): string | null {
  for (const candidate of [ev.website_url, ev.external_id]) {
    if (candidate && /^https?:\/\//.test(candidate)) return candidate;
  }
  return null;
}

/** "03.01.2027", or "03.01.2027 – 05.01.2027" when it runs longer. */
export function dateRange(start: string, end?: string | null): string {
  const written = (iso: string) => iso.split("-").reverse().join(".");
  return end && end > start ? `${written(start)} – ${written(end)}` : written(start);
}

/**
 * The address to hand to a maps app, or undefined when our own point is better.
 *
 * With a postcode the address stands on its own; naming the commune as well
 * would send "Holzem" and "Mamer" in one question.
 */
export function addressForMaps(
  ev: { venue_address?: string; town: string }, pointIsExact: boolean,
): string | undefined {
  const address = ev.venue_address?.trim();
  if (pointIsExact || !address) return undefined;
  return [address, /\b\d{4}\b/.test(address) ? "" : ev.town, "Luxembourg"].filter(Boolean).join(", ");
}

/**
 * Who announces it, where no house is named. "Kirchberg" alone left two parents
 * guessing that the tour is at the Mudam; that it is held there nobody wrote,
 * so it is said as what we know.
 */
export function announcedBy(ev: { venue?: string; source_name?: string | null }): string | null {
  if (ev.venue?.trim()) return null;
  return (ev.source_name ?? "").split(/\s[—(]/)[0].trim() || null;
}
