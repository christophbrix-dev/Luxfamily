"""Giving the category filter something to separate.

437 of 528 events carried "Culture, Festivals", so choosing "Festivals"
returned nearly everything and choosing "Playgrounds" returned one row.

The most important test in this file is the last one. A category the frontend
does not know is not a category — it is an event no filter will ever return —
and one source is configured with "Sports", which is not in the app's list.
Nothing caught that until it was looked for by hand.
"""
import re
from pathlib import Path

import pytest

from categorise import CATEGORIES, categorise
from fix_categories import changes, source_default
from page_kind import stated_kind

FRONTEND_PLACES = (
    Path(__file__).resolve().parents[3] / "frontend" / "src" / "data" / "places.ts"
)


class TestSignals:
    @pytest.mark.parametrize(
        "text,expected",
        [
            ("Kachcours fir Kanner", "Workshops"),
            ("Atelier créatif", "Workshops"),
            ("Duerffest zu Bech", "Festivals"),
            ("Braderie annuelle", "Festivals"),
            ("Floumoart um Parking", "Festivals"),
            ("Besuch am Déierepark", "Animals"),
            ("Ferme pédagogique ouverte", "Animals"),
            ("Schwammbad zu Réiden", "Water"),
            ("Stand-up-Paddle um Stau", "Water"),
            ("Geführte Wanderung am Naturschutzgebiet", "Nature"),
            ("Promenade guidée au jardin", "Nature"),
            ("Spillplaz-Aweiung", "Playgrounds"),
            ("Konzert vun der Musek", "Music"),
            ("Vernissage der Ausstellung", "Culture"),
        ],
    )
    def test_recognised(self, text, expected):
        assert expected in categorise(text)


class TestWordsInsideWords:
    @pytest.mark.parametrize("title, text, expected", [
        ("Kreeslafschaf", "Am Kreeslaf bleiwen", ["Culture"]),
        ("Mosaik", "der Fantasie freien Lauf lassen", ["Culture"]),
        ("Lesekreis", "im Verlauf des Abends", ["Culture"]),
        ("Liederabend mit Kinostars", "", ["Culture"]), ("Kinostart: Der Drache", "", ["Theatre"]),
        ("Versammlung", "Salle de gymnastique", ["Culture"]),
        ("Gymnastik für Menschen ab 50", "Mit Musik", ["Sports"]),
        ("Pilates für Anfänger", "", ["Sports"]),
        ("Abendlauf", "", ["Sports"]), ("Wandern (12km)", "", ["Nature"]), ("Chrëschtduerf", "", ["Festivals"]), ("Duerflaf", "", ["Sports"]),
    ])
    def test_a_word_is_not_its_neighbour(self, title, text, expected):
        assert categorise(title, text, default=["Culture"]) == expected


class TestFallback:
    def test_no_signal_keeps_the_source_default(self):
        assert categorise("Gemeinderatssitzung", default=["Nature"]) == ["Nature"]

    def test_no_signal_and_no_default_is_culture(self):
        """The neutral bucket, not a claim that it is a festival."""
        assert categorise("Collecte Superdreckskescht") == ["Culture"]

    def test_empty_text_uses_the_default(self):
        assert categorise("", default=["Animals"]) == ["Animals"]


class TestPickingBetweenSignals:
    def test_the_more_specific_one_wins_the_first_slot(self):
        assert categorise("Kannerfest um Spillplaz")[0] == "Playgrounds"

    def test_at_most_two_are_returned(self):
        """A row of chips saying everything says nothing."""
        text = "Festival mat Concert, Atelier, Wanderung a Schwammbad"
        assert len(categorise(text)) <= 2

    def test_a_walk_is_nature_not_generic_culture(self):
        assert categorise("Geführte Wanderung duerch de Bësch")[0] == "Nature"


class TestVocabulary:
    def test_every_signal_names_a_real_category(self):
        from categorise import SIGNALS
        assert set(SIGNALS) <= set(CATEGORIES)

    def test_nothing_outside_the_vocabulary_is_ever_returned(self):
        for text in ("Konzert", "Duerffest", "Atelier", "Wanderung", "irgendwas"):
            assert set(categorise(text)) <= set(CATEGORIES)

    def test_the_backend_and_the_app_agree(self):
        """The check that would have caught "Sports".

        A category the frontend does not know cannot be filtered on, so an
        event carrying one silently disappears from every view. The two lists
        are in different languages in different files; only a test keeps them
        in step.
        """
        source = FRONTEND_PLACES.read_text(encoding="utf-8")
        block = re.search(r"export const CATEGORIES = \[(.*?)\] as const;", source, re.S)
        assert block, "CATEGORIES not found in places.ts — did it move?"
        frontend = tuple(re.findall(r'"([^"]+)"', block.group(1)))
        assert frontend == CATEGORIES


class TestCuratedDefaultsWin:
    """A keyword beats a placeholder, never a decision somebody made.

    The first version of this module overrode every default with whatever the
    text suggested. The Parc Merveilleux source is configured as Animals,
    Nature, Playgrounds; one of its events mentions a concert, and the app's
    only Playgrounds event became a generic "Culture".
    """

    def test_a_specific_default_is_kept_despite_a_signal(self):
        assert categorise(
            "Konzert am Park", default=["Animals", "Nature", "Playgrounds"]
        ) == ["Animals", "Nature", "Playgrounds"]

    def test_a_generic_default_gives_way_to_the_text(self):
        assert categorise("Duerffest", default=["Culture", "Festivals"]) == ["Festivals"]

    def test_culture_alone_counts_as_generic(self):
        assert categorise("Kachcours", default=["Culture"]) == ["Workshops"]

    def test_a_partly_specific_default_is_kept_whole(self):
        assert categorise("Konzert", default=["Culture", "Water"]) == ["Culture", "Water"]


class TestTheListOfDecember2026:
    """Real titles. The wrong answers beside them are ones an earlier rule gave."""

    @pytest.mark.parametrize("title,expected", [
        ("Kanner Fuesbal – Elterevereenegung Käerjeng", ["Festivals"]),     # a ball, not football
        ("Theaterowend – Harmonie Clemency", ["Theatre"]),                   # the band only invites
        ("Kulturwoch am Dezember – Chrëschtmusek", ["Music"]),
        ("Gemittleche Racletteowend (Soirée Raclette)", ["Food"]),
        ("Fues-Jux Badminton Tournoi – Dauler Fiederball", ["Sports", "Festivals"]),
        ("Obstbaumschnitt: junge Bäume", ["Workshops", "Nature"]),
        ("MARCHE POPULAIRE IVV (Sporting Club Ell)", ["Sports", "Nature"]),  # not a market
        ("Marché mensuel", ["Festivals"]),
        ("Caroline Lamarche", ["Culture"]),                                  # not a market
        ("Repair Café", ["Workshops"]),
        ("Gl\u0075\u0308w\u0061\u0308in", ["Food"]),                          # ü and ä as two characters
        ("Spillowend", ["Culture"]),
    ])
    def test_by_title(self, title, expected):
        assert categorise(title) == expected

    @pytest.mark.parametrize("title,kind,expected", [
        ("MORGAN JAY", "Comedy", ["Theatre"]),
        ("SCARLET ANGER", "Musique / Metal", ["Music"]),
        ("DREAM THEATER", "Metal", ["Music"]),
        ("CANNIBAL CORPSE + DEICIDE", "Metal", ["Music"]),
        ("LEGENDS OF ROCK TRIBUTE FESTIVAL", "Rock", ["Music", "Festivals"]),
        ("Land Art", "exposition | sculpture", ["Culture"]),
        ("Thé Dansant", "Catégorie Événements Sports et loisirs", ["Festivals"]),
    ])
    def test_by_what_the_organiser_calls_it(self, title, kind, expected):
        assert categorise(title, kind=kind) == expected

    def test_a_poet_is_not_water(self):
        text = "Entre atelier et jardin, les sources, la plage et une piscine l'inspirent."
        assert categorise("Paul Mathieu", text) == ["Culture"]

    def test_a_concert_hall_plays_music_whatever_the_note_mentions(self):
        assert categorise("Polenta!", "Eine Party im Theater", default=["Music"]) == ["Music"]

    def test_an_orchestra_is_no_workshop(self):
        assert categorise("Mozart Requiem", default=["Culture", "Workshops"]) != ["Workshops"]
        assert "Workshops" not in categorise("Lunch Concert", default=["Culture", "Workshops"])


class TestStatedKind:
    @pytest.mark.parametrize("html,kind", [
        ('<p class="show-detail__category">Comedy</p>', "Comedy"),
        ('<span class="single-event__category"> musique |\n jazz </span>', "musique | jazz"),
        ('<a class="event-item__category">Scène - Théâtre</a>', ""),   # a card for another event
        ("<p>nothing</p>", ""), ("", ""),
    ])
    def test_only_this_events_own_field(self, html, kind):
        assert stated_kind(html) == kind


class TestRepair:
    def test_defaults(self):
        assert source_default("Rockhal — Sitemap", ["Culture"]) == ["Music"]
        assert source_default("Mudam Luxembourg — Sitemap", ["Culture", "Workshops"]) == ["Culture"]
        assert source_default("Parc Merveilleux", ["Animals", "Nature"]) == ["Animals", "Nature"]

    def test_the_kind_is_kept_and_nothing_else_touched(self):
        doc = {"id": "1", "title": {"de": "MORGAN JAY"}, "category": ["Culture"], "external_id": "u"}
        same = {"id": "2", "title": {"de": "Bicherbus"}, "category": ["Culture"], "external_id": "v"}
        assert changes([doc, same], {}, {"u": "Comedy"}) == [
            (doc, {"category": ["Theatre"], "kind": "Comedy"})]
