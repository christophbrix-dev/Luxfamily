"""The app repeats what a source said, and nothing else.

All 3,430 stored events carried rating 4.5, "Any weather" and "See venue", and
the model defaults added "own food allowed" and "restrooms available". Not one
of those came from an organiser. Every other test had these values in its
fixtures, which is why a constant looked like data for months.
"""
import importers
from known_facts import is_whole_life, only_known
from osm_ingest import _compile_filter
from osm_taxonomy import CATEGORIES
from tests.offline.test_unknown_price_and_age import get, make_event, seed

SAME = lambda v: {"en": v, "de": v, "fr": v}  # noqa: E731
EMPTY = SAME("")

# What the importer wrote for every event until now.
OLD_ROW = {
    "rating": 4.5, "accessibility": SAME("See venue"),
    "weather_fit": SAME("Any weather"),
    "age_min": 0, "age_max": 99, "age_source": "source",
}


class TestTheRule:
    def test_a_rating_without_raters_is_not_a_rating(self):
        assert only_known({"rating": 4.5})["rating"] is None
        assert only_known({"rating": 4.5, "rating_count": 0})["rating"] is None

    def test_a_real_rating_comes_back_by_itself(self):
        assert only_known({"rating": 4.2, "rating_count": 11})["rating"] == 4.2

    def test_placeholders_become_silence(self):
        out = only_known(OLD_ROW)
        assert out["accessibility"] == EMPTY and out["weather_fit"] == EMPTY

    def test_something_an_editor_wrote_stays(self):
        text = {"en": "Any weather", "de": "Bei jedem Wetter", "fr": ""}
        assert only_known({"weather_fit": text})["weather_fit"] == text

    def test_the_default_age_range_is_not_a_statement(self):
        assert only_known(OLD_ROW)["age_source"] == "unknown"

    def test_a_narrower_source_default_is(self):
        row = {"age_min": 6, "age_max": 99, "age_source": "source"}
        assert only_known(row)["age_source"] == "source"

    def test_an_event_that_says_all_ages_is_believed(self):
        row = {"age_min": 0, "age_max": 99, "age_source": "event"}
        assert only_known(row)["age_source"] == "event"

    def test_the_stored_row_is_not_changed(self):
        row = dict(OLD_ROW)
        only_known(row)
        assert row == OLD_ROW

    def test_missing_bounds_count_as_open(self):
        assert is_whole_life(None, None)
        assert not is_whole_life(None, 12)


class TestTheApiObeysIt:
    def seed_old(self, app_module, run):
        doc = make_event(**OLD_ROW)
        del doc["food_allowed"], doc["restrooms"]  # no stored event has them
        run(app_module.db.events.insert_one(doc))

    def test_in_the_list(self, app_module, client, run):
        self.seed_old(app_module, run)
        row = get(client, run, "/api/events").json()[0]
        assert row["rating"] is None and row["age_source"] == "unknown"

    def test_on_the_detail_page(self, app_module, client, run):
        self.seed_old(app_module, run)
        body = get(client, run, "/api/events/ev-unknown").json()
        assert body["rating"] is None
        assert body["weather_fit"] == EMPTY and body["accessibility"] == EMPTY
        assert body["food_allowed"] is None and body["restrooms"] is None

    def test_a_counted_rating_reaches_the_list(self, app_module, client, run):
        """The count has to be in the projection, or no star could ever return."""
        seed(app_module, run, rating=4.2, rating_count=11)
        assert get(client, run, "/api/events").json()[0]["rating"] == 4.2


class TestTheImporterStaysSilent:
    def build(self, **source):
        return importers._build_event_doc(
            title="Buergbrennen", description="Mat Äerzebulli.",
            start_date="2027-02-14", end_date=None, time_str="19:00",
            lat=49.97, lng=5.89, town="Winseler", image="", external_id="x",
            source={"id": "s", "name": "S", **source},
        )

    def test_it_writes_nothing_it_was_not_told(self):
        doc = self.build(age_min_default=0, age_max_default=99)
        assert doc["rating"] is None
        assert doc["weather_fit"] == EMPTY and doc["accessibility"] == EMPTY
        assert doc["age_source"] == "unknown"

    def test_a_curated_source_age_still_counts(self):
        doc = self.build(age_min_default=6, age_max_default=99)
        assert doc["age_source"] == "source" and doc["age_min"] == 6


class TestASaunaIsNotAPool:
    def matches(self, tags):
        return any(_compile_filter(f)(tags) for f in CATEGORIES["swimming"]["filters"])

    def test_the_spa_in_doncols_is_out(self):
        assert not self.matches({"amenity": "public_bath", "leisure": "sauna"})

    def test_a_public_bath_stays(self):
        assert self.matches({"amenity": "public_bath"})
