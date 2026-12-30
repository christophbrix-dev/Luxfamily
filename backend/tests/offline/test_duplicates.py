"""One event, one card — and never one card for two events.

The second half is the one that matters. A repeated concert is untidy; a
bonfire missing from the list is a family that stayed at home. Every case
below is taken from the real list of December 2026.
"""
import itertools

from duplicates import without_duplicates
from tests.offline.test_unknown_price_and_age import get, make_event

_number = itertools.count(1)


def row(title, url, **over):
    doc = {
        "id": f"e{next(_number):03d}", "title": {"de": title, "en": title, "fr": title},
        "start_date": "2027-02-13", "end_date": None, "time": "", "town": "Esch",
        "source_id": "s1", "external_id": url, "image": "",
        "description": {"de": title, "en": title, "fr": title},
    }
    doc.update(over)
    return doc


def shown(*rows):
    return [r["id"] for r in without_duplicates(rows)]


class TestOneEventOneCard:
    def test_the_same_page_through_two_sources(self):
        url = "https://www.kaerjeng.lu/evenement/ski/"
        a = row("Ski", url, source_id="s1", town="Bascharage")
        b = row("Ski", "https://kaerjeng.lu/evenement/ski", source_id="s2", town="Käerjeng")
        assert len(shown(a, b)) == 1

    def test_a_concert_in_three_languages(self):
        rows = [row("Bartoli", f"https://philharmonie.lu/{lang}/bartoli",
                    description={"de": text * 12})
                for lang, text in (("en", "songs "), ("de", "Lieder "), ("fr", "chants "))]
        assert shown(*rows) == [rows[1]["id"]], "the German entry stands for the others"

    def test_translated_titles_with_the_same_picture(self):
        a = row("Workshop für alle", "https://casino.lu/de/x", image="p.jpg", time="16:00")
        b = row("Atelier pour tous", "https://casino.lu/fr/y", image="p.jpg", time="16:00")
        assert shown(a, b) == [a["id"]]

    def test_a_workshop_sold_out_and_one_that_is_not(self):
        """The Casino's winter birds stood there six times: two workshops, three languages."""
        open_ = [row(t, f"https://casino.lu/{lang}/1", image="p.jpg", time="11:00 - 12:00")
                 for lang, t in (("de", "Wintervögel"), ("fr", "Oiseaux d'hiver"), ("en", "Winter Birds"))]
        full = [row(f"{t} ({mark})", f"https://casino.lu/{lang}/2", image="p.jpg", time="11:00 - 12:00")
                for lang, t, mark in (("de", "Wintervögel", "AUSGEBUCHT"), ("fr", "Oiseaux d'hiver", "COMPLET"),
                                      ("en", "Winter Birds", "FULLY BOOKED"))]
        assert shown(*open_, *full) == [open_[0]["id"], full[0]["id"]]

    def test_only_one_language_says_sold_out_yet(self):
        rows = [row(t, f"https://casino.lu/{lang}/1", image="p.jpg", time="11:00")
                for lang, t in (("de", "Wintervögel (AUSGEBUCHT)"), ("fr", "Oiseaux d'hiver"), ("en", "Winter Birds"))]
        assert shown(*rows) == [rows[0]["id"]]

    def test_a_sister_site_in_the_same_source(self):
        a = row("Fontaines D.C.", "https://rockhal.lu/shows/f/", time="19:00")
        b = row("Fontaines D.C.", "https://rocklab.lu/shows/f/", time="19:00")
        assert len(shown(a, b)) == 1

    def test_the_fuller_entry_is_kept(self):
        a = row("Brocante", "https://p.lu/1", time="10:00")
        b = row("Brocante", "https://p.lu/2", image="p.jpg", time="10:00")
        assert shown(a, b) == [b["id"]]


    def test_an_event_that_moved_to_a_new_address(self):
        """Mudam's children's visit: the old page is dead and never gave a time."""
        old = row("Visit", "https://mudam.com/x/visite-24-jul-2026", page_gone_since="2026-12-22T19:00:00+00:00")
        new = row("Visit", "https://mudam.com/x/visit-30-dec-2026", time="15:00 - 15:45")
        assert shown(old, new) == [new["id"]]


class TestTwoEventsStayTwo:
    def test_a_bonfire_in_every_village(self):
        rows = [row("Buergbrennen", f"https://{t}.lu/events/buergbrennen/", town=t, source_id=t)
                for t in ("rumelange", "lintgen", "larochette", "weiler")]
        assert len(shown(*rows)) == 4

    def test_villages_listed_by_one_regional_site(self):
        rows = [row("Buergbrennen", f"https://region.lu/{t}", town=t) for t in ("Wiltz", "Winseler")]
        assert len(shown(*rows)) == 2

    def test_two_showings_on_one_day(self):
        rows = [row("Luxembourg du rire", f"https://rockhal.lu/{t}", time=t)
                for t in ("16:00", "20:00")]
        assert len(shown(*rows)) == 2

    def test_an_entry_without_a_time_does_not_join_two_showings(self):
        rows = [row("Rire", f"https://rockhal.lu/{i}", time=t)
                for i, t in enumerate(("", "16:00", "20:00"))]
        kept = {r["time"] for r in without_duplicates(rows)}
        assert {"16:00", "20:00"} <= kept

    def test_two_stops_of_the_library_bus(self):
        """Same title, day, town and text; the times are only on the pages."""
        text = {"de": "Le Bicherbus parcourt l'ensemble du pays en 14 tournées. " * 3}
        rows = [row("Bicherbus", f"https://petange.lu/events/bicherbus-{i}/", description=text)
                for i in (679, 475)]
        assert len(shown(*rows)) == 2

    def test_the_same_event_on_another_day(self):
        url = "https://petange.lu/events/bicherbus/"
        assert len(shown(row("Bicherbus", url), row("Bicherbus", url, start_date="2027-03-01"))) == 2

    def test_two_entries_that_describe_different_things(self):
        a = row("Atelier", "https://m.lu/1", description={"de": "Mir molen mat Waasserfaarwen. " * 4})
        b = row("Atelier", "https://m.lu/2", description={"de": "Mir baue Vullenhaiser aus Holz. " * 4})
        assert len(shown(a, b)) == 2

    def test_one_picture_and_two_events_per_language_is_left_alone(self):
        rows = [row(t, f"https://casino.lu/{u}", image="p.jpg")
                for t, u in (("Führung", "de/a"), ("Malkurs", "de/b"), ("Visite", "fr/a"))]
        assert len(shown(*rows)) == 3

    def test_events_apart_only_by_their_query(self):
        rows = [row(t, f"https://x.lu/agenda?id={i}") for i, t in enumerate(("Kino", "Theater"))]
        assert len(shown(*rows)) == 2

    def test_the_order_of_the_list_survives(self):
        rows = [row(t, f"https://x.lu/{t}") for t in ("C", "A", "B")]
        assert shown(*rows) == [r["id"] for r in rows]


class TestTheListInTheApp:
    def seed(self, app_module, run):
        for i in range(4):
            for lang in ("fr", "de"):
                run(app_module.db.events.insert_one(make_event(
                    id=f"{i}-{lang}", source_id="ph",
                    title={"en": f"T{i}", "de": f"T{i}", "fr": f"T{i}"} if i else
                          {k: "Chapeau" if lang == "fr" else "Hut" for k in ("en", "de", "fr")},
                    image="p0.jpg" if i == 0 else "",
                    external_id=f"https://ph.lu/{lang}/{i}")))

    def test_pages_and_total_count_events_not_entries(self, app_module, client, run):
        self.seed(app_module, run)

        async def pages():
            async with client as c:
                return [await c.get(f"/api/events?limit=2&skip={s}") for s in (0, 2, 4)]
        answers = run(pages())
        ids = [e["id"] for a in answers for e in a.json()]
        assert sorted(ids) == ["0-de", "1-de", "2-de", "3-de"]
        assert {a.headers["X-Total-Count"] for a in answers} == {"4"}

    def test_a_search_in_the_other_language_still_finds_it(self, app_module, client, run):
        self.seed(app_module, run)
        found = get(client, run, "/api/events?q=Chapeau").json()
        assert [e["id"] for e in found] == ["0-fr"]
