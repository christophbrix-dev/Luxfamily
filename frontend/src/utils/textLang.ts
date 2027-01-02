// Which language the text on the screen is in, for this reader.
//
// A house with a French and a German page is one card now, and everybody gets
// the words of the page in their own language. Where there is none, Lëtzebuergesch
// falls back to German and Portuguese to French, and that is worth a word.
//
// No imports, so scripts/test-text-lang.mjs can run it under plain node.

export type Written = "lb" | "de" | "fr" | "en";
type Texts = { text_lang?: Written | null; field_langs?: Partial<Record<string, Written>> };

const FIELD: Record<string, "de" | "fr" | "en"> = { lb: "de", de: "de", pt: "fr", fr: "fr", en: "en" };

/** What the reader of `lang` gets to read, or null where that is not clear. */
export const writtenFor = (ev: Texts, lang: string): Written | null =>
  ev.field_langs?.[FIELD[lang] ?? "en"] ?? ev.text_lang ?? null;
