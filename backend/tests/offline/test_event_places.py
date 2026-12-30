"""The hall, the street, and the point on the map.

A wrong exact point is worse than an honest vague one: a circle over a commune
makes a parent look the address up, a pin in a forest makes them drive there.
All twelve events in Mamer had such a pin. So most of these tests are about
answers that must be refused.
"""
import asyncio
from collections import Counter

import mongomock
import pytest

import fix_event_places as fix
import geocode_events as geo
import importers
from event_places import Venue, declared_venue, names_a_street, street_queries
from geocoders import GeoResult

MAMER = (49.6275, 6.0230)


def place(name, address=""):
    return {"@type": "Place", "name": name, "address": address}


class TestReadingTheVenue:
    def test_a_name_and_a_line_of_address(self):
        assert declared_venue(place("Salle des Fêtes Holzem", "5, route de Garnich, L-8277 Holzem")) \
            == Venue("Salle des Fêtes Holzem", "5, route de Garnich, L-8277 Holzem")

    def test_an_address_written_as_an_object(self):
        address = {"streetAddress": "5, route de Garnich", "postalCode": "L-8277", "addressLocality": "Holzem"}
        assert declared_venue(place("Festsall", address)).address == "5, route de Garnich, L-8277 Holzem"

    @pytest.mark.parametrize("location", [
        None, "", [], {}, place(""), place("A définir"), place("Larochette"), place("Mamer", "Mamer"),
        place("Commune de Larochette - Gemeng Fiels"),
    ])
    def test_nothing_said_is_nothing(self, location):
        assert declared_venue(location) == Venue()

    def test_the_name_repeated_as_address_is_said_once(self):
        assert declared_venue(place("84, route de Luxembourg", "84, route de Luxembourg")).address == ""

    def test_a_village_in_the_commune_is_worth_keeping(self):
        assert declared_venue(place("Surré")).name == "Surré"


class TestAskingForTheStreet:
    def test_a_postcode_needs_no_town(self):
        assert street_queries("Festsall", "8, Schoulstrooss L-6833 Biwer", "Biwer") == ["8, Schoulstrooss 6833 Biwer"]

    def test_without_one_the_town_goes_along_first(self):
        assert street_queries("Centre", "5, rue de la Poste", "Colmar-Berg")[0] == "5, rue de la Poste, Colmar-Berg"

    def test_the_street_may_be_the_name(self):
        assert street_queries("Place J.F. Kennedy", "L-4760 Pétange", "Pétange") == ["Place J.F. Kennedy, 4760 Pétange"]

    @pytest.mark.parametrize("text", ["Surré", "Salle des fêtes Troine", "Centre culturel", "L-4760 Pétange", ""])
    def test_a_name_is_not_a_street(self, text):
        assert not names_a_street(text)


def answer(label, lat=MAMER[0], lng=MAMER[1], precision="address"):
    return GeoResult(lat, lng, precision, "geoportail.lu", label)


class TestBelievingTheAnswer:
    centre = GeoResult(*MAMER, "commune", "places", "Mamer")

    def test_the_street_that_was_asked_for(self):
        hit = answer("5 Route de Garnich,8277 Holzem", 49.6150, 5.9990)
        assert geo.believable("5, route de Garnich, 8277 Holzem", hit, self.centre)

    def test_another_street(self):
        assert not geo.believable("5, route de Garnich, 8277 Holzem", answer("5 Rue du Moulin,8277 Olm"), self.centre)

    def test_the_same_street_in_another_town(self):
        hit = answer("5 Rue de la Poste,9250 Diekirch", 49.8683, 6.1560)
        assert not geo.believable("5, rue de la Poste", hit, self.centre)

    def test_another_postcode(self):
        assert not geo.believable("1, rue de l'Église 8277 Holzem", answer("1 Rue de l'Église,8250 Mamer"), self.centre)

    def test_without_a_centre_only_a_postcode_convinces(self):
        assert geo.believable("5, route de Garnich 8277 Holzem", answer("5 Route de Garnich,8277 Holzem"), None)
        assert not geo.believable("5, route de Garnich", answer("5 Route de Garnich,8277 Holzem"), None)


class Service:
    """A stand-in for the address service."""

    def __init__(self, answers=None, down=False):
        self.answers, self.down, self.asked, self.unreachable = answers or {}, down, [], False

    def geocode(self, query):
        self.asked.append(query)
        self.unreachable = self.down
        return None if self.down else self.answers.get(query)


@pytest.fixture
def service(monkeypatch):
    def install(**kwargs):
        stub = Service(**kwargs)
        monkeypatch.setattr(geo, "geocoder_for", lambda country="LU": stub)
        monkeypatch.setattr(fix, "geocoder_for", lambda country="LU": stub)
        monkeypatch.setattr(geo, "REQUEST_PAUSE_S", 0)
        return stub
    return install


@pytest.fixture
def db():
    d = mongomock.MongoClient().t
    d.places.insert_many(
        [{"name": f"Spielplatz {i}", "commune": "Mamer", "lat": MAMER[0], "lng": MAMER[1]} for i in range(6)]
        + [{"name": "Mamerlach", "commune": "Mersch", "lat": 49.7327, "lng": 6.0957}])
    return d


def event(**over):
    return {"id": "e", "title": {"de": "Repair Café"}, "town": "Mamer", "canton": "Capellen",
            "start_date": "2027-01-16", "lat": 49.7327, "lng": 6.0957,
            "geocode_precision": "address", "geocode_source": "places",
            "external_id": "https://mamer.test/e/", **over}


HOLZEM = {"venue": "Salle des Fêtes Holzem", "venue_address": "5, route de Garnich, L-8277 Holzem"}


class TestPlacingAnEvent:
    def test_a_commune_is_not_looked_up_as_a_building(self, db, service):
        service()
        assert geo.resolve(db, event(), {}).precision == "commune"

    def test_the_address_wins(self, db, service):
        service(answers={"5, route de Garnich, 8277 Holzem": answer("5 Route de Garnich,8277 Holzem", 49.615, 5.999)})
        hit = geo.resolve(db, event(**HOLZEM), {})
        assert (hit.lat, hit.precision) == (49.615, "address")

    def test_an_outage_is_not_remembered_as_an_answer(self, db, service):
        service(down=True)
        cache = {}
        assert geo.resolve_venue(db, event(**HOLZEM), cache) is None
        assert cache == {}

    def test_a_building_on_our_own_map(self, db, service):
        service()
        db.places.insert_one({"name": "Kulturhaus", "commune": "Mamer", "lat": 49.63, "lng": 6.02})
        assert geo.resolve_venue(db, event(venue="Kulturhaus"), {}).lat == 49.63

    def test_the_scheduled_pass_stops_and_leaves_the_event_waiting(self, db, service, monkeypatch):
        stub = service(down=True)
        db.events.insert_many([event(id=str(i), geocode_precision="source_default") for i in range(5)])
        monkeypatch.setattr(geo, "MongoClient", lambda url: type("C", (), {
            "__getitem__": lambda self, name: db, "close": lambda self: None})())
        assert geo.geocode_pending() == {"unreachable": 1}
        assert len(stub.asked) == 1
        assert db.events.count_documents({"geocode_precision": "source_default"}) == 5


PAGE = ('<div class="mec-wrap"></div><script type="application/ld+json">{"@context":"https://schema.org",'
        '"@type":"Event","name":"X","startDate":"2027-01-16","url":"https://mamer.test/e/","location":'
        '{"@type":"Place","name":"Salle des Fêtes Holzem","address":"5, route de Garnich, L-8277 Holzem"}}</script>')


class TestTheVillageBehindTheHall:
    """27 of the first 48 events of Wiltz and Clervaux stood in the wrong village."""

    def clervaux(self, venue):
        return event(town="Clervaux", canton="Clervaux", venue=venue)

    def test_a_hall_known_by_name_is_asked_for_by_its_address(self, db, service):
        stub = service(answers={"1, Driicht, 9764 Marnach": answer("1, Driicht 9764 Marnach", 50.0541, 6.0619)})
        hit = geo.resolve_venue(db, self.clervaux("Cube 521"), {})
        assert (hit.lat, hit.precision) == (50.0541, "address") and len(stub.asked) == 1

    def test_the_hall_says_the_village_when_the_service_is_down(self, db, service):
        service(down=True)
        hit = geo.resolve(db, self.clervaux("Club Haus op der Heed"), {})
        assert (round(hit.lat, 2), hit.precision) == (50.1, "locality")

    @pytest.mark.parametrize("venue, town, lat", [
        ("Parking Centre Culturel Lieler", "Clervaux", 50.1244),
        ("Eltereforum Marnach", "Clervaux", 50.0539),
        ("Kiirch zu Eeschwëller", "Wiltz", 49.9940),
        ("Am Pëtz zu Wegdichen", "Wiltz", 49.9728),
        ('Hall polyvalent "Am Pëtz" à Weidingen', "Wiltz", 49.9728),
    ])
    def test_named_after_its_village(self, db, service, venue, town, lat):
        service()
        assert geo.resolve(db, event(town=town, venue=venue), {}).lat == lat

    @pytest.mark.parametrize("venue, town", [
        ("Pavillon Clervaux", "Clervaux"), ("Restaurant Reiff", "Clervaux"), ("", "Clervaux"),
        ("Restaurant X, 12, route de Marnach", "Clervaux"), ("Schlass Clervaux (Chorale Marnach)", "Clervaux"),
        ("Harmonie Eschweiler, Schlass Wiltz", "Wiltz"), ("Galerie Röder", "Clervaux"),
        # Another Marnach is not ours to place.
        ("Salle Marnach", "Mamer"),
    ])
    def test_nothing_said_is_nothing(self, venue, town):
        assert geo.venue_village(event(town=town, venue=venue)) is None

    def test_a_place_named_in_the_title_is_closer_than_its_village(self, db, service):
        service()
        db.places.insert_one({"name": "Robbesscheier", "commune": "Clervaux", "lat": 50.0328, "lng": 6.0382})
        hit = geo.resolve(db, {**self.clervaux("Munshausen"), "title": {"de": "Robbesscheier — Kutschfahrt"}}, {})
        assert (hit.lat, hit.precision) == (50.0328, "address")

    @pytest.mark.parametrize("down", [True, False])
    def test_the_repair_never_trades_a_door_for_a_village(self, db, service, down):
        service(down=down)
        door = {**self.clervaux("Cube 521"), "geocode_source": "geoportail.lu", "lat": 50.0541, "lng": 6.0619}
        assert fix.build_plan(db, [door], {}, Counter()) == []
        (_, new), = fix.build_plan(db, [{**door, "geocode_precision": "locality", "lat": 50.056, "lng": 6.027}], {}, Counter())
        assert new["lat"] == 50.0539


class TestTheRepair:
    def plan(self, db, docs, page=PAGE):
        read = []

        async def reader(url):
            read.append(url)
            return page
        tally = Counter()
        venues = asyncio.run(fix.collect_venues(docs, reader, tally))
        return fix.build_plan(db, docs, venues, tally), read

    def test_names_go_in_while_the_service_is_down(self, db, service):
        service(down=True)
        (_, new), = self.plan(db, [event(geocode_precision="locality", geocode_source="geoportail.lu")])[0]
        assert new == HOLZEM

    def test_a_point_that_was_never_true_becomes_a_vague_one(self, db, service):
        service(down=True)
        (_, new), = self.plan(db, [event()])[0]
        assert new["geocode_precision"] == "commune" and round(new["lat"], 3) == round(MAMER[0], 3)

    def test_a_named_event_is_not_fetched_again(self, db, service):
        service()
        assert self.plan(db, [event(**HOLZEM)])[1] == []

    def test_another_calendar_is_left_alone(self, db, service):
        service()
        docs = [event(geocode_precision="locality")]
        assert self.plan(db, docs, "<html></html>")[0] == []


class TestTheImporterKeepsIt:
    def test_from_the_json_ld(self, app_module, run, monkeypatch):
        from datetime import date, timedelta
        soon = (date.today() + timedelta(days=30)).isoformat()

        async def fetch(url, timeout=30.0):
            return PAGE.replace("2027-01-16", soon)
        monkeypatch.setattr(importers, "_fetch_text", fetch)
        run(importers._import_json_ld({"id": "s", "name": "S", "url": "https://mamer.test/"}, app_module.db))
        doc = run(app_module.db.events.find_one({}))
        assert (doc["venue"], doc["venue_address"]) == tuple(HOLZEM.values())


class TestTheAppIsTold:
    def test_the_event_page_gets_the_venue_and_how_sure_we_are(self, app_module, client, run):
        from tests.offline.test_unknown_price_and_age import get, make_event
        run(app_module.db.events.insert_one(make_event(id="e", geocode_precision="commune", **HOLZEM)))
        body = get(client, run, "/api/events/e").json()
        assert body["venue_address"] == HOLZEM["venue_address"]
        assert body["geocode_precision"] == "commune"
