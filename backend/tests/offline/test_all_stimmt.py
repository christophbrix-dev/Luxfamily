"""What the third family test found wrong."""
import pytest

from duplicates import without_duplicates
from fix_wrong_entries import event_change
from geo import in_luxembourg
from readable import is_notice, readable, whole_words
from town_names import is_house


@pytest.mark.parametrize("lat, lng, ok", [
    (48.999631, 7.366889, False), (49.6113, 6.1290, True), (50.1, 6.0, True), (49.47, 5.99, True), (0, 0, False),
    (None, None, False), ("49.6", "6.1", False), (6.13, 49.61, False),
])
def test_a_point_for_an_event_lies_in_the_country(lat, lng, ok):
    assert in_luxembourg(lat, lng) is ok


def test_a_text_ends_with_a_whole_word():
    assert whole_words("arbeiten die Kinder mit natürlichen Materialien", 37) == "arbeiten die Kinder mit natürlichen …"
    assert whole_words("kurz", 120) == "kurz"
    stored = ("Inspiriert von Eva L'Hoests Ausstellung Notes on Weathering, arbeiten die Kinder mit " * 2)[:120]
    assert readable({"title": {"de": "X"}, "short": {"de": stored}})["short"]["de"].endswith(" …")
    for done in ("a" * 110 + " neun Wort", "b" * 110 + " zehn End."):
        assert len(done) == 120 and readable({"title": {"de": "X"}, "short": {"de": done}})["short"]["de"].endswith("…") is not done.endswith(".")
    whole = "Ein Satz, der genau so lang ist, wie er eben ist, und mit einem Punkt endet, weil er hier zu Ende ist."
    assert readable({"title": {"de": "X"}, "short": {"de": whole}})["short"]["de"] == whole


def _text(text, source="Clervaux (Gemeng) — Agenda"):
    return readable({"title": {"de": "X"}, "source_name": source, "description": {"de": text}})["description"]["de"]


def test_an_address_the_page_hides_leaves_no_gap():
    assert _text("Anmeldung telefonisch unter (+352) 92 17 45 oder per E-Mail an . Tarif: 20€") == "Anmeldung telefonisch unter (+352) 92 17 45. Tarif: 20€"
    assert _text("Kontakt: (+352) 92 17 45 oder") == "Kontakt: (+352) 92 17 45"
    assert _text("Anmeldung per E-Mail an info@example.lu.") == "Anmeldung per E-Mail an info@example.lu."
    assert _text("Der Treffpunkt wird mitgeteilt […] \\n").endswith("mitgeteilt …")
    cut = "Wat ass Cyber-Mobbing? " * 6 + "Unhand vun engem Zeechentrickfilm gi verschidde"
    for whole in ("Bitte melden Sie sich per E-Mail an.", "Anmeldung telefonisch oder per E-Mail an. Kosten: 5 €"):
        assert _text(whole) == whole
    assert _text("Anmeldung nur per E-Mail an . Danke.") == "Anmeldung nur per E-Mail. Danke."
    assert _text("Ein schöner Tag für alle. " * 5 + "Eintritt frei", "Casino Luxembourg").endswith("Eintritt frei …")
    assert _text("Wir arbeiten zusammen. " * 5 + "Mit natürlichen M", "Casino Luxembourg").endswith("natürlichen …")
    assert _text(cut, "Dudelange — Sitemap").endswith("verschidde …") and _text(cut, "Pétange — Sitemap") == cut


@pytest.mark.parametrize("title, notice", [
    ("Chrëschtbeemercher-Asammlung an allen Dierfer", True), ("Chrëschtbeem-Sammlung", True),
    ("Enlèvement des sapins de Noël", True), ("Asammele vun de Chrëschtbeemercher", True),
    ("Chrëschtbeemfest", False), ("Chrëschtbeem schmücken mat Kanner", False),
])
def test_the_tree_collection_is_no_outing(title, notice):
    assert is_notice(title) is notice


def test_a_museum_is_not_a_town():
    assert is_house("Villa Vauban - Musée d'Art de la Ville de Luxembourg") and is_house("Cercle Cité - Auditorium Cité")
    assert not any(map(is_house, ("Kirchberg", "Bascharage", "Mullerthal", "Luxembourg", "", None)))
    assert event_change({"title": {"de": "X"}, "town": "Lëtzebuerg City Museum", "canton": "Luxembourg", "venue": "", "source_name": "Ville de Luxembourg — Agenda"}) == {
        "town": "Luxembourg", "venue": "Lëtzebuerg City Museum"}
    assert event_change({"title": {"de": "X"}, "town": "Centre culturel Sandweiler", "canton": "Luxembourg", "source_name": "Sandweiler"}) is None
    assert is_house("The\u0301a\u0302tre des Capucins")


def test_a_planned_path_waits(app_module, client, run):
    run(app_module.db.places.insert_many([{"id": n, "name": n, "family_score": 50, "kind": "cycle_route"} for n in ("PC21 planned", "PC21", "Planned PC8")] + [
        {"id": "none", "name": None, "family_score": 50, "kind": "playground"}]))
    assert {p["id"] for p in run(client.get("/api/places")).json()} == {"PC21", "none"}


def test_the_page_that_moved_when_the_last_seat_went():
    def row(i, slug, **over):
        return {"id": i, "title": {"de": "Wintervögel" + (" (AUSGEBUCHT)" if "ausgebucht" in slug else "")}, "start_date": "2027-01-03",
                "time": "11:00 - 12:00", "town": "Luxembourg", "source_id": "c", "image": "x", "description": {"de": "Vögel " * 20},
                "external_id": f"https://casino.lu/de/agenda/{slug}", **over}
    kept = without_duplicates([row("a", "winter"), row("b", "winter-ausgebucht")])
    assert [r["id"] for r in kept] == ["b"]
    assert len(without_duplicates([row("a", "winter"), row("b", "sommer-ausgebucht")])) == 2
    assert len(without_duplicates([row("a", "winter"), row("b", "winter-ausgebucht", time="14:00 - 15:00")])) == 2
