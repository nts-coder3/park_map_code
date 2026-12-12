"use strict";

// Guards for the landing page (home.html + home.css). They read files only.

var test = require("node:test");
var assert = require("node:assert/strict");
var fs = require("node:fs");
var path = require("node:path");

var ROOT = process.env.PARK_TEST_ROOT || path.join(__dirname, "..");

function read(name) {
  return fs.readFileSync(path.join(ROOT, name), "utf8").replace(/^﻿/, "");
}

var html = read("home.html");
var css = read("home.css");

test("home: the park count matches the parks in park-map.js", function () {
  var data = read("park-map.js");
  var parks = (data.match(/"amenities":\s*\[/g) || []).length;
  var shown = html.match(/data-park-count>(\d+)</);
  assert.ok(shown, "home.html shows a park count");
  assert.equal(Number(shown[1]), parks, "update the count in home.html when parks are added or removed");
});

test("home: every amenity chip is a real amenity from the data", function () {
  var data = read("park-map.js").toLowerCase();
  var list = html.match(/<ul class="home-chips"[^>]*>([\s\S]*?)<\/ul>/);
  assert.ok(list, "amenity chip list");
  var chips = list[1].match(/<li>([^<]+)<\/li>/g).map(function (li) { return li.replace(/<\/?li>/g, ""); });
  assert.ok(chips.length >= 10);
  chips.forEach(function (chip) {
    assert.ok(data.indexOf('"' + chip.toLowerCase() + '"') !== -1, chip + " is in park-map.js");
  });
});

test("home: skip link, favicon, canonical and share tags", function () {
  assert.match(html, /class="skip-link" href="#main"/);
  assert.match(html, /<main[^>]*id="main"/);
  assert.match(html, /rel="icon" href="favicon.svg"/);
  assert.match(html, /rel="canonical" href="https:\/\/[^"]+\/home.html"/);
  ["og:title", "og:description", "og:url", "og:site_name"].forEach(function (tag) {
    assert.match(html, new RegExp('property="' + tag + '" content="[^"]+"'));
  });
});

test("home: works with JavaScript off (no page script, the count is in the HTML)", function () {
  var scripts = html.match(/<script[^>]*>/g) || [];
  assert.deepEqual(scripts, ['<script src="site-status.js">']);
});

test("home: Suggest a Park links hide where the site cannot take suggestions", function () {
  // the band's own button hides with the band, so check the links outside it
  var outside = html.replace(/<section class="home-band needs-applications"[\s\S]*?<\/section>/, "");
  var links = outside.match(/<a [^>]*href="application.html"[^>]*>/g) || [];
  assert.ok(links.length >= 2);
  links.forEach(function (a) { assert.match(a, /needs-applications/, a); });
  assert.match(html, /<section class="home-band needs-applications"/);
});

test("home: no emoji used as icons", function () {
  assert.doesNotMatch(html, /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u);
});

test("home: reduced motion turns the transitions off", function () {
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)\s*\{[^}]*\.home-button,\s*\.home-card\s*\{\s*transition:\s*none;/);
});
