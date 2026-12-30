"""The repair touches a misread price and an unread age, and nothing else."""
import mongomock
import pytest

from fix_ticket_ages import apply_plan, change

TICKET = "Erwachsene: 15 € Kinder (6-12 Jahre): 6 €"
WHOLE = {"age_min_default": 0, "age_max_default": 99}


def _doc(text, low, high, source):
    return {"id": "e", "title": {"de": "Fest"}, "description": {"de": text},
            "age_min": low, "age_max": high, "age_source": source}


def _ages(low, high, source):
    return {"age_min": low, "age_max": high, "age_source": source}


@pytest.mark.parametrize("doc, source, expected", [
    (_doc(TICKET, 6, 12, "event"), WHOLE, _ages(0, 99, "unknown")),
    (_doc(TICKET, 6, 12, "event"), {"age_min_default": 10, "age_max_default": 99}, _ages(10, 99, "source")),
    (_doc("5 € fir Kanner vu 6 bis 12 Joer", 0, 12, "event"), WHOLE, _ages(0, 99, "unknown")),
    (_doc("Vu 4 Joer un", 0, 99, "unknown"), WHOLE, _ages(4, 99, "event")),
    # Typed in by an editor: the numbers are not the ticket's.
    (_doc(TICKET, 3, 99, "event"), WHOLE, None),
    (_doc("Fir Kanner ab 3 Joer", 3, 99, "event"), WHOLE, None),
    (_doc("Concert", 10, 99, "source"), WHOLE, None),
])
def test_what_changes(doc, source, expected):
    assert change(doc, source) == expected


def test_a_short_cut_off_before_the_price_is_not_an_age():
    """Wherever the importer cut, the copy must not outvote the whole text."""
    for cut in range(1, len(TICKET)):
        doc = _doc(TICKET, 0, 99, "unknown")
        doc["short"] = {"de": TICKET[:cut]}
        assert change(doc, WHOLE) is None, TICKET[:cut]
        doc.update(_ages(6, 12, "event"))
        assert change(doc, WHOLE) == _ages(0, 99, "unknown"), TICKET[:cut]


def test_an_event_that_changed_since_is_skipped():
    db = mongomock.MongoClient().db
    db.events.insert_many([{"id": "a", **_ages(6, 12, "event")}, {"id": "b", **_ages(3, 12, "event")}])
    plan = [{"id": i, "old": _ages(6, 12, "event"), "new": _ages(0, 99, "unknown")} for i in "ab"]
    assert apply_plan(db, plan) == (1, 1)
    assert db.events.find_one({"id": "a"})["age_before"] == _ages(6, 12, "event")
    assert db.events.find_one({"id": "b"})["age_min"] == 3
