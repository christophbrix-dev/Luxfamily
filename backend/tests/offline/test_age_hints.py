"""Reading an age only when the page gives one.

All 528 events were stored as 0–99, which in a family app reads as "newborns
welcome" rather than "we were not told". A Trivium concert carried it.

Only 14 of the 528 state an age anywhere. The value of this module is
therefore mostly in the second class below: numbers that look like ages and
are not. Getting one of those wrong is worse than the silence it replaces —
a parent acting on "ab 50 Joer" would be acting on an anniversary.
"""
import unicodedata

import pytest

from age_hints import read_age


class TestStatedAges:
    @pytest.mark.parametrize(
        "text,low,high",
        [
            ("Fir Kanner ab 3 Joer", 3, None),
            ("Ouvert aux jeunes à partir de 12 ans", 12, None),
            ("Für Kinder ab 6 Jahren", 6, None),
            ("For children from 5 years", 5, None),
            ("conçu pour les enfants de 2 à 5 ans", 2, 5),
            ("Fir Kanner vu 7 - 9 Joer Dënschdeg, 14:30-16:30", 7, 9),
            ("Vu 4 Joer un Gratis Umeldung: T 51 61 2", 4, None),
            # What it costs stands beside the age, and is not about it.
            ("Hemstal 170 € Ab 16 Jahren LU DE FR", 16, None),
            ("Fir Kanner ab 6 Joer, Präis: 10 €", 6, None),
            (unicodedata.normalize("NFD", "Fir Kanner ab 6 Joer Präis: 10 €"), 6, None),
            ("ab 6 Jahren, Teilnahme: 5 €", 6, None),
            ("ab 6 Jahren | VVK: 12 €", 6, None),
            ("à partir de 6 ans, inscription: 5 €", 6, None),
            ("from 6 years, tickets: 5 €", 6, None),
            ("Workshop für Kinder von 6 bis 12 Jahren kostenlos", 6, 12),
            ("Kannerworkshop vu 6 bis 12 Joer gratis", 6, 12),
            ("Für Kinder von 6 bis 10 Jahren. Kinder (6-12 Jahre): 5 €", 6, 10),
            ("vun 4 bis 10 Joer", 4, 10),
            ("jusqu'à 10 ans", None, 10),
        ],
    )
    def test_read(self, text, low, high):
        hint = read_age(text)
        assert (hint.minimum, hint.maximum) == (low, high)
        assert hint.source == "event"

    def test_a_range_keeps_its_upper_bound(self):
        """A range also matches "from N"; the wider reading must not win."""
        assert read_age("de 2 à 5 ans").maximum == 5


class TestNumbersThatAreNotAges:
    @pytest.mark.parametrize(
        "text",
        [
            # Anniversaries, which is what most standalone numbers are.
            "50 Joer Guiden a Scouten",
            "25 Jahre Partnerschaft mit der Gemeng",
            "100 ans du club",
            "Zënter 30 Joer am Déngscht vun der Gemeng",
            "Seit 40 Jahren im Verein",
            # A time, which cost the family filter a false positive already.
            "Freides, Ab 18:30 am Centre",
            "Treffpunkt um 14:30",
            # A year.
            "Konzert am Joer 2026",
            # A price.
            "D'Plaze kaschten 30 € pro Persoun",
            # Nothing.
            "Kannerfest am Park",
            "",
        ],
    )
    def test_nothing_is_invented(self, text):
        hint = read_age(text)
        assert hint == (None, None, "unknown"), f"invented an age for {text!r}"


class TestTicketsAreNotAges:
    @pytest.mark.parametrize(
        "text",
        [
            "Erwachsene: 21 EUR Schüler: 11 EUR Kinder (6-12 Jahre) : 11 EUR",
            "Entrée: 10 € 5 € fir Kanner vu 6 bis 12 Joer. Reservatiounen",
            "15€ Erwuessener / 5€ (bis 12 Joer) Mellt Iech un",
            "15€ Adultes / 5€ (jusqu'à 12 ans) Inscrivez-vous",
            "Schüler: 7 EUR Kinder (ab 6 Jahren): 4 EUR",
            "Studenten (ab 13 Jahren) ab 18 mit Studentenausweis: 9 €* Kinder (6-12 Jahre): 6 €*",
            "Entrée 12 €, Kanner bis 12 Joer gratis",
            "Kinder (6-12 Jahre): EUR 6",
            "Kinder bis 12 Jahre: 5,- €",
            "5 € enfants (6-12 ans)",
            "Kanner (4-12 Joer): gratis",
            unicodedata.normalize("NFD", "5 € für Kinder ab 6 Jahren"),
            # And a pause is not an audience.
            "Comeback nach einer Pause von 10 Jahren",
        ],
    )
    def test_nothing_is_read(self, text):
        assert read_age(text) == (None, None, "unknown")


class TestInputHandling:
    def test_a_price_in_the_next_field_is_not_the_titles(self):
        assert read_age("Kannerworkshop (6-12 Joer)", "10 € pro Kand")[:2] == (6, 12)

    def test_several_fields_are_searched(self):
        assert read_age("Workshop", None, "Fir Kanner ab 3 Joer").minimum == 3

    def test_an_impossible_range_is_refused(self):
        assert read_age("vun 40 bis 10 Joer").source == "unknown"

    def test_empty_input_is_unknown(self):
        assert read_age().source == "unknown"
        assert read_age("", None, "   ").minimum is None
