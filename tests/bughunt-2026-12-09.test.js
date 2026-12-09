"use strict";

// Guards for the fixes from the 9 Dec 2026 bug hunt (BUG-NathanIjunShin-01 to -11 and
// the items still open from 26 Nov). Each test names the finding it pins. Server checks
// use the test harness (mail is a stub, data lives in a temporary folder); page checks
// read the files. The measured, in-browser proof is in the QA evidence folder.

var test = require("node:test");
var assert = require("node:assert/strict");
var fs = require("node:fs");
var path = require("node:path");
var vm = require("node:vm");
var backend = require("../server");
var support = require("./support");

var ROOT = path.join(__dirname, "..");
var PAGES = ["index.html", "parks.html", "search.html", "application.html", "404.html", "privacy.html"];

function read(name) {
  return fs.readFileSync(path.join(ROOT, name), "utf8").replace(/^\uFEFF/, "");
}

async function harness(t, options) {
  var h = await support.createHarness(options);
  t.after(h.close);
  return h;
}

var MAP_JS = read("park-map.js");
var APP_JS = read("application.js");
var MAP_CSS = read("park-map.css");
var APP_CSS = read("application.css");

// The park data and the label clean-up, run the way the page runs them.
function parkData() {
  var data = /const realParks = (\[[\s\S]*?\n\]);/.exec(MAP_JS);
  var labels = /(function normalizeAmenityLabel\(value\) \{[\s\S]*?\n    \})/.exec(MAP_JS);
  assert.ok(data && labels, "park data and normalizeAmenityLabel found");
  var context = {};
  vm.runInNewContext("var parks = " + data[1] + "; " + labels[1] + "; this.parks = parks; this.label = normalizeAmenityLabel;", context);
  return context;
}

// ---------------------------------------------------------------- BUG-01

test("BUG-01: the static copy of the site says the form is closed; server.js says it is open", async function (t) {
  assert.match(read("site-status.js"), /^document\.documentElement\.dataset\.applications = "closed";$/m);
  var h = await harness(t);
  var status = await h.request("GET", "/site-status.js");
  assert.equal(status.status, 200);
  assert.match(status.headers["content-type"], /^text\/javascript/);
  assert.match(status.body, /dataset\.applications = "open"/);
});

test("BUG-01: without an open form the Suggest link hides and the form page shows a note instead", function () {
  [MAP_CSS, APP_CSS].forEach(function (css) {
    assert.match(css, /html:not\(\[data-applications="open"\]\) \.needs-applications \{ display: none; \}/);
    assert.match(css, /html\[data-applications="open"\] \.applications-closed \{ display: none; \}/);
  });
  PAGES.forEach(function (page) {
    var html = read(page);
    // loaded in the head, before the page is drawn: no flash of a form that cannot be sent
    assert.match(html, /<script src="\/?site-status\.js"><\/script>\s*<\/head>/, page);
    var links = html.match(/<a class="nav-link[^"]*" href="\/?application\.html">/g) || [];
    links.forEach(function (link) {
      if (page === "application.html") return; // the current page's own, active link stays
      assert.match(link, /needs-applications/, page);
    });
  });
  var form = read("application.html");
  assert.match(form, /<form id="application-form" class="needs-applications">/);
  assert.match(form, /<div class="coming-soon applications-closed">[\s\S]*?<\/div>/);
});

// ---------------------------------------------------------------- BUG-02

test("BUG-02: in a scrolling page the wheel and one-finger swipes scroll the page, not the map", function () {
  assert.match(MAP_JS, /const mapScrollsWithPage = \(\) => document\.body\.dataset\.page === "search"\s*\|\| window\.matchMedia\("\(max-width: 1024px\)"\)\.matches;/);
  assert.match(MAP_JS, /L\.map\("park-map", \{ maxZoom: 19, minZoom: 8, scrollWheelZoom: !mapScrollsWithPage\(\), dragging: !\(mapScrollsWithPage\(\) && touchFirst\(\)\) \}\)/);
  // a click hands the wheel to the map; leaving the map takes it back
  assert.match(MAP_JS, /mapContainer\.addEventListener\("click", \(\) => \{[\s\S]*?parkMap\.scrollWheelZoom\.enable\(\);/);
  assert.match(MAP_JS, /mapContainer\.addEventListener\("mouseleave", \(\) => \{[\s\S]*?parkMap\.scrollWheelZoom\.disable\(\);/);
});

// ---------------------------------------------------------------- BUG-03

test("BUG-03: the details panel follows the popup, so Enter on a pin opens it too", function () {
  assert.doesNotMatch(MAP_JS, /marker\.on\("click", \(\) => showParkDetails/);
  assert.match(MAP_JS, /marker\.on\("popupopen", \(\) => \{[\s\S]*?showParkDetails\(card, marker\.getElement\(\)\);/);
});

// ---------------------------------------------------------------- BUG-04

test("BUG-04: a map-page card is read as its own text, not replaced by an aria-label", function () {
  assert.doesNotMatch(MAP_JS, /card\.setAttribute\("aria-label"/);
  assert.match(MAP_JS, /action\.className = "sr-only";\s*action\.textContent = "Show on the map";/);
});

// ---------------------------------------------------------------- BUG-05 / NATH-031

test("BUG-05 and NATH-031: a location near the parks shows the visitor and the three nearest parks, apart", function () {
  assert.doesNotMatch(MAP_JS, /flyTo\(\[coords\.latitude, coords\.longitude\], 9/);
  assert.match(MAP_JS, /L\.latLngBounds\(\[position\]\.concat\(recommendedParks\.map/);
  assert.match(MAP_JS, /parkMap\.flyToBounds\(nearby, \{ maxZoom: 15, duration: 0\.8 \}\)/);
});

// ---------------------------------------------------------------- BUG-06

test("BUG-06: cards open the details panel even when the map library did not load", function () {
  var cardHandler = MAP_JS.indexOf("showParkDetails(card, card);");
  var leafletBranch = MAP_JS.indexOf("} else if (mapContainer) {");
  assert.ok(cardHandler > 0 && leafletBranch > 0 && cardHandler < leafletBranch, "the card handler is set up before, and outside, the map branch");
  assert.equal(MAP_JS.split("showParkDetails(card, card);").length - 1, 1, "and only there");
  assert.match(read("index.html"), /<div id="park-map" role="group" aria-label="Interactive map showing park locations"><\/div>/);
});

// ---------------------------------------------------------------- BUG-07

test("BUG-07: the static host has a robots.txt and a sitemap of its own", function () {
  var robots = read("robots.txt");
  assert.match(robots, /^User-agent: \*$/m);
  assert.match(robots, /^Disallow: \/admin$/m);
  assert.match(robots, /^Disallow: \/api\/$/m);
  var sitemapLine = /^Sitemap: (https:\/\/[^/\s]+)\/sitemap\.xml$/m.exec(robots);
  assert.ok(sitemapLine, "robots.txt names the sitemap on an https address");
  var sitemap = read("sitemap.xml");
  ["/", "/parks.html", "/search.html", "/application.html", "/privacy.html"].forEach(function (page) {
    assert.ok(sitemap.includes("<loc>" + sitemapLine[1] + page + "</loc>"), page);
  });
  assert.ok(!sitemap.includes("/admin"));
});

// ---------------------------------------------------------------- BUG-08

test("BUG-08: vercel.json sends the server's security headers from the static host", function () {
  var rules = JSON.parse(read("vercel.json")).headers;
  function headersFor(pathname) {
    var found = {};
    rules.forEach(function (rule) {
      if (new RegExp("^" + rule.source + "$").test(pathname)) {
        rule.headers.forEach(function (header) { found[header.key] = (found[header.key] || []).concat(header.value); });
      }
    });
    return found;
  }
  ["/", "/index.html", "/parks.html", "/search.html", "/privacy.html", "/park-map.js", "/application.html"].forEach(function (pathname) {
    var headers = headersFor(pathname);
    assert.deepEqual(headers["X-Content-Type-Options"], ["nosniff"], pathname);
    assert.deepEqual(headers["X-Frame-Options"], ["DENY"], pathname);
    assert.deepEqual(headers["Referrer-Policy"], [pathname === "/application.html" ? "no-referrer" : "strict-origin-when-cross-origin"], pathname);
  });
});

// ---------------------------------------------------------------- BUG-09

test("BUG-09: line breaks in one-line fields never reach the email subject or /admin", async function (t) {
  var h = await harness(t);
  var lineSeparator = String.fromCharCode(0x2028);
  var response = await h.submit({
    parkName: "QA Park\r\nBcc: other@example.org\r\nX-Injected: yes",
    address: "Line one\r\nLine two" + lineSeparator + "Line three",
    amenities: ["Picnic\narea"],
    otherAmenity: "Bench\ttable",
    otherAmenitySelected: true
  });
  assert.equal(response.status, 201, response.body);
  var record = h.records()[0];
  assert.equal(record.parkName, "QA Park Bcc: other@example.org X-Injected: yes");
  assert.equal(record.address, "Line one Line two Line three");
  assert.deepEqual(record.amenities, ["Picnic area"]);
  assert.equal(record.otherAmenity, "Bench table");
  var email = h.mail.calls[0].message;
  assert.equal(email.subject, "Park application: QA Park Bcc: other@example.org X-Injected: yes");
  assert.doesNotMatch(email.subject, /[\r\n]/);
});

// ---------------------------------------------------------------- BUG-10

test("BUG-10: coordinates are plain decimals, saved as numbers", function () {
  var base = { email: "neighbor@example.test", parkName: "Coordinate Park" };
  ["0x25", "3.73e1", "Infinity", "1_000", "+37", ".5", "37.", "1e1"].forEach(function (value) {
    assert.throws(function () {
      backend.validateApplication(Object.assign({ latitude: value, longitude: "-121.9" }, base));
    }, /valid latitude/, value);
    assert.throws(function () {
      backend.validateApplication(Object.assign({ latitude: "37.3", longitude: value }, base));
    }, /valid longitude/, value);
  });
  var saved = backend.validateApplication(Object.assign({ latitude: "037.50", longitude: "-121.8863" }, base));
  assert.equal(saved.latitude, "37.5");
  assert.equal(saved.longitude, "-121.8863");
  // the form sends what the field holds, written out plainly
  assert.match(APP_JS, /latitude: coordinateValue\(latitudeInput\),\s*longitude: coordinateValue\(longitudeInput\),/);
  var coordinateValue = new Function("return " + /(function coordinateValue\(input\) \{[\s\S]*?\n    \})/.exec(APP_JS)[1])();
  assert.equal(coordinateValue({ valueAsNumber: 37.3, value: "3.73e1" }), "37.3");
  assert.equal(coordinateValue({ valueAsNumber: -121.9, value: "-1.219e2" }), "-121.9");
  assert.equal(coordinateValue({ valueAsNumber: 120, value: "120" }), "120");
  assert.equal(coordinateValue({ valueAsNumber: 0.0000001, value: "1e-7" }), "0.0000001");
});

// ---------------------------------------------------------------- BUG-11

test("BUG-11: the reviewer sees the photo's own name; only the file on disk is ASCII", async function (t) {
  var h = await harness(t);
  var png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.alloc(64)]).toString("base64");
  var rightToLeftOverride = String.fromCharCode(0x202e);
  var response = await h.submit({ images: [
    { name: "foto-Peña-公园.png", type: "image/png", data: png },
    { name: "ภาพ <สวน>.png", type: "image/png", data: png },
    { name: "photo" + rightToLeftOverride + "gnp.png", type: "image/png", data: png },
    { name: "C:" + String.fromCharCode(92) + "Users" + String.fromCharCode(92) + "me" + String.fromCharCode(92) + "park.png", type: "image/png", data: png }
  ] });
  assert.equal(response.status, 201, response.body);
  var images = h.records()[0].images;
  assert.deepEqual(images.map(function (image) { return image.name; }),
    ["foto-Peña-公园.png", "ภาพ _สวน_.png", "photognp.png", "park.png"]);
  images.forEach(function (image, index) {
    assert.match(image.file, /^[0-9]+-[A-Za-z0-9._-]+$/, "file on disk: " + image.file);
    assert.ok(fs.existsSync(path.join(h.directory, "photos", h.records()[0].id, image.file)), "saved " + index);
  });
  assert.deepEqual(h.mail.calls[0].message.attachments.map(function (attachment) { return attachment.filename; }),
    images.map(function (image) { return image.name; }));
  var page = await h.adminGet("/admin");
  assert.ok(page.body.includes('alt="foto-Peña-公园.png"'));
  assert.doesNotMatch(page.body, /<สวน/);
});

// ---------------------------------------------------------------- REVIEW_EMAIL (26 Nov)

test("26 Nov REVIEW_EMAIL: the review inbox is a setting; no personal address is written in the repo", function () {
  var files = ["server.js", "README.md", "server.test.js"].concat(
    fs.readdirSync(path.join(ROOT, "tests")).map(function (name) { return path.join("tests", name); }),
    PAGES, ["park-map.js", "application.js", "site-status.js", "robots.txt", "sitemap.xml"]);
  var allowed = /@(?:[a-z0-9-]+\.)*(?:example\.(?:com|org|test)|evil\.example)$/i;
  files.forEach(function (file) {
    if (!fs.existsSync(path.join(ROOT, file))) return;
    var addresses = read(file).match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b/g) || [];
    addresses.forEach(function (address) {
      assert.match(address, allowed, file + " holds an address that is not an example: " + address.replace(/^[^@]+/, "***"));
    });
  });
  assert.doesNotMatch(read("server.js"), /REVIEW_EMAIL\s*=/);
  assert.match(read("server.js"), /reviewEmail: process\.env\.PARK_REVIEW_EMAIL,/);
});

test("26 Nov REVIEW_EMAIL: the server will not start without a review inbox, and the email goes there", function () {
  var settings = {
    apiKey: "re_test",
    from: "parks@example.com",
    reviewEmail: "review@example.com",
    adminPassword: "a-long-test-password-of-30-chars",
    publicUrl: "",
    trustProxy: 0
  };
  assert.doesNotThrow(function () { backend.requireConfiguration(settings); });
  assert.throws(function () { backend.requireConfiguration(Object.assign({}, settings, { reviewEmail: "" })); }, /PARK_REVIEW_EMAIL/);
  assert.throws(function () { backend.requireConfiguration(Object.assign({}, settings, { reviewEmail: "not an address" })); }, /PARK_REVIEW_EMAIL/);
  var application = backend.validateApplication({ email: "neighbor@example.com", parkName: "Garden Park", address: "1 Park Way" });
  assert.deepEqual(backend.createReviewEmail(application, settings).to, ["review@example.com"]);
});

// ---------------------------------------------------------------- /admin lockout (26 Nov)

test("26 Nov /admin lockout: 10 wrong passwords, then 429 with Retry-After for that visitor only", async function (t) {
  var h = await harness(t, { config: { trustProxy: 1 } });
  function as(visitor, authorization) {
    return h.request("GET", "/admin", { headers: { "X-Forwarded-For": visitor, Authorization: authorization } });
  }
  var wrong = "Basic " + Buffer.from("admin:wrong-password").toString("base64");
  for (var i = 0; i < 10; i += 1) {
    assert.equal((await as("203.0.113.7", wrong)).status, 401, "wrong password " + (i + 1));
  }
  var locked = await as("203.0.113.7", wrong);
  assert.equal(locked.status, 429);
  var wait = Number(locked.headers["retry-after"]);
  assert.ok(wait > 0 && wait <= 15 * 60, "Retry-After " + locked.headers["retry-after"]);
  // the right password waits too, or the lock would not slow down guessing
  assert.equal((await as("203.0.113.7", h.basicAuth())).status, 429);
  // another visitor is not locked out
  assert.equal((await as("198.51.100.2", h.basicAuth())).status, 200);
});

test("26 Nov /admin lockout: the sign-in prompt itself (no password sent) is not counted", async function (t) {
  var h = await harness(t);
  for (var i = 0; i < 15; i += 1) {
    assert.equal((await h.request("GET", "/admin")).status, 401);
  }
  assert.equal((await h.adminGet("/admin")).status, 200);
});

// ---------------------------------------------------------------- NATH-021 (pagination)

test("NATH-021: /admin shows 20 applications a page, newest first, with links between pages", async function (t) {
  var h = await harness(t);
  for (var i = 1; i <= 45; i += 1) {
    h.seedApplication({ parkName: "Park " + String(i).padStart(2, "0") });
  }
  var first = await h.adminGet("/admin");
  assert.equal((first.body.match(/<article class="application-card">/g) || []).length, 20);
  assert.ok(first.body.includes("Park 45") && !first.body.includes("Park 25<"), "page 1 is the newest 20");
  assert.match(first.body, /Page 1 of 3/);
  assert.ok(first.body.includes('<a href="/admin?page=2">Older</a>'));
  assert.ok(!first.body.includes(">Newer</a>"));

  var last = await h.adminGet("/admin?page=3");
  assert.equal((last.body.match(/<article class="application-card">/g) || []).length, 5);
  assert.ok(last.body.includes("Park 01"));
  assert.ok(last.body.includes('<a href="/admin?page=2">Newer</a>'));
  assert.equal((await h.adminGet("/admin?page=99")).body.match(/Page \d+ of \d+/)[0], "Page 3 of 3");
  assert.equal((await h.adminGet("/admin?page=abc")).body.match(/Page \d+ of \d+/)[0], "Page 1 of 3");

  // a decision taken on page 2 comes back to page 2
  var second = await h.adminGet("/admin?page=2");
  var action = /action="(\/admin\/applications\/[a-f0-9]{32}\/decision\?page=2)"/.exec(second.body);
  assert.ok(action, "page 2 forms post with their page");
  var decided = await h.request("POST", action[1], { headers: {
    Authorization: h.basicAuth(), "Content-Type": "application/x-www-form-urlencoded", Origin: h.origin
  }, body: "decision=approved" });
  assert.equal(decided.status, 303);
  assert.equal(decided.headers.location, "/admin?page=2");
});

test("NATH-021: one page of /admin needs no page links", async function (t) {
  var h = await harness(t);
  h.seedApplication();
  var page = await h.adminGet("/admin");
  assert.doesNotMatch(page.body, /class="pager"/);
});

// ---------------------------------------------------------------- NATH-001 remainder

test("NATH-001: a refused decision from the browser comes back as a page with a way back to /admin", async function (t) {
  var h = await harness(t);
  var id = h.seedApplication();
  var html = { Accept: "text/html,application/xhtml+xml,*/*;q=0.8" };
  var refused = await h.decide(id, "approved", Object.assign({ Origin: undefined }, html));
  assert.equal(refused.status, 403);
  assert.match(refused.headers["content-type"], /^text\/html/);
  assert.match(refused.body, /The review request origin could not be verified\./);
  assert.ok(refused.body.includes('<a href="/admin">Back to the applications</a>'));

  assert.equal((await h.decide(id, "approved", html)).status, 303);
  var again = await h.decide(id, "rejected", html);
  assert.equal(again.status, 409);
  assert.match(again.headers["content-type"], /^text\/html/);
  assert.match(again.body, /A decision has already been recorded/);

  // scripts that do not ask for HTML still get JSON
  var json = await h.decide(id, "rejected");
  assert.equal(json.status, 409);
  assert.match(json.headers["content-type"], /^application\/json/);
});

// ---------------------------------------------------------------- NATH-010 / NATH-015

test("NATH-010 and NATH-015: a privacy page, linked from every page's footer and under the Submit button", async function (t) {
  PAGES.forEach(function (page) {
    assert.match(read(page), /<footer class="site-footer">[\s\S]*?<a href="\/?privacy\.html"[^>]*>Privacy<\/a>[\s\S]*?<\/footer>/, page);
  });
  assert.match(read("application.html"), /<p class="form-note">[^<]*<a href="privacy\.html">How your details are used<\/a><\/p>/);
  var h = await harness(t);
  var page = await h.request("GET", "/privacy.html");
  assert.equal(page.status, 200);
  assert.match(page.body, /<h1 id="privacy-heading">Privacy<\/h1>/);
  assert.equal((await h.request("GET", "/privacy")).headers.location, "/privacy.html");
});

test("NATH-010: the privacy page names every outside service the pages load, and the scripts store nothing", function () {
  var privacy = read("privacy.html");
  var hosts = new Set();
  PAGES.forEach(function (page) {
    (read(page).match(/<(?:script|link)[^>]+(?:src|href)="https:\/\/[^/"]+/g) || []).forEach(function (match) {
      hosts.add(/https:\/\/([^/"]+)$/.exec(match)[1]);
    });
  });
  (MAP_JS.match(/L\.tileLayer\(\s*"https:\/\/[^/"]+/g) || []).forEach(function (match) {
    hosts.add(/https:\/\/(?:\{s\}\.)?([^/"]+)$/.exec(match)[1]);
  });
  hosts.delete("bayareaparks.vercel.app"); // the site's own address (canonical links)
  assert.ok(hosts.size >= 5, Array.from(hosts).join(", "));
  hosts.forEach(function (host) {
    assert.ok(privacy.includes(host), "privacy.html names " + host);
  });
  assert.match(privacy, /Resend/);
  [MAP_JS, APP_JS].forEach(function (script) {
    assert.doesNotMatch(script, /localStorage|sessionStorage|document\.cookie|indexedDB/);
  });
});

// ---------------------------------------------------------------- NATH-011 / NATH-026

test("NATH-011: no emoji as icons; the site's own tree mark instead", function () {
  var emoji = /\p{Extended_Pictographic}/u;
  PAGES.concat(["park-map.js"]).forEach(function (file) {
    assert.doesNotMatch(read(file), emoji, file);
  });
  PAGES.forEach(function (page) {
    assert.match(read(page), /<span class="brand-mark" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false">/, page);
  });
});

test("NATH-026: no gradient or halo behind the Suggest page, no gradient in the page banners", function () {
  assert.doesNotMatch(APP_CSS, /gradient\(/);
  assert.doesNotMatch(APP_CSS, /\.application-card::before/);
  var banner = /\n\.scenic-banner \{([^}]*)\}/.exec(MAP_CSS);
  assert.ok(banner);
  assert.doesNotMatch(banner[1], /gradient/);
});

// ---------------------------------------------------------------- NATH-033 / BMX

test("NATH-033: park names carry no internal codes and the labels are tidy", function () {
  var context = parkData();
  context.parks.forEach(function (park) {
    assert.doesNotMatch(park.name, /\([A-Z]{3}\d+\)/, park.name);
    assert.doesNotMatch(park.address || "", /\.\.$|& \d+$/, park.address);
    (park.amenities || []).forEach(function (amenity) {
      assert.doesNotMatch(amenity, /Bocceball/, amenity);
    });
  });
  assert.equal(context.label("Amphitheatre / Stage"), "Amphitheatre");
  assert.equal(context.label("Public Art Installation"), "Public art");
  assert.equal(context.label("BMX bike course"), "BMX bike course");
  assert.equal(context.label("Bocce ball court"), "Bocce ball court");
});

test("NATH-033: every amenity and city box on the search page matches at least one park", function () {
  var context = parkData();
  var html = read("search.html");
  var terms = (html.match(/data-match="[^"]+"/g) || []).map(function (match) { return match.slice(12, -1); });
  assert.ok(terms.length >= 8);
  terms.forEach(function (term) {
    var matches = context.parks.filter(function (park) {
      return (park.amenities || []).some(function (amenity) { return context.label(amenity).toLowerCase().includes(term); });
    });
    assert.ok(matches.length > 0, term + " matches a park");
  });
  var cities = (/<div class="city-block">([\s\S]*?)<\/div>/.exec(html)[1].match(/<input type="checkbox"> ([^<]+)<\/label>/g) || [])
    .map(function (label) { return label.replace(/<[^>]+>/g, "").trim(); });
  assert.ok(cities.length >= 2);
  cities.forEach(function (city) {
    assert.ok(context.parks.some(function (park) { return park.city === city; }), city + " has parks");
  });
});

// ---------------------------------------------------------------- NATH-034

test("NATH-034: distances are in miles", function () {
  var codeLines = MAP_JS.split("\n").filter(function (line) { return !/^\s*\/\//.test(line); });
  assert.deepEqual(codeLines.filter(function (line) { return /km away/.test(line); }), [], "no code writes km");
  var formatDistance = new Function("return " + /(function formatDistance\(distanceKm\) \{[\s\S]*?\n    \})/.exec(MAP_JS)[1])();
  assert.equal(formatDistance(1.6), "1.0 mi away");
  assert.equal(formatDistance(32), "20 mi away");
});

// ---------------------------------------------------------------- NATH-008 (part) / NATH-016

test("NATH-008: the amenity chips wait in a panel, so the cards start on the first screen", function () {
  assert.match(read("index.html"), /<details class="amenity-filter">\s*<summary>Filter by amenity <span class="amenity-filter-count" id="amenity-filter-count"><\/span><\/summary>\s*<div class="search-tags" id="search-tags" aria-live="polite"><\/div>\s*<\/details>/);
  assert.match(MAP_JS, /amenityFilterCount\.textContent = activeAmenityTags\.size \? `\$\{activeAmenityTags\.size\} selected` : "";/);
});

test("NATH-016: the All Parks sort menu has real choices, and choosing one reorders the cards", function () {
  var options = read("parks.html").match(/<option value="[^"]+">Sort by: [^<]+<\/option>/g) || [];
  assert.ok(options.length >= 3, options.join(" "));
  assert.match(MAP_JS, /sortOrder\.addEventListener\("change", \(\) => sortParkCards\(sortOrder\.value\)\);/);
});

// ---------------------------------------------------------------- NATH-014 / NATH-020

test("NATH-014: the address and the coordinates are one Location group that says it is required", function () {
  var html = read("application.html");
  var group = /<fieldset class="location-field">([\s\S]*?)<\/fieldset>/.exec(html);
  assert.ok(group, "a Location fieldset");
  assert.match(group[1], /<legend class="field-label">Location <span class="required">\*<\/span><\/legend>/);
  ["address", "latitude", "longitude"].forEach(function (id) {
    assert.match(group[1], new RegExp('<input id="' + id + '"'), id);
  });
});

test("NATH-020: the label says photos, and each chosen photo can be removed", function () {
  var html = read("application.html");
  assert.match(html, /<label for="images">Upload photos <span class="optional-label">\(optional\)<\/span><\/label>/);
  assert.match(APP_JS, /remove\.className = "image-remove";/);
  assert.match(APP_JS, /remove\.setAttribute\("aria-label", `Remove \$\{file\.name\}`\);/);
  assert.match(APP_JS, /const remaining = new DataTransfer\(\);/);
});

// ---------------------------------------------------------------- NATH-017

test("NATH-017: the map page asks for the location only on the button; a granted one is used at once", function () {
  var calls = MAP_JS.match(/locateUser\((?:true|false)\)/g) || [];
  assert.deepEqual(calls.sort(), ["locateUser(false)", "locateUser(true)"]);
  assert.match(MAP_JS, /navigator\.permissions\.query\(\{ name: "geolocation" \}\)\s*\.then\(\(permission\) => \{\s*if \(permission\.state === "granted"\) locateUser\(false\);/);
});

// ---------------------------------------------------------------- NATH-018

test("NATH-018: every page starts with a skip link to its main content; the map page also to the map", function () {
  PAGES.forEach(function (page) {
    var html = read(page);
    var body = html.slice(html.indexOf("<body"));
    var firstLink = /<a [^>]*>/.exec(body)[0];
    assert.equal(firstLink, '<a class="skip-link" href="#main">', page);
    assert.match(html, /<main [^>]*id="main"/, page);
  });
  assert.match(read("index.html"), /<a class="skip-link" href="#park-map">Skip to the map<\/a>/);
  [MAP_CSS, APP_CSS].forEach(function (css) {
    assert.match(css, /\.skip-link:focus \{ transform: none; \}/);
  });
});

// ---------------------------------------------------------------- NATH-024

test("NATH-024: pages have a favicon, a canonical address and share tags", async function (t) {
  ["index.html", "parks.html", "search.html", "application.html", "privacy.html"].forEach(function (page) {
    var html = read(page);
    assert.match(html, /<link rel="icon" href="favicon\.svg" type="image\/svg\+xml">/, page);
    var canonical = /<link rel="canonical" href="(https:\/\/[^"]+)">/.exec(html);
    assert.ok(canonical, page + " canonical");
    assert.match(html, new RegExp('<meta property="og:url" content="' + canonical[1].replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + '">'), page);
    ["og:title", "og:description", "og:type", "og:site_name"].forEach(function (property) {
      assert.match(html, new RegExp('<meta property="' + property + '" content="[^"]+">'), page + " " + property);
    });
    assert.match(html, /<meta name="twitter:card" content="summary">/, page);
  });
  assert.match(read("index.html"), /<link rel="canonical" href="https:\/\/[^/"]+\/">/, "/ and /index.html share one address");
  var h = await harness(t);
  var icon = await h.request("GET", "/favicon.svg");
  assert.equal(icon.status, 200);
  assert.equal(icon.headers["content-type"], "image/svg+xml");
});

// ---------------------------------------------------------------- NATH-038

test("NATH-038: with JavaScript off, the map pages say why the list and the map are empty", function () {
  ["index.html", "parks.html", "search.html"].forEach(function (page) {
    assert.match(read(page), /<noscript><p class="noscript-note">[^<]*need[^<]*JavaScript[^<]*<\/p><\/noscript>/, page);
  });
});

// ---------------------------------------------------------------- 26 Nov small items

test("26 Nov HOST default: the README says where the server listens", function () {
  var readme = read("README.md");
  assert.match(readme, /`HOST` and `PORT`/);
  assert.match(readme, /`127\.0\.0\.1` and `8080`/);
  assert.match(readme, /PARK_REVIEW_EMAIL=/);
});

test("26 Nov Search button and placeholders: a 44px button; placeholders short enough to read", function () {
  assert.match(MAP_CSS, /\.search-button \{[^}]*min-height: 44px;/);
  ["parks.html", "search.html", "index.html"].forEach(function (page) {
    var placeholder = /<input id="park-search" type="search" placeholder="([^"]*)"/.exec(read(page))[1];
    assert.ok(placeholder.length <= 28, page + ": " + placeholder);
  });
});

test("26 Nov dead CSS and UI: no form rules in the map style sheet, no hidden filter results", function () {
  ["application-card", "upload-box", "form-message", "submit-button", "amenities-options", "filter-results"].forEach(function (name) {
    assert.doesNotMatch(MAP_CSS, new RegExp("\\." + name + "\\b"), name);
  });
  assert.doesNotMatch(read("search.html"), /filter-results/);
  assert.doesNotMatch(MAP_JS, /filterResults/);
});
