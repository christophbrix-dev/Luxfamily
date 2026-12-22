"""The time printed behind the event's own date — and all the others on a page.

Every text is copied from a page of December 2026.
"""
import pytest

from page_times import time_on_page
from refresh_events import facts_on_page


def page(text):
    return f"<html><body><nav>8h00-12h00</nav><main>{text}</main></body></html>"


@pytest.mark.parametrize("text,day,shown", [
    ("DJ set @Ratelach ven. 08.01.27 — 21h00 INFOS", "2027-01-08", "21:00"),
    ("Close When 26.12.2026 11:00 – 12:00 Where", "2026-12-26", "11:00 - 12:00"),
    ("15/01/2027 17.00 - 20.00 Adresse : 1", "2027-01-15", "17:00 - 20:00"),
    ("du 24 December 2026 - 17:30 au 24 December 2026 - 19:00 Église", "2026-12-24", "17:30 - 19:00"),
    ("du 28 December 2026 - 21:30 au 29 December 2026 - 03:21 Partager", "2026-12-28", "21:30 - 03:21"),
    ("Konzert, Sonntag den 24. Januar 2027 um 16.00 Uhr", "2027-01-24", "16:00"),
    ("Fréijoorsconcert, den 21. März 2027 um 17 Auer", "2027-03-21", "17:00"),
    ("23/01/2027 um 19h00 24/01/2027 um 16h00", "2027-01-24", "16:00"),
])
def test_it_is_read(text, day, shown):
    assert time_on_page(page(text), day) == shown


@pytest.mark.parametrize("text,day", [
    ("Lundi au Vendredi 08:30 – 11:30 et 13:30 – 16:00", "2027-01-15"),               # opening hours
    ("Assemblée générale 15 janvier, 2027 à 19:00 - 21:00", "2027-01-30"),            # another event
    ("sam. 20.02.27 — 19h30 INFOS workshop du 20.02.27 à 9h", "2027-02-20"),          # two answers
    ("du 28.11.2026 au 20.02.2027", "2026-11-28"),                                     # a date, not 20:02
    ("28.11.2026 - 20.02.2027", "2026-11-28"),
    ("du 31 December 2026 - 00:00 au 1 January 2027 - 06:30", "2026-12-31"),          # nobody typed a time
    ("du 25 December 2026 - 02:30 au 26 December 2026 - 05:30", "2026-12-25"),        # longer than a day
    ("Related events 26.12.2026 11:00 Special Tour", "2026-12-26"),
    ("le 26.12.2026 25:00", "2026-12-26"), ("", "2026-12-26"),
])
def test_it_stays_silent(text, day):
    assert time_on_page(page(text), day) == ""


class TestNeimenster:
    def box(self, inner):
        return page(f'<div class="single-event__tickets">{inner}</div>')

    def item(self, text):
        return f'<div class="ticket-item"><p><strong>{text[:5]}</strong>{text[5:]}</p></div>'

    def test_one_evening(self):
        assert time_on_page(self.box(self.item("21.01 jeudi 19:30 Brasserie")), "2027-01-21") == "19:30"

    def test_the_hours_of_an_exhibition(self):
        html = self.box("du 27.11.2026 au 31.01.2027 10:00 – 18:00 jours restants")
        assert time_on_page(html, "2026-11-27") == "10:00 - 18:00"

    def test_a_showing_for_schools_is_not_for_families(self):
        only = self.item("25.06 vendredi 10:00 - Evènement scolaire")
        assert time_on_page(self.box(only), "2027-06-25") == ""
        assert time_on_page(self.box(only + self.item("25.06 vendredi 20:00 Parvis")), "2027-06-25") == "20:00"

    def test_a_page_that_only_mentions_the_name(self):
        assert time_on_page(page("single-event__tickets"), "2027-06-25") == ""


def test_a_declared_time_is_never_replaced():
    """Rockhal prints the doors behind the date; the show starts an hour later."""
    html = page('Fri 15 Jan 2027 - 19:00 <script type="application/ld+json">{"@type":"Event","name":"SUZANE",'
                '"startDate":"2027-01-15T20:00:00","endDate":"2027-01-15T23:30:00"}</script>')
    assert facts_on_page(html, "https://haus.test/x", "SUZANE").time == "20:00 - 23:30"


def test_an_old_day_in_the_address_does_not_hide_the_time():
    html = page("<h1>Visit</h1> When 29.12.2026 15:00 – 15:45").replace("<body>", "<title>Visit</title><body>")
    facts = facts_on_page(html, "https://haus.test/events/visit-28-jul-2026", "Visit", "2026-12-29")
    assert (facts.start_date, facts.time) == ("2026-12-29", "15:00 - 15:45")


def test_a_missing_one_is_filled():
    html = page('ven. 08.01.27 — 21h00 <script type="application/ld+json">{"@type":"Event","name":"X",'
                '"startDate":"2027-01-08"}</script>')
    assert facts_on_page(html, "https://haus.test/x", "X").time == "21:00"
