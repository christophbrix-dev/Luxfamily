#!/usr/bin/env python3
"""Do the event images we store actually load?

A card showed a red "no entry" sign where the photograph should be. We store a
perfectly ordinary image URL; the site at the other end answers a request that
did not come from its own pages with a placeholder instead of the picture.
That cannot be seen in our data — the URL looks fine, and the reply is a
cheerful HTTP 200 with an image in it. Only the pixels are wrong.

    python3 probe_images.py              # one image per host
    python3 probe_images.py --per-host 3 # three, to tell a host from a page

Read-only, and deliberately small: one request per distinct image host, 40 of
them. It goes through polite_get, so robots.txt is honoured and each host's
crawl delay is waited out — the same manners the crawler uses. Nothing is
written anywhere.

Three things are asked of each reply, because the interesting failure answers
200:

  - the status. 403 and 401 are a host saying no to a stranger outright.
  - the content type. text/html where an image was asked for is an error page.
  - the size. A hotlink placeholder is one small file served for every URL, so
    several different images coming back at the identical byte count is the
    signature — and it is the only way to catch the case that started this.
"""
from __future__ import annotations

import argparse
import asyncio
import hashlib
import logging
from collections import defaultdict
from urllib.parse import urlparse

from motor.motor_asyncio import AsyncIOMotorClient

import server
import httpx

from crawler_utils import RobotsBlocked, polite_get
from db_config import mongo_settings

logging.basicConfig(level=logging.INFO, format="%(message)s")
log = logging.getLogger("probe_images")
logging.getLogger("httpx").setLevel(logging.WARNING)
logging.getLogger("lux-backend.crawler").setLevel(logging.WARNING)

# Below this, nothing anybody would call a photograph.
TOO_SMALL_BYTES = 2_000


async def collect(db, per_host: int) -> dict[str, list[str]]:
    """A few *distinct* image URLs per host, from the events the app lists.

    Distinct is the word that matters, and leaving it out gave a wrong answer
    the first time this ran. Two events of the same concert carry the same
    image URL; collecting them both and then noticing that the two replies are
    byte-identical "proves" that the host serves one file for everything. Six
    hosts were reported that way, and four samples of genuinely different URLs
    showed four genuinely different photographs.
    """
    q = {"published": True, **server._still_current(server.today_here())}
    by_host: dict[str, list[str]] = defaultdict(list)
    async for ev in db.events.find(q, {"image": 1}):
        url = str(ev.get("image") or "").strip()
        host = urlparse(url).netloc if url else ""
        if host and len(by_host[host]) < per_host and url not in by_host[host]:
            by_host[host].append(url)
    return dict(by_host)


# What a browser showing our app sends along. The point of asking twice.
APP_REFERER = "http://localhost:8081/"


async def probe(url: str, referer: str | None = None) -> dict:
    try:
        extra = {"Referer": referer} if referer else None
        res = await polite_get(url, timeout=20.0, extra_headers=extra)
    except RobotsBlocked as rb:
        return {"verdict": "robots", "detail": str(rb)[:80]}
    except httpx.HTTPStatusError as exc:
        # A 404 is not an unreachable host; it is one picture the site has
        # deleted. Saying "unreachable" about it condemns the whole source —
        # which is what the first version of this did to neimenster.lu, where
        # six of eight images load perfectly well.
        code = exc.response.status_code
        return {"verdict": "gone" if code == 404 else f"http-{code}",
                "detail": f"HTTP {code}"}
    except Exception as exc:  # noqa: BLE001 — every failure is a finding here
        return {"verdict": "unreachable", "detail": f"{type(exc).__name__}"}

    ctype = res.headers.get("content-type", "").split(";")[0].strip()
    size = len(res.content)
    if res.status_code in (401, 403):
        return {"verdict": "refused", "detail": f"HTTP {res.status_code}", "size": size}
    if res.status_code >= 400:
        return {"verdict": "error", "detail": f"HTTP {res.status_code}", "size": size}
    if not ctype.startswith("image/"):
        return {"verdict": "not-an-image", "detail": ctype or "no content-type", "size": size}
    if size < TOO_SMALL_BYTES:
        return {"verdict": "suspiciously-small", "detail": f"{size} B", "size": size,
                "sha": hashlib.sha256(res.content).hexdigest()}
    return {"verdict": "ok", "detail": f"{ctype}, {size // 1024} KB", "size": size,
            "sha": hashlib.sha256(res.content).hexdigest()}


async def main_async(per_host: int) -> int:
    url, name = mongo_settings()
    db = AsyncIOMotorClient(url)[name]
    by_host = await collect(db, per_host)
    log.info("%d Hosts, %d Anfragen insgesamt.\n",
             len(by_host), sum(len(v) for v in by_host.values()))

    tally: dict[str, int] = defaultdict(int)
    for host, urls in sorted(by_host.items()):
        results = [await probe(u) for u in urls]
        shas = {r.get("sha") for r in results if r.get("sha")}
        # The same bytes for several different URLs: one file for all of them.
        # Compared by hash rather than by length — two photographs can share a
        # byte count by chance, and a verdict that says "placeholder" about a
        # coincidence is worse than no verdict.
        # Three distinct URLs, not two: with two, one coincidence is enough.
        same_file = len(urls) >= 3 and len(shas) == 1 and all(
            r["verdict"] == "ok" for r in results)
        verdict = "same-file-for-all" if same_file else results[0]["verdict"]

        # And the question this probe exists for: does the host answer
        # differently when the request comes from our app? A site with hotlink
        # protection serves the photograph to a crawler and a "do not
        # hotlink" placard to a page that embeds it. Only asking twice shows
        # it; the status is 200 both times.
        if results[0].get("sha"):
            from_app = await probe(urls[0], referer=APP_REFERER)
            if from_app.get("sha") and from_app["sha"] != results[0]["sha"]:
                verdict = "blocks-our-app"
                results[0]["detail"] = (
                    f"{results[0]['size'] // 1024} KB für uns, "
                    f"{from_app['size'] // 1024} KB für die App")

        tally[verdict] += 1
        mark = {"ok": "  "}.get(verdict, "!!")
        log.info("%s %-34s %-18s %s", mark, host[:34], verdict, results[0]["detail"])

    log.info("\nZusammenfassung:")
    for verdict, n in sorted(tally.items(), key=lambda kv: -kv[1]):
        log.info("   %-20s %d Host(s)", verdict, n)
    if per_host < 3:
        log.info("\nHinweis: 'same-file-for-all' wird erst ab --per-host 3 geprüft. "
                 "Mit zwei Stichproben genügt ein Zufall, und genau das ist beim "
                 "ersten Lauf passiert.")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--per-host", type=int, default=3,
                        help="wie viele verschiedene Bilder je Host (Vorgabe 3)")
    args = parser.parse_args()
    return asyncio.run(main_async(max(1, args.per_host)))


if __name__ == "__main__":
    raise SystemExit(main())
