"use strict";

// The server's plain HTTP behaviour: HEAD and charset handling (NATH-039), the
// deprecation warning (NATH-040), the 404 page (NATH-023), robots.txt and the
// sitemap (NATH-024), compression and caching (NATH-041).

var test = require("node:test");
var assert = require("node:assert/strict");
var fs = require("node:fs");
var path = require("node:path");
var zlib = require("node:zlib");
var support = require("./support");

var ROOT = path.join(__dirname, "..");
var warnings = [];
process.on("warning", function (warning) { warnings.push(warning); });

async function harness(t, options) {
  var h = await support.createHarness(options);
  t.after(h.close);
  return h;
}

var PAGES = ["/", "/index.html", "/parks.html", "/search.html", "/application.html"];
var ASSETS = ["/park-map.css", "/park-map.js", "/application.css", "/application.js"];

// ---------------------------------------------------------------- NATH-039

test("NATH-039: HEAD answers like GET, without a body", async function (t) {
  var h = await harness(t);
  for (var pathname of PAGES.concat(ASSETS)) {
    var get = await h.request("GET", pathname);
    var head = await h.request("HEAD", pathname);
    assert.equal(head.status, 200, "HEAD " + pathname);
    assert.equal(head.body, "", "HEAD " + pathname + " has no body");
    assert.equal(head.headers["content-type"], get.headers["content-type"], pathname);
    assert.equal(head.headers["content-length"], String(get.raw.length), pathname);
  }
  var admin = await h.request("HEAD", "/admin", { headers: { Authorization: h.basicAuth() } });
  assert.equal(admin.status, 200);
  assert.equal(admin.body, "");
  var locked = await h.request("HEAD", "/admin");
  assert.equal(locked.status, 401);
});

test("NATH-039: a JSON post that names its charset is accepted", async function (t) {
  var h = await harness(t);
  var types = ["application/json; charset=utf-8", "application/json;charset=UTF-8", "Application/JSON"];
  for (var type of types) {
    var response = await h.request("POST", "/api/applications", {
      headers: { "Content-Type": type },
      body: JSON.stringify(support.validBody({ parkName: "Charset Park" }))
    });
    assert.equal(response.status, 201, type + " " + response.body);
  }
  var wrong = await h.request("POST", "/api/applications", {
    headers: { "Content-Type": "text/plain" },
    body: "{}"
  });
  assert.equal(wrong.status, 415);
});

test("NATH-039: the decision form with a charset is accepted", async function (t) {
  var h = await harness(t);
  var id = h.seedApplication();
  var response = await h.decide(id, "approved", { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8" });
  assert.equal(response.status, 303);
});

// ---------------------------------------------------------------- NATH-023

test("NATH-023: an unknown address gets the site's own 404 page", async function (t) {
  var h = await harness(t);
  var response = await h.request("GET", "/this-does-not-exist");
  assert.equal(response.status, 404);
  assert.match(response.headers["content-type"], /^text\/html/);
  assert.match(response.body, /<h1[ >]/);
  assert.match(response.body, /<meta name="robots" content="noindex">/);
  ["index.html", "parks.html", "search.html", "application.html"].forEach(function (page) {
    assert.ok(response.body.includes('href="/' + page + '"'), "links to " + page);
  });
  var head = await h.request("HEAD", "/this-does-not-exist");
  assert.equal(head.status, 404);
  assert.equal(head.body, "");
});

test("NATH-023: near misses go to the real page", async function (t) {
  var h = await harness(t);
  var cases = {
    "/parks": "/parks.html",
    "/search": "/search.html",
    "/application": "/application.html",
    "/suggest": "/application.html",
    "/PARKS.HTML": "/parks.html",
    "/parks.html/": "/parks.html",
    "/Search.html": "/search.html"
  };
  for (var from of Object.keys(cases)) {
    var response = await h.request("GET", from);
    assert.equal(response.status, 301, from);
    assert.equal(response.headers.location, cases[from], from);
  }
  // the search page reads ?q=, so the query goes along
  var withQuery = await h.request("GET", "/search?q=dog%20park");
  assert.equal(withQuery.status, 301);
  assert.equal(withQuery.headers.location, "/search.html?q=dog%20park");
});

test("NATH-023: files that are not pages are never served, and the 404 page does not echo them", async function (t) {
  var h = await harness(t);
  var paths = ["/data/applications.json", "/server.js", "/server.test.js", "/.env", "/.env.example", "/README.md",
    "/.git/config", "/tests/support.js", "/package.json", "/404.html", "/_internal/assessment.md"];
  for (var pathname of paths) {
    var response = await h.request("GET", pathname);
    assert.equal(response.status, 404, pathname);
    assert.ok(!response.body.includes("createServer"), pathname);
    assert.ok(!response.body.includes("RESEND"), pathname);
  }
  var odd = await h.request("GET", "//");
  assert.equal(odd.status, 404);
  var post = await h.request("POST", "/nothing-here", { headers: { "Content-Type": "application/json" }, body: "{}" });
  assert.equal(post.status, 404);
});

// ---------------------------------------------------------------- NATH-024

test("NATH-024: robots.txt keeps crawlers away from /admin and the API", async function (t) {
  var h = await harness(t);
  var response = await h.request("GET", "/robots.txt");
  assert.equal(response.status, 200);
  assert.match(response.headers["content-type"], /^text\/plain/);
  assert.match(response.body, /^User-agent: \*$/m);
  assert.match(response.body, /^Disallow: \/admin$/m);
  assert.match(response.body, /^Disallow: \/api\/$/m);
  assert.doesNotMatch(response.body, /Sitemap:/, "no site address is configured");
});

test("NATH-024: with PARK_PUBLIC_URL set, robots.txt points to a sitemap that lists the four pages", async function (t) {
  var h = await harness(t, { config: { publicUrl: "https://parks.example.test" } });
  var robots = await h.request("GET", "/robots.txt");
  assert.match(robots.body, /^Sitemap: https:\/\/parks\.example\.test\/sitemap\.xml$/m);
  var sitemap = await h.request("GET", "/sitemap.xml");
  assert.equal(sitemap.status, 200);
  assert.match(sitemap.headers["content-type"], /^application\/xml/);
  ["https://parks.example.test/", "https://parks.example.test/parks.html",
    "https://parks.example.test/search.html", "https://parks.example.test/application.html"].forEach(function (address) {
    assert.ok(sitemap.body.includes("<loc>" + address + "</loc>"), address);
  });
  assert.ok(!sitemap.body.includes("/admin"));
});

test("NATH-024: without a site address there is no sitemap", async function (t) {
  var h = await harness(t);
  var response = await h.request("GET", "/sitemap.xml");
  assert.equal(response.status, 404);
});

test("NATH-024: /admin tells search engines to stay out", async function (t) {
  var h = await harness(t);
  var page = await h.adminGet("/admin");
  assert.equal(page.headers["x-robots-tag"], "noindex, nofollow");
  var prompt = await h.request("GET", "/admin");
  assert.equal(prompt.headers["x-robots-tag"], "noindex, nofollow");
});

test("NATH-024: every page has a description taken from the page's own intro", async function (t) {
  var h = await harness(t);
  var intro = {
    "/": "Discover parks, amenities, and green spaces across the Bay Area.",
    "/parks.html": "Browse all parks in our Bay Area collection and discover the amenities each one offers.",
    "/search.html": "Find parks by name, location, or the amenities you're looking for.",
    "/application.html": "Know a park that’s not on our map? Submit it for review and help us build a more complete Bay Area parks directory."
  };
  for (var pathname of Object.keys(intro)) {
    var response = await h.request("GET", pathname);
    var match = /<meta name="description" content="([^"]*)">/.exec(response.body);
    assert.ok(match, pathname + " has a meta description");
    assert.equal(match[1], intro[pathname], pathname);
    // proof that it is the page's own sentence, not new copy
    assert.ok(response.body.includes("<p>" + intro[pathname] + "</p>"), pathname + " shows the same sentence");
  }
});

// ---------------------------------------------------------------- NATH-041

test("NATH-041: static files are compressed for browsers that accept it", async function (t) {
  var h = await harness(t);
  for (var pathname of ASSETS.concat(PAGES)) {
    var plain = await h.request("GET", pathname);
    var zipped = await h.request("GET", pathname, { headers: { "Accept-Encoding": "gzip, deflate, br" } });
    assert.equal(zipped.status, 200, pathname);
    assert.equal(zipped.headers["content-encoding"], "gzip", pathname);
    assert.match(zipped.headers.vary || "", /Accept-Encoding/i, pathname);
    assert.deepEqual(zlib.gunzipSync(zipped.raw), plain.raw, pathname + " round trip");
    assert.ok(zipped.raw.length < plain.raw.length, pathname + " is smaller");
    assert.equal(plain.headers["content-encoding"], undefined, pathname);
    assert.equal(zipped.headers["content-type"], plain.headers["content-type"], pathname);
  }
  var file = fs.readFileSync(path.join(ROOT, "park-map.js"));
  var served = await h.request("GET", "/park-map.js");
  assert.deepEqual(served.raw, file, "identity response is the file, byte for byte");
});

test("NATH-041: files carry an ETag and answer 304 when it is unchanged", async function (t) {
  var h = await harness(t);
  for (var pathname of ["/park-map.js", "/park-map.css", "/index.html"]) {
    var first = await h.request("GET", pathname);
    var etag = first.headers.etag;
    assert.ok(etag, pathname + " has an ETag");
    assert.equal(first.headers["cache-control"], "no-cache", pathname);

    var same = await h.request("GET", pathname, { headers: { "If-None-Match": etag } });
    assert.equal(same.status, 304, pathname);
    assert.equal(same.body, "");
    assert.equal(same.headers.etag, etag);

    var other = await h.request("GET", pathname, { headers: { "If-None-Match": '"something-else"' } });
    assert.equal(other.status, 200, pathname);

    var zipped = await h.request("GET", pathname, { headers: { "Accept-Encoding": "gzip" } });
    assert.notEqual(zipped.headers.etag, etag, "the gzip copy has its own ETag");
    var zippedSame = await h.request("GET", pathname, { headers: { "Accept-Encoding": "gzip", "If-None-Match": zipped.headers.etag } });
    assert.equal(zippedSame.status, 304, pathname);
    assert.equal(zippedSame.body, "");
    assert.equal(zippedSame.headers["content-encoding"], undefined, "a 304 has no body to describe");
  }
});

test("NATH-041: the pages keep their referrer policies", async function (t) {
  var h = await harness(t);
  assert.equal((await h.request("GET", "/")).headers["referrer-policy"], "strict-origin-when-cross-origin");
  assert.equal((await h.request("GET", "/application.html")).headers["referrer-policy"], "no-referrer");
  var zipped = await h.request("GET", "/application.html", { headers: { "Accept-Encoding": "gzip" } });
  assert.equal(zipped.headers["referrer-policy"], "no-referrer");
});

// ---------------------------------------------------------------- NATH-040 (keep last)

test("NATH-040: serving requests prints no deprecation warning", async function (t) {
  var h = await harness(t);
  await h.request("GET", "/");
  await h.request("GET", "/admin");
  await h.request("POST", "/api/applications", { headers: { "Content-Type": "application/json" }, body: "{}" });
  await new Promise(function (resolve) { setTimeout(resolve, 20); });
  var deprecations = warnings.filter(function (warning) { return warning.name === "DeprecationWarning"; });
  assert.deepEqual(deprecations.map(function (warning) { return warning.code + " " + warning.message; }), []);
});
