"""Texts fit to be read, and announcements that are not outings.

Every example is a title or a description from the list of December 2026.
"""
import pytest

from readable import is_notice, readable, tidy_text, tidy_title
from tests.offline.test_unknown_price_and_age import make_event


class TestTitles:
    @pytest.mark.parametrize("raw,day,shown", [
        ("Mozart Requiem | 05.03.2027 19:30", "2027-03-05", "Mozart Requiem"),
        ("Visit for children (FR) – 30 Dec 2026", "2026-12-30", "Visit for children (FR)"),
        ("Chasse aux oeufs (De plus amples informations suivront prochainement)", "2027-03-28", "Chasse aux oeufs"),
        ("Frank Lemaire &amp; Maxim", "2027-01-01", "Frank Lemaire & Maxim"),
    ])
    def test_what_the_card_says_anyway_goes(self, raw, day, shown):
        assert tidy_title(raw, day) == shown

    @pytest.mark.parametrize("title", [
        "Mozart Requiem | 06.03.2027 19:30", "Silvester 2026", "WINTER MOMENTS 2026-2027: Spillnomëtteg",
        "Journée internationale du Sport Féminin 2027", "10. VEINER PABEIER-A BEICHERDEEG", "",
    ])
    def test_everything_else_stays(self, title):
        assert tidy_title(title, "2027-03-05") == title


class TestDescriptions:
    @pytest.mark.parametrize("raw", [
        '[pdf-embedder url="https://lenningen.lu/wp-content/uploads/2023/01/Spillowend.pdf"]',
        '[pdf-embedder url="https://lenningen.lu/wp-content/up',   # `short` is cut off
        "SPILLOWEND", "Veuillez trouver ci-joint le dépliant à télécharger: FLYER.pdf",
    ])
    def test_nothing_said_is_nothing(self, raw):
        assert tidy_text(raw, "Spillowend") == ""

    def test_what_a_person_wrote_in_brackets_stays(self):
        assert tidy_text("[TEMPLE OF METAL] Doors 18:00 [FR]", "X") == "[TEMPLE OF METAL] Doors 18:00 [FR]"

    def test_the_raw_title_below_the_tidy_one_is_still_a_repetition(self):
        raw = {"de": "Concert | 05.03.2027 19:30"}
        doc = readable({"title": raw, "short": raw, "description": raw, "start_date": "2027-03-05"})
        assert (doc["title"]["de"], doc["short"]["de"], doc["description"]["de"]) == ("Concert", "", "")


class TestNotices:
    @pytest.mark.parametrize("title", [
        "Assemblée générale – Harmonie Clemency", "Assemblee générale", "Generalversammlung Landjugend Furen",
        "Verre", "Pabeier – Papier", "Biooffäll – Biodéchets", "Déchets encombrants – Sperrmüll",
        "Asammele vu Chrëschtbeemercher", "Enlèvement des sapins de Noël", "Fermeture de fin d’année",
        "Late Night Bus pour la nuit du 31 décembre", "Silvester / Late Night Bus", "NightLifeBus: Silvester 2026", "Valorlux", "Versammlung für die lokalen Vereine",
        "Programm Zooschule Sommersaison - C1 | Parc Merveilleux", "Veranstaltungen | Parc Merveilleux Bettembourg",
        "Horaires centres STEP", "SÉANCES D’INFORMATION JURIDIQUES GRATUITES",
    ])
    def test_not_an_outing(self, title):
        assert is_notice({"de": title})

    @pytest.mark.parametrize("title", [
        "10. VEINER PABEIER-A BEICHERDEEG", "Buergbrennen", "Repair Café", "Bicherbus", "Neijoerschpatt CSV Dippech",
        "Atelier papier mâché", "Chasse au trésor Fairtrade", "Info-Kaffee Demenz Balance Model",
        "Night Bus Party", "Nightbus Tour – Lichter der Stadt", "Silvester 2026", "Amicale Carpe Vitam – Beemercher asammelen",
        "Late Glass: Verre et lumière", "Chrëschtbeemverkaf", "Bal de la St. Sylvestre",
    ])
    def test_an_outing(self, title):
        assert not is_notice({"de": title})

    def test_out_of_the_list_but_not_out_of_reach(self, app_module, client, run):
        for i, title in (("a", "Verre"), ("b", "Kannertheater")):
            run(app_module.db.events.insert_one(make_event(id=i, title={"en": title, "de": title, "fr": title})))

        async def both():
            async with client as c:
                return await c.get("/api/events"), await c.get("/api/events/a")
        listed, direct = run(both())
        assert [e["id"] for e in listed.json()] == ["b"] and listed.headers["X-Total-Count"] == "1"
        assert direct.status_code == 200
