// AUTO-GENERATED from /app/frontend/assets/leaflet_map.html
// If you edit leaflet_map.html, run: python3 -c "…" to regenerate.
export const LEAFLET_HTML = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <title>Wat Elo? Map</title>

  <!-- Leaflet + MarkerCluster (public CDN, no API key) -->
  <link
    rel="stylesheet"
    href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"
    integrity="sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY="
    crossorigin=""
  />
  <link
    rel="stylesheet"
    href="https://unpkg.com/leaflet.markercluster@1.5.3/dist/MarkerCluster.css"
  />
  <link
    rel="stylesheet"
    href="https://unpkg.com/leaflet.markercluster@1.5.3/dist/MarkerCluster.Default.css"
  />

  <style>
    html, body, #map {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      background: var(--wat-soft, #F0FDF4);
      font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", sans-serif;
    }
    /* Custom emerald pin */
    .wat-pin {
      width: 34px;
      height: 34px;
      border-radius: 50%;
      /* --pin is the colour of the activity, set on each pin by itself. */
      background: var(--pin, #475569);
      border: 3px solid #FFFFFF;
      box-shadow: 0 4px 10px rgba(15, 23, 42, 0.25);
      display: flex;
      align-items: center;
      justify-content: center;
      color: white;
      font-weight: 700;
      font-size: 16px;
    }
    /* An event we have only placed in a town, not at an address.
       Three quarters of the list is in this state, and until now every one of
       them was drawn as a solid pin on the town's centroid — in Esch that is
       a car park beside a retirement home, with 55 events apparently held in
       it. The dashed ring and the hollow middle say "somewhere around here".
       It keeps its colour: it is still an event, just not a located one, and
       dimming it would answer a different question. The middle is nearly
       white, or the sign would be lost among the names on the map. */
    .wat-pin.approx {
      background: rgba(255, 255, 255, 0.88);
      border: 2px dashed var(--pin, #475569);
      box-shadow: none;
      color: var(--pin, #475569);
    }
    /* The circle drawn under an opened pin: how far out we might be. Only one
       is ever on the map at a time, for the pin the reader actually asked
       about — 548 overlapping circles would be a fog, not an answer. */
    .popup-approx {
      margin-top: 2px;
      font-size: 11px;
      font-style: italic;
      opacity: 0.85;
    }
    /* Places are square and events are round. They share their colours — a
       playground and a football match are both "active" — so the shape is what
       tells them apart. */
    .wat-pin.place {
      box-sizing: border-box;
      width: 32px;
      height: 32px;
      border-radius: 9px;
      /* The colour is the frame. Many of these signs are blue or green
         themselves and vanished on a ground of the same colour. */
      background: #FFFFFF;
      border: 3px solid var(--pin, #475569);
      font-size: 16px;
    }

    /* Featured / sponsored variant */
    .wat-pin.featured {
      box-shadow: 0 0 0 3px #F59E0B;
    }
    /* Cluster styling */
    .marker-cluster-small,
    .marker-cluster-medium,
    .marker-cluster-large {
      background-color: transparent;
    }
    /* What is in a bubble, as a ring around its number: a third of it violet
       means a third of it is music. Seen from far away nearly every bubble is
       mixed, and without this the whole country would be grey. */
    .wat-ring {
      position: absolute;
      inset: 0;
      border-radius: 50%;
      /* The white edge keeps it apart from the map in both modes: on the dark
         tiles some of these colours are close to the ground by themselves. */
      box-shadow: 0 0 0 2px #FFFFFF, 0 2px 6px rgba(15, 23, 42, 0.35);
    }
    .marker-cluster div { position: relative; }
    .marker-cluster-small div,
    .marker-cluster-medium div,
    .marker-cluster-large div {
      background-color: var(--pin, #475569);
      color: #ffffff;
      font-weight: 700;
    }
    .marker-cluster.wat-square, .marker-cluster.wat-square div, .wat-square .wat-ring { border-radius: 9px; }
    /* A cluster whose events are *all* only placed in a town. At normal zoom
       this is what a reader actually sees — a solid bubble reading "55" over
       a car park in Esch-sur-Alzette, which is what started this. These never
       break apart on zoom either, because the 55 share one exact coordinate,
       so the bubble is the only thing there is to tell the truth with. */
    .marker-cluster.wat-approx {
      background-color: transparent;
    }
    .marker-cluster.wat-approx div {
      background-color: #FFFFFF;
      border: 2px dashed var(--pin, #475569);
      color: var(--pin, #475569);
      box-sizing: border-box;
      line-height: 26px;
    }
    .leaflet-popup-content-wrapper {
      border-radius: 14px;
      padding: 2px;
    }
    .leaflet-popup-content {
      margin: 12px 14px;
      font-size: 13px;
      line-height: 1.35;
    }
    .popup-title {
      font-weight: 700;
      color: #0F172A;
      font-size: 14px;
      margin-bottom: 4px;
    }
    .popup-meta {
      color: #64748B;
      font-size: 11px;
      margin-bottom: 8px;
    }
    .popup-btn {
      display: inline-block;
      padding: 6px 12px;
      background: var(--wat-accent, #10B981);
      color: white;
      border-radius: 8px;
      text-decoration: none;
      font-weight: 600;
      font-size: 12px;
      cursor: pointer;
    }
    /* Hide the default marker shadow that ghosts through our custom pin */
    .leaflet-marker-shadow { display: none; }

    /* Dark mode without a second tile provider. Only the tile pane is
       inverted: our pins, cluster bubbles and popups live in their own panes
       and keep the colours they were given. The hue rotation puts water back
       to blue after the inversion, which otherwise turns it orange.

       saturate() is the part that matters for how the map reads. OpenStreetMap
       colours its own content: nature reserves green, motorways orange, rail
       and borders in their own hues. Inverted and left saturated, every one of
       those became a bright band across the screen — and most of them lay in
       Belgium, Germany and France, where nothing in this app happens. The map
       was shouting about somewhere else.

       Pulled down to a quarter, the tiles keep their structure — roads,
       rivers, the shape of a town — and lose the colour coding we have no use
       for. What stays coloured is then only what we draw ourselves, in
       the colours of the activities. That is the whole point of the
       map, and before this it was competing with a nature reserve near Trier. */
    body.dark .leaflet-tile-pane {
      filter: invert(1) hue-rotate(180deg) saturate(0.25) brightness(0.86) contrast(0.85);
    }

    /* The same thought in light mode, more gently: the tiles are the backdrop,
       our markers are the content. Without this the accent pins compete with
       OSM's own green for forests. */
    body:not(.dark) .leaflet-tile-pane {
      filter: saturate(0.55);
    }
  </style>
</head>
<body>
  <div id="map"></div>

  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"
          integrity="sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo="
          crossorigin=""></script>
  <script src="https://unpkg.com/leaflet.markercluster@1.5.3/dist/leaflet.markercluster.js"></script>

  <script>
    // ------------------------------------------------------------------
    // Map init — Luxembourg-centred, sensible default zoom, respectful
    // OpenStreetMap tile usage (attribution + subdomains).
    // ------------------------------------------------------------------
    const map = L.map("map", {
      zoomControl: true,
      attributionControl: true,
      preferCanvas: true,
      // Lines are four pixels wide and a thumb is not: ten more on either side
      // still count as a hit.
      renderer: L.canvas({ tolerance: 10 }),
      // Whole zoom steps are twice the size of the one before, and Luxembourg
      // is a little too tall for step 9: at 8 it filled half the map, and the
      // rest was Belgium and Germany.
      zoomSnap: 0.25,
    });

    /** The country, edge to edge, whatever the shape of the screen. */
    const COUNTRY = [[49.447, 5.735], [50.183, 6.531]];
    const COUNTRY_FIT = { padding: [6, 6] };
    let onCountry = true;
    map.fitBounds(COUNTRY, COUNTRY_FIT);
    // The map can be created before it has its size, or be turned on its side.
    map.on("resize", () => {
      if (onCountry) map.fitBounds(COUNTRY, Object.assign({ animate: false }, COUNTRY_FIT));
    });

    // OpenStreetMap's own tiles, which need no key.
    //
    // This used to load CARTO's "Positron" and "dark_all" styles, and they read
    // better — but CARTO now requires an API key for them and serves an
    // unauthenticated request as a tile with "API KEY REQUIRED" printed across
    // it. The comment here promised a fallback to OSM if CARTO were
    // "unavailable"; it never fired, because a watermarked tile arrives as a
    // perfectly successful HTTP 200. Users saw the words stamped over
    // Luxembourg.
    //
    // No subdomains: OSM asks clients to use the single hostname.
    const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution:
        '&copy; <a href="https://openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
    });
    tiles.addTo(map);

    function setAccent(accent, soft) {
      const root = document.documentElement.style;
      if (accent) root.setProperty("--wat-accent", accent);
      if (soft)   root.setProperty("--wat-soft", soft);
    }

    function applyTheme(theme) {
      // Dark mode is a filter over the same tiles rather than a second
      // provider, so there is one source to keep working instead of two. Only
      // the tile pane is inverted — markers and labels we draw ourselves sit in
      // their own panes and must keep their colours.
      document.body.classList.toggle("dark", theme === "dark");
      // Match body colour so the initial white flash disappears.
      document.body.style.background = theme === "dark"
        ? "#0B1120"
        : getComputedStyle(document.documentElement).getPropertyValue("--wat-soft").trim() || "#F0FDF4";
    }

    // Spiderfying is off on purpose.
    //
    // 80.9 % of our events carry only a town name, so they are geocoded to the
    // centre of that town and hundreds of them sit on an identical coordinate
    // — 101 of them on one point in Esch-sur-Alzette. MarkerCluster's default
    // answer at maximum zoom is to fan them into a ring, which draws nine
    // distinct places where there is one. That is the same failure as an age
    // of "0" or a price of "0.00 €": a number the data never supplied, shown
    // as though it had been.
    //
    // A cluster that cannot be split by zooming now says how many it holds and
    // hands the list to the app instead.
    /** A bubble has the colour of what is in it, and none if that is mixed. */
    const MIXED = "#475569";
    function bubbleColour(markers) {
      const first = markers.length ? markers[0].options.colour : MIXED;
      return markers.every((m) => m.options.colour === first) ? first : MIXED;
    }

    /** The number, and around it a ring divided by what the bubble holds. */
    function bubbleHtml(markers) {
      const counts = new Map();
      markers.forEach((m) => counts.set(m.options.colour, (counts.get(m.options.colour) || 0) + 1));
      let from = 0;
      // Sorted, so the same colours sit in the same order on every bubble.
      const parts = Array.from(counts).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map((entry) => {
        const to = from + (entry[1] / markers.length) * 360;
        const part = entry[0] + " " + from.toFixed(1) + "deg " + to.toFixed(1) + "deg";
        from = to;
        return part;
      });
      const colour = bubbleColour(markers);
      return '<i class="wat-ring" style="background-color:' + colour +
             ";background-image:conic-gradient(" + parts.join(",") + ')"></i>' +
             '<div style="--pin:' + colour + '"><span>' + markers.length + "</span></div>";
    }

    const cluster = L.markerClusterGroup({
      showCoverageOnHover: false,
      maxClusterRadius: 45,
      spiderfyOnMaxZoom: false,
      // Marked approximate only when every event in it is. A bubble holding
      // one real venue plus four town-centroid guesses is not "approximate",
      // and saying so would throw away the one thing we do know.
      iconCreateFunction: (c) => {
        const markers = c.getAllChildMarkers();
        const allApprox = markers.length > 0 && markers.every(
          (m) => (m.options.icon.options.html || "").indexOf("approx") >= 0,
        );
        const n = c.getChildCount();
        const size = n < 10 ? "small" : n < 100 ? "medium" : "large";
        return L.divIcon({
          html: bubbleHtml(markers),
          className: "marker-cluster marker-cluster-" + size + (allApprox ? " wat-approx" : ""),
          iconSize: L.point(40, 40),
        });
      },
      zoomToBoundsOnClick: false,   // handled below, so one spot can be told
                                    // apart from several close-together ones
    });
    map.addLayer(cluster);

    /** True when every marker in the cluster is on the very same coordinate. */
    function isOneSpot(bounds) {
      const ne = bounds.getNorthEast(), sw = bounds.getSouthWest();
      // ~1e-5 degrees is about a metre — below any accuracy we hold.
      return Math.abs(ne.lat - sw.lat) < 1e-5 && Math.abs(ne.lng - sw.lng) < 1e-5;
    }

    /**
     * Are these all guesses that overlap one another?
     *
     * Two villages two kilometres apart, each known to within 1,200 metres:
     * zooming in separates the two centres and lands on the meadow between
     * them, as though something were happening there. The list is the honest
     * answer. One event with a real address in the bubble is enough to zoom.
     */
    function isOneArea(bounds, markers) {
      const spread = Math.min.apply(null, markers.map((m) => m.options.approx || 0));
      return spread > 0 && bounds.getNorthEast().distanceTo(bounds.getSouthWest()) <= 2 * spread;
    }

    // Places get their own layer.
    //
    // The map carried only events, and events are the half of our data with
    // the worse coordinates: 80.9 % of them know a town and nothing more. The
    // 7,856 places from OpenStreetMap — 1,383 playgrounds among them — each
    // have a real position, and none of them were drawn. Zooming to a street
    // showed an empty street.
    //
    // A separate group so the two never merge into one count: "3 events and a
    // playground" is not a number anybody wants.
    const placeCluster = L.markerClusterGroup({
      showCoverageOnHover: false,
      maxClusterRadius: 60,
      spiderfyOnMaxZoom: false,
      iconCreateFunction: (c) => L.divIcon({
        html: bubbleHtml(c.getAllChildMarkers()),
        className: "marker-cluster marker-cluster-small wat-square",
        iconSize: L.point(40, 40),
      }),
      zoomToBoundsOnClick: true,   // places have real coordinates, so zooming
                                   // genuinely separates them
    });
    map.addLayer(placeCluster);

    cluster.on("clusterclick", (e) => {
      const bounds = e.layer.getBounds();
      const markers = e.layer.getAllChildMarkers();
      if (!isOneSpot(bounds) && !isOneArea(bounds, markers)) {
        // Genuinely several places close together — zooming separates them,
        // which is what the default would have done.
        map.fitBounds(bounds, { padding: [40, 40] });
        return;
      }
      const centre = bounds.getCenter();
      postToHost({
        type: "clusterTap",
        ids: markers.map((m) => m.__watEventId).filter(Boolean),
        lat: centre.lat,
        lng: centre.lng,
      });
    });

    // ------------------------------------------------------------------
    // Bridge between React Native / iframe host and the map.
    // Host sends messages of the form:
    //   { type: "setEvents", events: [{id,lat,lng,title,category,featured,town}, ...] }
    //   { type: "focus", lat, lng, zoom }
    //   { type: "flyToCanton", canton }
    // We send back:
    //   { type: "markerTap", id }
    // ------------------------------------------------------------------
    function postToHost(msg) {
      const data = JSON.stringify(msg);
      // React Native WebView
      if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
        window.ReactNativeWebView.postMessage(data);
      }
      // iframe on web
      if (window.parent && window.parent !== window) {
        window.parent.postMessage(data, "*");
      }
    }

    let currentMarkers = [];

    function makeIcon(event) {
      // "approx" is the whole point of this round: an event we have only
      // placed in a town must not look like one we have placed at a door.
      // The dashed ring says "somewhere in here" where the solid pin says
      // "here". See src/utils/placePrecision.ts for which is which.
      const cls   = (event.featured ? "wat-pin featured" : "wat-pin") +
                    (event.approxMetres > 0 ? " approx" : "");
      return L.divIcon({
        html: '<div class="' + cls + '" style="--pin:' + event.colour + '">' + event.sign + "</div>",
        className: "",
        iconSize:    [34, 34],
        iconAnchor:  [17, 17],
        popupAnchor: [0, -18],
      });
    }

    function makePopup(event) {
      const town = event.town ? '<div class="popup-meta">' + escapeHtml(event.town) +
                                (event.canton ? " · " + escapeHtml(event.canton) : "") + "</div>"
                              : "";
      // Said in words as well as drawn, because the ring alone is a detail
      // somebody can miss, and "this pin is not the address" is the sort of
      // thing that has to be legible rather than inferred.
      const approx = event.approxMetres > 0 && event.approxLabel
        ? '<div class="popup-approx">' + escapeHtml(event.approxLabel) + "</div>"
        : "";
      const btnLabel = event.btnLabel || "Details";
      return (
        '<div class="popup-title">' + escapeHtml(event.title || "") + "</div>" +
        town + approx +
        '<span class="popup-btn" data-event-id="' + escapeHtml(event.id) + '">' +
          escapeHtml(btnLabel) +
        "</span>"
      );
    }

    function escapeHtml(str) {
      return String(str ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
    }

    // "fit" decides whether the map reframes itself around the new markers.
    //
    // It used to do that every single time, unconditionally, and that was
    // harmless for as long as the marker set only changed when the data or
    // the canton did. Once the event list started following the map, it
    // became a feedback loop: zoom in, the visible set changes, the markers
    // are sent again, fitBounds moves the map, moving fires the view change,
    // and round again — each turn pulling outward until the whole country was
    // back on screen. A zoom to Esch unwound itself to zoom 8 in four seconds.
    //
    // So framing is now something the host asks for, on the occasions where
    // the reader has not chosen the view themselves.
    // The one uncertainty circle on the map, if any. Drawn under the pin the
    // reader opened and removed when they close it: 548 overlapping circles
    // would be a fog rather than an answer, and the question "how well do we
    // know *this* one" is only ever asked about one pin at a time.
    let approxCircle = null;

    function clearApproxCircle() {
      if (approxCircle) {
        map.removeLayer(approxCircle);
        approxCircle = null;
      }
    }

    function showApproxCircle(event) {
      clearApproxCircle();
      if (!(event.approxMetres > 0)) return;
      approxCircle = L.circle([event.lat, event.lng], {
        radius: event.approxMetres,
        color: event.colour,
        weight: 1,
        dashArray: "4 4",
        fillColor: event.colour,
        fillOpacity: 0.08,
        interactive: false,
      }).addTo(map);
    }

    map.on("popupclose", clearApproxCircle);

    // Clear of the zoom buttons and of "near me", which lie over the top edge.
    const POPUP = { autoPan: true, autoPanPaddingTopLeft: [10, 80] };

    // The popup that is open, kept through a redraw.
    //
    // Opening one near the edge pans the map a little, a new view makes the
    // host send new markers, and redrawing threw away the marker together with
    // the popup it had just opened. To the reader the tap did nothing.
    let openKey = null, openAt = null;
    map.on("popupopen", (e) => { openKey = e.popup.watKey || null; openAt = e.popup.getLatLng(); });
    map.on("popupclose", () => { openKey = null; });

    // The marker whose popup is open stands by itself, outside the bubbles.
    // Which markers share one depends on the order they arrive in, and that
    // changes with every pan: inside a bubble a popup cannot stay open.
    const openEvent = L.layerGroup().addTo(map);
    const openPlace = L.layerGroup().addTo(map);

    /** Run a redraw, then open the same popup again if its layer is still there. */
    function keepingPopup(redraw) {
      const key = openKey, at = openAt;
      const drawn = redraw(key);
      const layer = key && drawn.get(key);
      if (!layer) return;                           // filtered out, or out of reach
      const popup = layer.getPopup();
      popup.options.autoPan = false;                // or it would start over
      layer.openPopup(at);
      popup.options.autoPan = true;
    }

    // Who chose the view: the app by framing its markers, or the reader?
    //
    // The list follows a view the reader zoomed to. It must not follow one the
    // app chose: "Sport" framed the one match in Esch, and "Musek" tapped next
    // was then cut down to Esch and never framed again. Any touch on the map
    // makes the view the reader's.
    let framed = false;
    for (const kind of ["pointerdown", "touchstart", "mousedown", "wheel", "keydown"]) {
      map.getContainer().addEventListener(kind, () => { framed = false; onCountry = false; }, { capture: true, passive: true });
    }

    function setEvents(events, fit) {
      keepingPopup((key) => drawEvents(events, fit, key));
    }

    function drawEvents(events, fit, key) {
      const drawn = new Map();
      cluster.clearLayers();
      openEvent.clearLayers();
      currentMarkers = [];
      clearApproxCircle();
      const valid = events.filter(
        (e) => typeof e.lat === "number" && typeof e.lng === "number" &&
               e.lat !== 0 && e.lng !== 0,
      );
      valid.forEach((event) => {
        const m = L.marker([event.lat, event.lng], {
          icon: makeIcon(event), colour: event.colour, approx: event.approxMetres,
        });
        m.on("popupopen", () => showApproxCircle(event));
        // The cluster handler reads this back to tell the app which events
        // share the spot it was asked about.
        m.__watEventId = event.id;
        m.bindPopup(makePopup(event), POPUP);
        m.getPopup().watKey = "event:" + event.id;
        drawn.set("event:" + event.id, m);
        m.on("popupopen", (e) => {
          const btn = e.popup._contentNode.querySelector(".popup-btn");
          if (btn) {
            btn.addEventListener("click", () => {
              postToHost({ type: "markerTap", id: event.id });
            });
          }
        });
        (key === "event:" + event.id ? openEvent : cluster).addLayer(m);
        currentMarkers.push({ m, event });
      });
      if (fit && valid.length > 0) {
        const bounds = L.latLngBounds(valid.map((e) => [e.lat, e.lng]));
        framed = true;
        onCountry = false;
        map.fitBounds(bounds, { padding: [40, 40], maxZoom: 12 });
      }
      return drawn;
    }

    function placeIcon(place) {
      return L.divIcon({
        html: '<div class="wat-pin place" style="--pin:' + place.colour + '">' + place.sign + "</div>",
        className: "",
        iconSize:    [32, 32],
        iconAnchor:  [16, 16],
        popupAnchor: [0, -16],
      });
    }

    function placePopup(place) {
      const sub = place.kindLabel ? '<div class="popup-meta">' + escapeHtml(place.kindLabel) + "</div>" : "";
      return (
        '<div class="popup-title">' + escapeHtml(place.name || "") + "</div>" + sub +
        '<span class="popup-btn" data-place-id="' + escapeHtml(place.id) + '">' +
          escapeHtml(place.btnLabel || "Open") +
        "</span>"
      );
    }

    // Routes are drawn, not pinned.
    //
    // 865 of our places are hiking and cycle trails. A pin in the middle of one
    // says "this is here", and a route is not anywhere in particular — the
    // Sauer-Radweg runs through Echternach and 40 km from Esch at the same
    // time. Drawing the line says what the data actually holds, and it is the
    // same reason the ring of pins had to go.
    const routeLayer = L.layerGroup();
    map.addLayer(routeLayer);

    let lastPlaces = [];
    let drawnPlaces = new Map();

    /**
     * The point of a trail nearest to where the reader tapped it.
     *
     * A route has no position of its own, and the button used to send 0,0 for
     * all 865 of them: directions to the Atlantic. This one is really on the
     * trail, and it is the part they were looking at.
     *
     * Measured against the line, not against its stored corners: the shapes are
     * simplified, and on a straight stretch the next corner can be kilometres off.
     */
    function nearestOnRoute(lines, at) {
      // A degree of longitude is shorter than one of latitude up here.
      const k = Math.cos(at.lat * Math.PI / 180);
      let best = null, bestDistance = Infinity;
      lines.forEach((line) => {
        for (let i = 1; i < line.length; i++) {
          const a = line[i - 1], b = line[i];
          const dy = b[0] - a[0], dx = (b[1] - a[1]) * k;
          const length2 = dx * dx + dy * dy;
          const along = length2 === 0 ? 0
            : ((at.lat - a[0]) * dy + (at.lng - a[1]) * k * dx) / length2;
          const s = Math.max(0, Math.min(1, along));
          const point = [a[0] + s * (b[0] - a[0]), a[1] + s * (b[1] - a[1])];
          const d = Math.hypot(at.lat - point[0], (at.lng - point[1]) * k);
          if (d < bestDistance) { best = point; bestDistance = d; }
        }
      });
      return best;
    }

    function setRoutes(places, drawn) {
      routeLayer.clearLayers();
      (places || []).forEach((place) => {
        const parts = place.pathParts;
        if (!Array.isArray(parts) || parts.length === 0) return;
        const lines = parts.filter((p) => Array.isArray(p) && p.length >= 2);
        if (!lines.length) return;
        // A white bed under the line, for the same reason as around the pins.
        routeLayer.addLayer(L.polyline(lines, {
          color: "#FFFFFF", weight: 7, opacity: 0.75, interactive: false,
        }));
        const line = L.polyline(lines, {
          color: place.colour,
          dashArray: place.dash || null,
          // The one that was tapped in the list: among forty it was not to be found.
          weight: openKey === "place:" + place.id ? 8 : 4,
          opacity: 1,
          // A trail is wider than four pixels to tap, and a line is hard to hit.
          bubblingMouseEvents: false,
        });
        line.bindPopup(placePopup(place), POPUP);
        line.getPopup().watKey = "place:" + place.id;
        drawn.set("place:" + place.id, line);
        line.on("popupopen", (e) => {
          const btn = e.popup._contentNode.querySelector(".popup-btn");
          const start = nearestOnRoute(lines, e.popup.getLatLng());
          if (btn && start) {
            btn.addEventListener("click", () => {
              postToHost({ type: "placeTap", id: place.id, lat: start[0], lng: start[1] });
            });
          }
        });
        routeLayer.addLayer(line);
      });
    }

    function setPlaces(places) {
      keepingPopup((key) => drawPlaces(places, key));
    }

    function drawPlaces(places, key) {
      const drawn = new Map();
      lastPlaces = places;
      placeCluster.clearLayers();
      openPlace.clearLayers();
      setRoutes((places || []).filter((p) => Array.isArray(p.pathParts) && p.pathParts.length), drawn);
      (places || []).forEach((place) => {
        // A route is a line and was drawn above; a pin for it would be the
        // invented point this whole change exists to avoid.
        if (Array.isArray(place.pathParts) && place.pathParts.length) return;
        if (typeof place.lat !== "number" || typeof place.lng !== "number") return;
        if (place.lat === 0 && place.lng === 0) return;
        const m = L.marker([place.lat, place.lng], { icon: placeIcon(place), colour: place.colour });
        m.bindPopup(placePopup(place), POPUP);
        m.getPopup().watKey = "place:" + place.id;
        drawn.set("place:" + place.id, m);
        m.on("popupopen", (e) => {
          const btn = e.popup._contentNode.querySelector(".popup-btn");
          if (btn) {
            btn.addEventListener("click", () => {
              postToHost({ type: "placeTap", id: place.id, lat: place.lat, lng: place.lng });
            });
          }
        });
        (key === "place:" + place.id ? openPlace : placeCluster).addLayer(m);
      });
      drawnPlaces = drawn;
      return drawn;
    }

    // A row in the list under the map was tapped.
    //
    // It goes through the redraw rather than opening the marker directly: the
    // marker may sit inside a bubble, and the move that follows redraws it.
    function showPlace(id) {
      const layer = drawnPlaces.get("place:" + id);
      if (!layer) return;
      const at = layer.getLatLng ? layer.getLatLng()
        : L.latLng(nearestOnRoute(layer.getLatLngs().map((line) => line.map((p) => [p.lat, p.lng])), map.getCenter()));
      map.closePopup();
      framed = false;
      onCountry = false;
      openKey = "place:" + id;
      openAt = at;
      setPlaces(lastPlaces);
      // A trail keeps the zoom it is seen at; a place is looked at up close.
      map.setView(at, layer.getLatLng ? Math.max(map.getZoom(), 15) : map.getZoom());
    }

    // The host decides which places to ask for, so it needs to know what is on
    // screen. Sent on settle rather than on every pixel of a drag.
    let viewTimer = null;
    function reportView() {
      clearTimeout(viewTimer);
      viewTimer = setTimeout(() => {
        // Not laid out yet: whatever we said now would be nonsense, and the
        // resize that follows reports again.
        if (!map.getSize().x || !map.getSize().y) return;
        const c = map.getCenter();
        const b = map.getBounds();
        postToHost({
          type: "viewChanged",
          lat: c.lat,
          lng: c.lng,
          zoom: map.getZoom(),
          framed: framed,
          // Half the diagonal, in kilometres — the radius that covers the view.
          radiusKm: b.getNorthWest().distanceTo(b.getSouthEast()) / 2000,
          // And from the middle to the nearest edge.
          reachKm: Math.min(
            b.getNorthWest().distanceTo(b.getNorthEast()),
            b.getNorthWest().distanceTo(b.getSouthWest()),
          ) / 2000,
        });
      }, 350);
    }
    map.on("moveend zoomend", reportView);

    // ------------------------------------------------------------------
    // Canton centroids for the "flyToCanton" command.
    // ------------------------------------------------------------------
    const CANTON_COORDS = {
      Luxembourg:         [49.6117, 6.1319],
      "Esch-sur-Alzette": [49.4959, 5.9807],
      Diekirch:           [49.8683, 6.1560],
      Clervaux:           [50.0546, 6.0289],
      Wiltz:              [49.9663, 5.9333],
      Vianden:            [49.9333, 6.2036],
      Echternach:         [49.7217, 6.4225],
      Grevenmacher:       [49.6800, 6.4400],
      Remich:             [49.5453, 6.3667],
      Mersch:             [49.7500, 6.1067],
      Capellen:           [49.6461, 5.9906],
      Redange:            [49.7639, 5.8850],
    };

    function handleMessage(msg) {
      try {
        const data = typeof msg === "string" ? JSON.parse(msg) : msg;
        if (data.type === "setEvents") {
          // Default false: an older host that does not send the flag must not
          // reintroduce the loop.
          setEvents(data.events || [], data.fit === true);
        } else if (data.type === "setPlaces") {
          setPlaces(data.places || []);
        } else if (data.type === "setStill") {
          // To look at only: buttons that do nothing are worse than none.
          map.zoomControl?.remove();
        } else if (data.type === "showPlace") {
          showPlace(data.id);
        } else if (data.type === "focus") {
          framed = false;   // the reader's own town: the list follows it
          onCountry = false;
          map.flyTo([data.lat, data.lng], data.zoom ?? 15, { duration: 0.8 });
        } else if (data.type === "flyToCanton") {
          const c = CANTON_COORDS[data.canton];
          framed = true;
          onCountry = false;
          if (c) map.flyTo(c, 12, { duration: 0.8 });
        } else if (data.type === "flyToCountry") {
          framed = true;
          onCountry = true;
          if (map.getSize().x && map.getSize().y) map.flyToBounds(COUNTRY, Object.assign({ duration: 0.6 }, COUNTRY_FIT));
        } else if (data.type === "setAccent") {
          // The map is its own document with its own stylesheet, so it cannot
          // read the app's palette. It is told, the same way it is told about
          // light and dark — and its buttons follow the reader's colour
          // instead of staying emerald on a blue app.
          setAccent(data.accent, data.soft);
        } else if (data.type === "setTheme") {
          applyTheme(data.theme);
        }
      } catch (e) {
        // ignore malformed
      }
    }

    // React Native WebView delivers via document/window 'message' events.
    document.addEventListener("message", (ev) => handleMessage(ev.data));
    window.addEventListener("message", (ev) => handleMessage(ev.data));

    // Tell the host we're ready.
    postToHost({ type: "ready" });
    // And where we are looking. It was only ever sent when the map moved, and
    // opened on places nothing moves it: the screen waited for a view that
    // never came, and said "loading" for good.
    reportView();
  </script>
</body>
</html>
`;
