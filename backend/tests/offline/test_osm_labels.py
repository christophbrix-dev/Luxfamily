"""Every kind of place has a name in every language the app speaks.

/api/places/meta reads the labels by key, so one missing label would not show
as a gap in one language: the whole answer would fail, for everybody.
"""
import pytest

from osm_taxonomy import CATEGORIES, GROUPS

LANGUAGES = ("lb", "de", "fr", "pt", "en")


@pytest.mark.parametrize("table", [GROUPS, CATEGORIES], ids=["groups", "categories"])
@pytest.mark.parametrize("lang", LANGUAGES)
def test_every_entry_has_a_label(table, lang):
    missing = [key for key, entry in table.items() if not entry.get(f"label_{lang}", "").strip()]
    assert missing == []
