// A description in pieces one can read.
//
// The calendars hand out one block: 1,200 letters without a break, and programmes
// whose lines have run into each other, "U10: 11h00U11: 14h15". Words are never
// changed here, only where a line ends.
//
// No imports, so scripts/test-paragraphs.mjs can run it under plain node.

const LONG = 320;

export function paragraphs(text: string): string[] {
  const lines = text
    // An hour and the next entry, a month and the next group: "JanuarU10:".
    .replace(/(\d{1,2}[:h]\d{2})(?=\p{Lu})/gu, "$1\n")
    .replace(/(\p{Ll})(?=U\d{1,2}\s?:)/gu, "$1\n")
    // A flag or a sign at the head of a part.
    .replace(/\s*(?=\p{Regional_Indicator}{2})|\s+(?=(?:📅|📍|🕒|⏰|🎟|➡|👉|•)\uFE0F?\s?\S)/gu, "\n")
    // "… an Hoftiere Uhrzeiten & Preise: 20 €": a heading ran into the line before.
    .replace(/(\p{Ll}|[)!€])\s+(?=(?:Uhrzeiten|Öffnungszeiten|Preise|Termine|Vorherige Anmeldung|Anmeldung|Umeldung|Horaires|Tarifs?|Inscription|Lieu|Ort|Plaz|Treffpunkt)(?: (?:&|und|et|a) \p{Lu}\p{L}+)?\s?:)/gu, "$1\n")
    .split(/\n+/).map((line) => line.trim()).filter(Boolean);
  return lines.flatMap((line) => {
    if (line.length <= LONG) return [line];
    const out: string[] = [];
    // Before a capital, and not after "z. B." or "Dr.": at least three letters and a full stop.
    for (const sentence of line.split(/(?<=[\p{L}\d)]{3}[.!?])\s+(?=[\p{Lu}„«"¿¡])/u)) {
      const last = out.length - 1;
      if (last >= 0 && out[last].length + sentence.length < LONG) out[last] += ` ${sentence}`;
      else out.push(sentence);
    }
    return out;
  });
}
