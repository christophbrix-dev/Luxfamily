"""The picture on the card was a red "no entry" sign.

We store an ordinary image URL. Some sites answer a request that did not come
from their own pages with a placeholder instead of the photograph — and they
answer it with HTTP 200 and a real image. Nothing in our data can show that:
the URL is fine, the status is fine, only the pixels are wrong.

So the probe asks three things rather than one, and the third is the only one
that catches the case that started this: several different image URLs from one
host coming back at the identical byte count means one file is being served
for all of them.

What is tested here is the judgement, not the fetching. The requests go
through polite_get, which already has its own tests for robots.txt and crawl
delay — and this script must not acquire a second opinion about either.
"""
import inspect

import probe_images


class TestItIsPoliteByConstruction:
    def test_it_fetches_through_the_shared_helper(self):
        """So robots.txt and the per-host delay apply, as for any crawl."""
        src = inspect.getsource(probe_images.probe)
        assert "polite_get(" in src
        assert "httpx.get" not in src and "requests." not in src

    def test_a_refusal_by_robots_is_a_result_not_a_crash(self):
        """A host that says no is an answer to the question being asked."""
        src = inspect.getsource(probe_images.probe)
        assert "RobotsBlocked" in src
        assert '"robots"' in src

    def test_it_writes_nothing(self):
        src = inspect.getsource(probe_images)
        for forbidden in ("update_one", "insert_one", "delete_one", "update_many"):
            assert forbidden not in src

    def test_it_asks_for_a_few_images_per_host_not_all_of_them(self):
        src = inspect.getsource(probe_images.collect)
        assert "len(by_host[host]) < per_host" in src


class TestWhatCountsAsABrokenPicture:
    def test_a_refusal_is_named_as_one(self):
        src = inspect.getsource(probe_images.probe)
        assert "res.status_code in (401, 403)" in src

    def test_html_where_an_image_was_asked_for_is_not_an_image(self):
        src = inspect.getsource(probe_images.probe)
        assert 'ctype.startswith("image/")' in src

    def test_a_tiny_file_is_not_a_photograph(self):
        assert probe_images.TOO_SMALL_BYTES == 2_000

    def test_the_samples_are_distinct_urls(self):
        """The bug that produced a wrong answer on the first run.

        Two events of the same concert carry the same image URL. Fetching it
        twice and noticing the replies are byte-identical "proves" the host
        serves one file for everything. Six hosts were reported that way, and
        four genuinely different URLs showed four different photographs.
        """
        src = inspect.getsource(probe_images.collect)
        assert "url not in by_host[host]" in src

    def test_the_same_file_verdict_needs_three_samples(self):
        """With two, one coincidence is enough — and one was."""
        src = inspect.getsource(probe_images.main_async)
        assert "len(urls) >= 3" in src

    def test_it_compares_hashes_not_lengths(self):
        """Two photographs can share a byte count by chance; a verdict that
        says "placeholder" about a coincidence is worse than no verdict."""
        src = inspect.getsource(probe_images.main_async)
        assert "len(shas) == 1" in src

    def test_it_says_so_when_it_has_too_few_samples_to_judge(self):
        src = inspect.getsource(probe_images.main_async)
        assert "per_host < 3" in src


class TestTheQuestionItExistsFor:
    """A site with hotlink protection serves the photograph to a crawler and a
    placard to a page that embeds it. Both replies are HTTP 200 with a real
    image in them; only asking twice shows the difference.

    Proven on castle-vianden.lu: 7,140,361 bytes without a Referer and 12,890
    with the app's. Same URL, same status, different picture.
    """

    def test_it_asks_a_second_time_as_the_app_would(self):
        src = inspect.getsource(probe_images.main_async)
        assert "referer=APP_REFERER" in src

    def test_the_referer_is_the_app_s_own_address(self):
        assert probe_images.APP_REFERER.startswith("http://localhost:8081")

    def test_a_different_reply_is_the_verdict(self):
        src = inspect.getsource(probe_images.main_async)
        assert "blocks-our-app" in src
        assert 'from_app["sha"] != results[0]["sha"]' in src
