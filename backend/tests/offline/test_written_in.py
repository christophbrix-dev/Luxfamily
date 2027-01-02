"""The language is said where it is clear, and only there."""
import pytest

from written_in import languages_in, spoken_there, written_in

LB = "Mir invitéieren iech häerzlech op eise Concert an der Kierch, mat der Chorale an dem Orchester, an duerno gëtt et eppes ze drénken fir jiddereen."
FR = "Nous vous invitons cordialement à notre concert dans la salle du village, avec les enfants de la chorale et un verre pour tous après la musique."
DE = "Vorfreude auf Weihnachten und kreative Ferientage für die ganze Familie: 05.–06.12. | täglich vom 21.12.2026 bis 03.01.2027 mit Kutsche und Tieren."


@pytest.mark.parametrize("text, lang", [
    (LB, "lb"), (FR, "fr"), (DE + " Tarif: Demi-journée (09h30) 20€, Enfants de moins de 3 ans", "de"),
    ("Join us for a walk through the old town with your children and stay for a hot drink at the end.", "en"),
    (f"{LB} {FR}", None), (f"{LB} {FR} {DE}", None), ("Concert mam Orchester", None), ("", None), (None, None),
])
def test_language(text, lang):
    assert written_in(text) == lang


@pytest.mark.parametrize("title, text, spoken", [
    ("Familientreffen", "Keine Anmeldung. Gesprochene Sprachen: LU/FR/DE/EN", ["lb", "fr", "de", "en"]),
    ("Wanterfeeling", "Promenade guidée. LU DE FR EN. 1,50 €", ["lb", "de", "fr", "en"]),
    ("Visite guidée en français", "", ["fr"]), ("Führung (DE)", "x", ["de"]),
    ("Film", "Untertitel: FR/DE", []), ("Concert", "Musik DE LA Rue", []), ("", "", []), (None, None, []),
    ("x", "Broschüre erhältlich DE/FR", []), ("x", "Anmeldeformular: DE/FR", []), ("x", "Website LU/FR", []),
    ("Film sous-titré en français", "", []), ("Livres en français", "", []), ("Curatorial Tour – War (EN)", "", ["en"]),
])
def test_what_is_spoken(title, text, spoken):
    assert spoken_there(title, text) == spoken


def test_all_the_languages_of_a_text_in_their_order():
    assert languages_in(f"{LB} {FR}") == ["lb", "fr"]
    assert languages_in(DE) == ["de"] and languages_in("kurz") == []


def test_the_list_says_both(app_module, client, run):
    run(app_module.db.events.insert_one({
        "id": "e", "title": {"de": "Familientreffen"}, "description": {"de": DE + " Gesprochene Sprachen: LU/FR/DE/EN"}, "short": {"de": "x"},
        "start_date": "2999-01-01", "published": True, "town": "Clervaux", "canton": "Clervaux", "category": ["Culture"], "type": "Event", "lat": 50.0, "lng": 6.0}))
    row = run(client.get("/api/events")).json()[0]
    assert (row["text_lang"], row["text_langs"], row["spoken"]) == ("de", [], ["lb", "fr", "de", "en"])


def test_an_address_is_no_second_text():
    long = (DE + " ") * 2 + "Ort: Centre culturel, 12 rue de la Gare, L-9501 Wiltz, à côté de la maison communale de Wiltz."
    assert languages_in(long) == ["de"] and written_in(long) == "de"
