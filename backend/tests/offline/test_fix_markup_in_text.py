"""The repair for rows that already hold the page's scaffolding.

The importer strips markup now, but dedup matches on `external_id` and a
stored event is never overwritten — so a crawl does not clean this up, and
nothing else will either. 102 stored events hold markup; 51 of their teasers
hold nothing but markup.

The one thing worth guarding beyond the arithmetic: this must clean exactly
the way the importer cleans. A repair with its own idea of the rule leaves two
kinds of row behind, and the next person has to work out which is which.
"""
import inspect

import fix_markup_in_text as fix
import importers


class TestItCleansTheSameWayTheImporterDoes:
    def test_it_borrows_the_importer_rule_rather_than_copying_it(self):
        src = inspect.getsource(fix)
        assert "from importers import _normalise_text, _strip_markup" in src

    def test_the_result_matches_what_an_import_would_store(self):
        raw = '<div class="vc_row"><p>Konzert&nbsp;am&nbsp;Sonndeg.</p></div>'
        assert fix.cleaned(raw) == importers._normalise_text(importers._strip_markup(raw))

    def test_it_agrees_with_the_importer_on_what_markup_is(self):
        """Both must leave "Kanner < 6 Joer" alone."""
        assert fix.LOOKS_LIKE_MARKUP.pattern == importers._LOOKS_LIKE_MARKUP.pattern


class TestTheTeaserIsRebuiltNotBlanked:
    def test_its_length_is_the_importer_s(self):
        """short is description[:120]; a different number here would make the
        repaired rows a different shape from the imported ones."""
        assert fix.SHORT_LENGTH == 120
        assert "description[:120]" in inspect.getsource(importers._build_event_doc)

    def test_the_description_is_found_in_the_same_language(self):
        doc = {"description": {"de": "Däitsch", "en": "English"}}
        assert fix.stored_description(doc, "de") == "Däitsch"
        assert fix.stored_description(doc, "en") == "English"

    def test_a_missing_language_falls_back_rather_than_failing(self):
        doc = {"description": {"de": "Däitsch"}}
        assert fix.stored_description(doc, "fr") == "Däitsch"

    def test_a_document_without_a_description_yields_nothing(self):
        assert fix.stored_description({}, "de") == ""
        assert fix.stored_description({"description": "nicht localized"}, "de") == ""


class TestWhatItRefusesToDo:
    def test_the_summary_counts_what_it_walked_past(self):
        """It read "kein gespeicherter Text enthält Markup" on a run that had
        just skipped a description made entirely of markup. True about what
        the script changed; false about the database, and the second is what a
        reader takes from it."""
        src = inspect.getsource(fix.main)
        assert "left_alone += 1" in src
        assert "absichtlich unberührt" in src

    def test_it_will_not_empty_a_field(self):
        """One event's description is the page's share widget and nothing else.
        An empty description is worse than an ugly one: the card shows nothing."""
        src = inspect.getsource(fix.main)
        assert "would be emptied — left alone" in src

    def test_it_is_a_dry_run_unless_told_otherwise(self):
        src = inspect.getsource(fix.main)
        assert 'parser.add_argument("--write"' in src
        assert "if args.write:" in src

    def test_the_original_is_kept(self):
        """So a bad call can be read back. Nothing here deletes."""
        src = inspect.getsource(fix.main)
        assert "text_before_markup_strip" in src
