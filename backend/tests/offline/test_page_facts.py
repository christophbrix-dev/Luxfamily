"""What an event's own page states beside its text."""
import pytest

from page_facts import city_text, facts_to_store, stated_facts
from page_times import first_time

CASINO = """<main><p><strong>Workshop</strong></p>
<p><strong>Teilnahmegebühr</strong>: 6 € pro Kind-Erwachsenen-Paar / kostenlos mit der KLIK-Kaart</p>
<p>Alter: <strong>3 bis 6 Jahre, Kind-Erwachsenen-Tandems</strong></p></main>"""
CITY = """<div class="event-body">Viens au musée.<br>Apporte une chaussette.<br><br>Public :<br>à partir de 4 ans<br>Langue:<br>Multilingue<br>© Anna</div>
<div>Logos/ECHO</div>"""


def test_the_casino():
    said = stated_facts(CASINO)
    assert (said.age.minimum, said.age.maximum, said.price.adult) == (3, 6, 6.0)


@pytest.mark.parametrize("html, ages", [
    ("<p>Kids 6 - 12 ans</p><p>SCARLET ANGER</p>", (None, None)), ("<p>Âge : 6 - 12 ans</p>", (6, 12)), ("<p>02.01.2027 15h00 — 17h00 Kids 6 - 12 years Workshop</p>", (6, 12)), (CITY, (4, None)), ("<p>Âge : dès 8 ans</p>", (8, None)),
    ("<p>Public : tout public</p>", (None, None)), ("<p>Junges Publikum 12 Stationen</p>", (None, None)),
    ("<p>Kinder 10:30 Uhr</p>", (None, None)),
    # The margin names another workshop: two ages are none.
    ("<p>Alter: 3 bis 6 Jahre</p><p>Alter: 6 bis 12 Jahre</p>", (None, None)),
])
def test_ages(html, ages):
    assert (stated_facts(html).age.minimum, stated_facts(html).age.maximum) == ages


@pytest.mark.parametrize("html", [
    "Alter: 18 Monate bis 4 Jahre", "Concert 20h00 Autres dates Atelier Alter: 3 bis 6 Jahre"])
def test_no_age_is_better_than_a_wrong_one(html):
    assert stated_facts(f"<p>{html}</p>").age.source == "unknown"


@pytest.mark.parametrize("html", [
    "Eintrittspreis: Kinder 5 €, Erwachsene 12 €", "Participation: 5 € pour les enfants, 15 € adultes", "Participation : 5 € pour les enfants",
    "Teilnahmegebühr: 6 € pro Kind", "Teilnahmegebühr: 6 €/Kind", "Participation: 5 € par enfant", "Participation fee: 5 € per child",
    "Frais de participation : gratuit pour les enfants", "Participation : gratuite pour les membres", "Teilnahmegebühr: kostenlos für Kinder bis 12 Jahre"])
def test_what_a_child_pays_is_not_what_a_grown_up_pays(html):
    assert stated_facts(f"<p>{html}</p>").price.source == "unknown"


def test_free():
    for html in ("Participation : gratuite", "Teilnahmegebühr: kostenlos"):
        assert stated_facts(f"<p>{html}</p>").price.is_free


def test_what_the_event_said_itself_stays():
    said = stated_facts(CASINO)
    assert facts_to_store({"age_source": "event", "price_source": "event"}, said) == {}
    new = facts_to_store({"age_source": "source", "price_source": "unknown"}, said)
    assert (new["age_min"], new["age_max"], new["age_source"], new["price_adult"], new["price_free"]) == (3, 6, "event", 6.0, False)
    assert facts_to_store({}, stated_facts("<p>nichts</p>")) == {}


def test_the_citys_prose():
    assert city_text(CITY) == "Viens au musée.\nApporte une chaussette.\nPublic :\nà partir de 4 ans\nLangue:\nMultilingue"
    assert city_text("<p>anders</p>") is None


def test_the_hour_behind_the_day():
    assert first_time("le 02.01.2027 de 10:30 à 11:30", "2027-01-02") == "10:30 - 11:30"
    assert first_time("le 02.01.2027 à 10:15", "2027-01-02") == "10:15"
    assert first_time("le 02.01.2027", "2027-01-02") == ""
