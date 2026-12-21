"""A card showed the page's scaffolding instead of the concert.

Under the title of an event in Vianden stood, word for word:

    <div class="wpb-content-wrapper"><div class="vc_row wpb_row vc_row-fluid …

The scraped importers never had this problem: they read a page through
BeautifulSoup, which hands back text. The JSON-LD ones take `description`
straight from the page's own structured data, and two Luxembourg sites put raw
HTML inside that JSON string. 24 of the 802 events in the list read that way.

Two things decide whether this is done well rather than merely done:

  - the entities have to go too. A regex over `<...>` leaves "&amp;" and
    "&nbsp;" standing, which reads worse than the tags did.
  - "<" in prose is not markup. "Kanner < 6 Joer" is a price band, and
    stripping it would change what a source said.
"""
import importers


class TestItTurnsMarkupIntoTheSentence:
    def test_a_paragraph_loses_its_tags(self):
        assert importers._strip_markup("<p>Lederverarbeitung ass al.</p>") == "Lederverarbeitung ass al."

    def test_the_page_builder_scaffolding_comes_off(self):
        """The case that was on screen."""
        raw = ('<div class="wpb-content-wrapper" id="wpb-content-root">'
               '<div class="vc_row wpb_row vc_row-fluid dt-default" style="margin-top: 0px;">'
               "<p>Konzert, Sonndeg den 24. Januar.</p></div></div>")
        assert importers._strip_markup(raw) == "Konzert, Sonndeg den 24. Januar."

    def test_two_paragraphs_do_not_weld_together(self):
        """Without a separator "</p><p>" joins the last word to the first."""
        assert importers._strip_markup("<p>Éischt Saz.</p><p>Zweet Saz.</p>") == "Éischt Saz. Zweet Saz."

    def test_entities_are_decoded_not_left_behind(self):
        """A regex over the tags would leave "&amp;" and "&nbsp;" standing,
        which reads worse than the tags did. BeautifulSoup decodes them.

        Checked through the pair, not through _strip_markup alone: "&nbsp;"
        decodes to U+00A0, and whitespace belongs to _normalise_text, which
        already names that character along with the zero-width space and the
        byte-order mark. Doing it twice would mean two places to keep right.
        """
        out = importers._normalise_text(
            importers._strip_markup("<p>Kaffi&nbsp;&amp;&nbsp;Kuch</p>"))
        assert out == "Kaffi & Kuch"

    def test_the_decoded_nbsp_is_a_real_space_afterwards(self):
        """A non-breaking space stored in a description is invisible and
        breaks line wrapping in the app for no reason anybody can see."""
        out = importers._normalise_text(importers._strip_markup("<p>a&nbsp;b</p>"))
        assert "\xa0" not in out

    def test_a_heading_is_kept_as_text(self):
        assert importers._strip_markup("<h2>NOITE DE COIMBRA</h2>") == "NOITE DE COIMBRA"


class TestItLeavesProseAlone:
    def test_plain_text_is_returned_unchanged(self):
        """Not merely equal — the same object, so the common case costs nothing."""
        text = "E Concert am Festsall."
        assert importers._strip_markup(text) is text

    def test_a_less_than_sign_in_prose_survives(self):
        """"Kanner < 6 Joer" is a price band, not a tag."""
        text = "Gratis fir Kanner < 6 Joer"
        assert importers._strip_markup(text) == text

    def test_a_comparison_between_numbers_survives(self):
        assert importers._strip_markup("2 < 3 an 5 > 4") == "2 < 3 an 5 > 4"

    def test_an_empty_value_is_handled(self):
        assert importers._strip_markup("") == ""


class TestItRunsOnEveryImport:
    def test_the_shared_text_path_strips_it(self):
        """One call site, so every importer is covered rather than the two
        that happened to be noticed."""
        import inspect
        src = inspect.getsource(importers._build_event_doc)
        assert "_strip_markup(description)" in src

    def test_markup_comes_off_before_the_shortcodes(self):
        """A shortcode can sit inside a tag, and the builders that emit one
        usually emit the other."""
        import inspect
        src = inspect.getsource(importers._build_event_doc)
        assert "_strip_page_builder(_strip_markup(" in src

    def test_the_family_safety_filter_reads_the_cleaned_text(self):
        """It matches on words. Markup between them would hide a word from it,
        which is the one failure here that would matter."""
        import inspect
        src = inspect.getsource(importers._build_event_doc)
        assert src.index("_strip_markup") < src.index("content_filter.assess")
