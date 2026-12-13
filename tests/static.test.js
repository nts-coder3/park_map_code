"use strict";

// Guards for the page files (HTML, CSS, scripts): each one pins a fix from the
// 26 Nov 2026 bug hunt so that a later redesign or a Lovable-style rewrite cannot
// bring the bug back unnoticed. They read files only; no browser is needed.
// The measured, in-browser checks for the same bugs are in the QA evidence folder.

var test = require("node:test");
var assert = require("node:assert/strict");
var fs = require("node:fs");
var path = require("node:path");

var ROOT = process.env.PARK_TEST_ROOT || path.join(__dirname, "..");

function read(name) {
  return fs.readFileSync(path.join(ROOT, name), "utf8").replace(/^﻿/, "");
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// every body of a rule whose selector is exactly `selector` (at any nesting level)
function ruleBodies(css, selector) {
  var pattern = new RegExp("(?:^|[\\n}{;])\\s*" + escapeRegExp(selector) + "\\s*\\{([^}]*)\\}", "g");
  var bodies = [];
  var match;
  while ((match = pattern.exec(css))) bodies.push(match[1]);
  return bodies;
}

function declaration(css, selector, property) {
  var found = null;
  ruleBodies(css, selector).forEach(function (body) {
    var match = new RegExp("(?:^|[;\\s])" + escapeRegExp(property) + "\\s*:\\s*([^;]+)", "i").exec(body);
    if (match) found = match[1].trim();
  });
  return found;
}

function luminance(hex) {
  var channels = [1, 3, 5].map(function (i) {
    var value = parseInt(hex.slice(i, i + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrast(foreground, background) {
  var light = Math.max(luminance(foreground), luminance(background));
  var dark = Math.min(luminance(foreground), luminance(background));
  return (light + 0.05) / (dark + 0.05);
}

var MAP_CSS = read("park-map.css");
var APP_CSS = read("application.css");
var PAGES = ["index.html", "parks.html", "search.html", "application.html", "404.html"];

// ---------------------------------------------------------------- NATH-004

test("NATH-004: a card with the hidden attribute is really hidden", function () {
  assert.equal(declaration(MAP_CSS, ".park-card[hidden]", "display"), "none");
});

// ---------------------------------------------------------------- NATH-003 / 030 / 031

test("NATH-003: the details panel sits above the map's panes and controls", function () {
  var z = Number(declaration(MAP_CSS, ".park-details", "z-index"));
  assert.ok(z >= 1000, "z-index is " + z);
});

test("NATH-003: on phones and tablets the panel fits inside the map", function () {
  var small = MAP_CSS.slice(MAP_CSS.indexOf("@media (max-width: 1024px)"));
  assert.match(small, /\.park-details\s*\{[^}]*max-height:\s*calc\(100% - 36px\)/);
  assert.match(small, /\.park-details\s*\{[^}]*overflow:\s*auto/);
});

test("NATH-030: an empty website link and empty sections stay out of sight", function () {
  assert.equal(declaration(MAP_CSS, ".park-details-website[hidden]", "display"), "none");
  assert.equal(declaration(MAP_CSS, ".park-details-section[hidden]", "display"), "none");
});

test("NATH-031: the close button is at least 44 by 44", function () {
  assert.equal(declaration(MAP_CSS, ".park-details-close", "width"), "44px");
  assert.equal(declaration(MAP_CSS, ".park-details-close", "height"), "44px");
});

// ---------------------------------------------------------------- NATH-007

test("NATH-007: park pins, the location dot, the recenter button and the badges have their styles", function () {
  var transparent = /^(?:transparent|none)$/i;
  var pinBody = declaration(MAP_CSS, ".park-pin__body", "background");
  assert.ok(pinBody && !transparent.test(pinBody), "pin body background: " + pinBody);
  assert.equal(declaration(MAP_CSS, ".park-pin__body", "width"), "38px");
  assert.equal(declaration(MAP_CSS, ".park-pin", "height"), "44px");
  assert.equal(declaration(MAP_CSS, ".user-location-dot", "width"), "22px");
  assert.equal(declaration(MAP_CSS, ".user-location-dot", "height"), "22px");
  assert.ok(declaration(MAP_CSS, ".user-location-dot", "background"));
  assert.ok(parseInt(declaration(MAP_CSS, ".user-location-button svg", "width"), 10) >= 12);
  assert.ok(parseInt(declaration(MAP_CSS, ".user-location-button", "width"), 10) >= 30);
  assert.ok(declaration(MAP_CSS, ".recommended-badge", "padding"));
  assert.ok(declaration(MAP_CSS, ".recommended-badge", "background"));
  assert.ok(declaration(MAP_CSS, ".park-pin--recommended .park-pin__body", "background"));
});

// ---------------------------------------------------------------- NATH-012

test("NATH-012: muted text and placeholders reach 4.5:1 on every surface they sit on", function () {
  var surfaces = ["#f5f5ef", "#f4f3ee", "#eaf0e6", "#eef2e7", "#edf5ec", "#e7eddf", "#f0f8ee", "#ffffff", "#faf9f6", "#dfeee0", "#edf7ed", "#f3f8ef"];
  [["park-map.css", MAP_CSS], ["application.css", APP_CSS]].forEach(function (entry) {
    var muted = /--color-text-muted:\s*(#[0-9a-f]{6})/i.exec(entry[1]);
    assert.ok(muted, entry[0] + " defines --color-text-muted");
    surfaces.forEach(function (surface) {
      var ratio = contrast(muted[1], surface);
      assert.ok(ratio >= 4.5, entry[0] + " " + muted[1] + " on " + surface + " is " + ratio.toFixed(2) + ":1");
    });
  });
  var placeholder = declaration(MAP_CSS, ".search-wrap input::placeholder", "color");
  assert.ok(placeholder);
  if (/^#/.test(placeholder)) {
    surfaces.forEach(function (surface) { assert.ok(contrast(placeholder, surface) >= 4.5, placeholder + " on " + surface); });
  } else {
    assert.equal(placeholder, "var(--color-text-muted)");
  }
});

// ---------------------------------------------------------------- NATH-019

test("NATH-019: focus rings are solid and 2px, on every control that can take focus", function () {
  [["park-map.css", MAP_CSS], ["application.css", APP_CSS]].forEach(function (entry) {
    assert.doesNotMatch(entry[1], /outline:\s*3px solid rgba\(26, 98, 72, 0\.14\)/, entry[0] + " still has the 14% ring");
    assert.match(entry[1], /:focus-visible[^{]*\{[^}]*outline:\s*2px solid var\(--color-primary\)/, entry[0]);
  });
  // the upload box is on the form page only, which loads application.css
  assert.match(APP_CSS, /\.upload-box:focus-within\s*\{[^}]*outline:\s*2px solid/);
  assert.match(MAP_CSS, /\.search-wrap:focus-within\s*\{[^}]*outline:\s*2px solid/);
  assert.match(MAP_CSS, /\.search-wrap input:focus-visible\s*\{\s*outline:\s*0;/, "no second ring inside the search box");
  assert.match(MAP_CSS, /\.park-card:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--color-primary\)/);
});

// ---------------------------------------------------------------- NATH-022 / 036 / 044

test("NATH-022: no text below 12px", function () {
  [["park-map.css", MAP_CSS], ["application.css", APP_CSS]].forEach(function (entry) {
    var pattern = /font-size:\s*([0-9.]+)(rem|px|em)/g;
    var match;
    while ((match = pattern.exec(entry[1]))) {
      var pixels = match[2] === "px" ? Number(match[1]) : Number(match[1]) * 16;
      assert.ok(pixels >= 12, entry[0] + ": font-size " + match[0] + " is " + pixels + "px");
    }
  });
});

test("NATH-022: both style sheets size the header navigation the same", function () {
  [MAP_CSS, APP_CSS].forEach(function (css) {
    var small = css.slice(css.indexOf("@media (max-width: 720px)"));
    assert.match(small, /\.nav-link\s*\{\s*font-size:\s*0\.8rem;\s*\}/);
    assert.match(small, /\.main-nav\s*\{\s*gap:\s*16px;\s*\}/);
  });
});

test("NATH-036: the search box is 16px, so iOS does not zoom in", function () {
  assert.equal(declaration(MAP_CSS, ".search-wrap input", "font-size"), "1rem");
});

test("NATH-044: reduced motion turns smooth scrolling and transitions off", function () {
  [["park-map.css", MAP_CSS], ["application.css", APP_CSS]].forEach(function (entry) {
    var block = entry[1].slice(entry[1].indexOf("@media (prefers-reduced-motion: reduce)"));
    assert.ok(block.startsWith("@media (prefers-reduced-motion: reduce)"), entry[0]);
    assert.match(block, /scroll-behavior:\s*auto/, entry[0]);
    assert.match(block, /transition:\s*none/, entry[0]);
  });
});

// ---------------------------------------------------------------- NATH-008 / 035

test("NATH-008: below 1024px the map comes first, at a height of its own", function () {
  var small = MAP_CSS.slice(MAP_CSS.indexOf("@media (max-width: 1024px)"), MAP_CSS.indexOf("@media (max-width: 720px)"));
  assert.match(small, /\.map-panel\s*\{[^}]*order:\s*-1/);
  assert.match(small, /\.map-panel\s*\{[^}]*height:\s*55vh/);
});

test("NATH-035: the brand is a link home on every page, and phones get a header that does not wrap words", function () {
  PAGES.forEach(function (page) {
    var html = read(page);
    assert.match(html, /<a class="brand" href="\/?index\.html" aria-label="Bay Area Parks home">/, page);
    assert.doesNotMatch(html, /<div class="brand"/, page);
  });
  [MAP_CSS, APP_CSS].forEach(function (css) {
    assert.match(css, /\.nav-link\s*\{[^}]*white-space:\s*nowrap/);
    assert.match(css, /@media \(max-width: 560px\)\s*\{[\s\S]*\.topbar\s*\{[^}]*flex-wrap:\s*wrap/);
  });
});

// ---------------------------------------------------------------- forms

test("NATH-014 and NATH-046: the location fields are not marked required; name and address have their limits", function () {
  var html = read("application.html");
  assert.match(html, /<label for="latitude">Latitude<\/label>/);
  assert.match(html, /<label for="longitude">Longitude<\/label>/);
  assert.match(html, /<input id="park-name"[^>]*maxlength="120"/);
  assert.match(html, /<input id="address"[^>]*maxlength="300"/);
});

test("NATH-020: the form has a place for the chosen photos", function () {
  assert.match(read("application.html"), /<ul class="image-list" id="image-list" aria-live="polite"><\/ul>/);
  assert.match(read("application.js"), /imageInput\.addEventListener\("change"[\s\S]*renderChosenImages\(\)/);
});

test("NATH-013: any change to a location field clears the message on all three", function () {
  var script = read("application.js");
  assert.match(script, /locationInputs\.forEach\(\(field\) => field\.setCustomValidity\(""\)\)/);
});

test("NATH-025: the form never shows a raw error message", function () {
  var script = read("application.js");
  assert.doesNotMatch(script, /formMessage\.textContent\s*=\s*error\.message/);
  assert.match(script, /error instanceof FormError \? error\.message : FALLBACK_ERROR/);
  assert.match(script, /catch \(parseError\)/);
});

// ---------------------------------------------------------------- pages and scripts

test("NATH-029: an empty search on All Parks does not say the list failed to load", function () {
  assert.doesNotMatch(read("parks.html"), /could not be loaded/);
  assert.match(read("parks.html"), /Try another park name, city, or amenity\./);
});

test("NATH-005 and NATH-038: the search page starts without a made-up count and its amenity boxes say what they mean", function () {
  var html = read("search.html");
  assert.doesNotMatch(html, /63 matching parks/);
  assert.match(html, /<strong id="park-count"><\/strong>/);
  var boxes = html.match(/<label><input type="checkbox"[^>]*> [^<]+<\/label>/g).filter(function (box) { return box.includes("data-match="); });
  // Restrooms, Oakland and Berkeley matched no park and were taken out (9 Dec 2026)
  assert.equal(boxes.length, 8);
});

test("NATH-043: the marker cluster files carry integrity hashes", function () {
  ["index.html", "search.html"].forEach(function (page) {
    var html = read(page);
    var tags = html.match(/<(?:link|script)[^>]*cdnjs\.cloudflare\.com[^>]*>/g).filter(function (tag) { return tag.indexOf('rel="preconnect"') === -1; });
    assert.equal(tags.length, 3, page);
    tags.forEach(function (tag) {
      assert.match(tag, /integrity="sha512-[A-Za-z0-9+/]+=*"/, tag);
      assert.match(tag, /crossorigin=""/, tag);
    });
  });
});

test("NATH-024: every page has its own description", function () {
  PAGES.filter(function (page) { return page !== "404.html"; }).forEach(function (page) {
    assert.match(read(page), /<meta name="description" content="[^"]{20,}">/, page);
  });
  assert.match(read("404.html"), /<meta name="robots" content="noindex">/);
});

test("NATH-032: the sports list takes whole sports words, not Parking or Dog park", function () {
  var script = read("park-map.js");
  var match = /amenities\.filter\(\(amenity\) => \/(.+)\/i\.test\(amenity\)\)/.exec(script);
  assert.ok(match, "sportsFacilities filter");
  var sports = new RegExp(match[1], "i");
  ["Basketball court", "Soccer field", "Baseball field", "Swimming pool", "Track", "Skate park", "Volleyball court"].forEach(function (name) {
    assert.ok(sports.test(name), name + " is a sports facility");
  });
  ["Parking", "Dog park", "Picnic area", "Playground ages 2-5", "Public art", "Drinking fountain"].forEach(function (name) {
    assert.ok(!sports.test(name), name + " is not");
  });
});

test("NATH-017: nothing is recommended or measured from a made-up position", function () {
  var script = read("park-map.js");
  assert.doesNotMatch(script, /highlightRecommendedParks\(defaultLocation\)/);
  assert.match(script, /if \(isNearParks\(userLocation\)\) \{\s*highlightRecommendedParks\(userLocation\);/);
});

test("NATH-042: the map starts on the parks, not on a view that is thrown away", function () {
  var script = read("park-map.js");
  assert.doesNotMatch(script, /setView\(\[37\.72, -122\.23\], 9\)/);
  assert.match(script, /parkMap = L\.map\("park-map", \{ maxZoom: 19, minZoom: 8, [^}]*\}\);\s*if \(parkCards\.length\) \{\s*parkMap\.fitBounds/);
});

test("NATH-018: chips inside the cards are not extra tab stops", function () {
  var script = read("park-map.js");
  assert.doesNotMatch(script, /tag\.setAttribute\("tabindex", "0"\)/);
  assert.doesNotMatch(script, /tag\.setAttribute\("role", "button"\)/);
});

test("NATH-045: the README is plain text (no NUL bytes from a UTF-16 line)", function () {
  var bytes = fs.readFileSync(path.join(ROOT, "README.md"));
  assert.equal(bytes.indexOf(0), -1);
  assert.doesNotMatch(bytes.toString("utf8"), /P\s*a\s*r\s*k\s*-\s*M\s*a\s*p\s*$/);
});
