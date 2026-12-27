"""An age somebody typed in by hand is a stated one.

The app prints an age only when `age_source` is "event". An editor correcting
"6-99" to "6-10" left the mark at "source", an estimate for the whole house, and
the reader went on seeing "no age given".
"""
import pytest


@pytest.fixture
def event(app_module, run):
    run(app_module.db.events.insert_one({
        "id": "ev-age", "title": {"en": "a", "de": "a", "fr": "a"},
        "short": {"en": "", "de": "", "fr": ""}, "description": {"en": "", "de": "", "fr": ""},
        "type": "Event", "canton": "Luxembourg", "town": "Luxembourg", "category": ["Music"],
        "start_date": "2099-01-01", "age_min": 6, "age_max": 99, "age_source": "source",
        "price_label": {"en": "", "de": "", "fr": ""}, "price_adult": None, "price_child": None,
        "weather_fit": {"en": "", "de": "", "fr": ""}, "accessibility": {"en": "", "de": "", "fr": ""},
        "time": "", "end_date": None, "image": "", "lat": 49.6, "lng": 6.1, "published": True,
        "created_at": "2026-01-01T00:00:00+00:00", "updated_at": "2026-01-01T00:00:00+00:00",
    }))
    return "ev-age"


def _patch(app_module, client, run, headers, event_id, body):
    response = run(client.patch(f"/api/admin/events/{event_id}", json=body, headers=headers))
    assert response.status_code == 200, response.text
    return run(app_module.db.events.find_one({"id": event_id}))


def test_a_changed_age_counts_as_stated(app_module, client, run, admin_headers, event):
    stored = _patch(app_module, client, run, admin_headers, event, {"age_min": 6, "age_max": 10})
    assert (stored["age_max"], stored["age_source"]) == (10, "event")


def test_the_same_numbers_sent_back_prove_nothing(app_module, client, run, admin_headers, event):
    """The editor sends the whole form, whatever was changed in it."""
    stored = _patch(app_module, client, run, admin_headers, event,
                    {"town": "Kirchberg", "age_min": 6, "age_max": 99})
    assert (stored["town"], stored["age_source"]) == ("Kirchberg", "source")


def test_an_edit_that_does_not_touch_the_age_leaves_it(app_module, client, run, admin_headers, event):
    assert _patch(app_module, client, run, admin_headers, event, {"town": "Esch"})["age_source"] == "source"
