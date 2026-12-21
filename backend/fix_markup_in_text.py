#!/usr/bin/env python3
"""Take the page scaffolding out of descriptions that already carry it.

The importer strips markup now, but that only helps what arrives next. Dedup
matches on `external_id` and a stored event is never overwritten, so the rows
that already hold

    <div class="wpb-content-wrapper"><div class="vc_row wpb_row …

under the title of a concert will keep holding it. A crawl does not clean this
up; nothing does, until something is run.

    python3 fix_markup_in_text.py            # show what would change
    python3 fix_markup_in_text.py --write    # change it

Dry run by default, like every other repair script here, and the original is
kept in `text_before_markup_strip` so a bad decision can be read back and
undone. Nothing is deleted.

It uses the importer's own `_strip_markup` and `_normalise_text` rather than a
second copy of the rule — a repair that cleaned differently from the importer
would leave two kinds of row behind, and the next person would have to work out
which was which.
"""
from __future__ import annotations

import argparse
import logging
import re

from pymongo import MongoClient

from db_config import mongo_settings
from importers import _normalise_text, _strip_markup

logging.basicConfig(level=logging.INFO, format="%(message)s")
log = logging.getLogger("fix_markup")

# The same test the importer applies, so the two agree on what counts as markup.
LOOKS_LIKE_MARKUP = re.compile(r"<[a-zA-Z/][^>]*>")

FIELDS = ("short", "description")

# What _build_event_doc uses: "short": _default_localized(description[:120]).
SHORT_LENGTH = 120


def stored_description(doc: dict, lang: str) -> str:
    """The description this teaser was cut from, in the same language."""
    d = doc.get("description")
    if not isinstance(d, dict):
        return ""
    value = d.get(lang) or d.get("de") or d.get("en") or ""
    return value if isinstance(value, str) else ""


def cleaned(value: str) -> str:
    return _normalise_text(_strip_markup(value))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--write", action="store_true", help="apply the changes")
    args = parser.parse_args()

    url, name = mongo_settings()
    db = MongoClient(url)[name]

    touched = 0
    left_alone = 0
    projection = {"id": 1, "short": 1, "description": 1, "title": 1, "source_name": 1}
    for doc in db.events.find({}, projection):
        changes: dict[str, dict[str, str]] = {}
        for field in FIELDS:
            stored = doc.get(field)
            if not isinstance(stored, dict):
                continue
            for lang, value in stored.items():
                if not isinstance(value, str) or not LOOKS_LIKE_MARKUP.search(value):
                    continue
                new = cleaned(value)
                if not new and field == "short":
                    # `short` is the first 120 characters of the description,
                    # so a description that begins with a page-builder wrapper
                    # yields a teaser made entirely of markup — cut mid-tag,
                    # with no text in it at all. Every one of the 51 in this
                    # state is from one source. Stripping it leaves nothing, so
                    # it is rebuilt the way the importer builds it, from the
                    # description that has just been cleaned.
                    source = stored_description(doc, lang)
                    new = cleaned(source)[:SHORT_LENGTH] if source else ""
                if not new:
                    # A description that is only markup. Emptying it would be
                    # worse than leaving it ugly: the card would show nothing.
                    log.warning("  %s %s.%s would be emptied — left alone",
                                doc.get("id"), field, lang)
                    left_alone += 1
                    continue
                changes.setdefault(field, {})[lang] = new

        if not changes:
            continue
        touched += 1

        title = doc.get("title") or {}
        label = title.get("de") or title.get("en") or next(iter(title.values()), "?")
        log.info("%s  [%s]", str(label)[:52], doc.get("source_name"))
        for field, langs in changes.items():
            for lang, new in langs.items():
                old = doc[field][lang]
                log.info("    %s.%s  %d → %d Zeichen", field, lang, len(old), len(new))
                log.info("      %s", new[:100])

        if args.write:
            update: dict[str, object] = {}
            keep: dict[str, object] = {}
            for field, langs in changes.items():
                merged = dict(doc[field])
                for lang, new in langs.items():
                    keep[f"text_before_markup_strip.{field}.{lang}"] = merged[lang]
                    merged[lang] = new
                update[field] = merged
            db.events.update_one({"_id": doc["_id"]}, {"$set": {**update, **keep}})

    log.info("")
    # The skipped fields are counted and said out loud. Without that line the
    # summary read "kein gespeicherter Text enthält Markup" on a run that had
    # just walked past a description made entirely of markup — true about what
    # the script changed, false about the database, and the second is what a
    # reader takes from it.
    if touched == 0:
        log.info("Nichts zu bereinigen.")
    elif args.write:
        log.info("%d Event(s) bereinigt. Das Original steht in text_before_markup_strip.", touched)
    else:
        log.info("%d Event(s) würden bereinigt. Zum Anwenden: --write", touched)
    if left_alone:
        log.info("%d Feld(er) absichtlich unberührt: dort steht nur Markup, "
                 "und eine leere Beschreibung wäre schlimmer als eine hässliche.", left_alone)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
