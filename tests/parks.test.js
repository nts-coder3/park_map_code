"use strict";

// Parks: validation, the public /parks.json shape and amenity names, the admin park
// editor (/admin/parks) on server.js and on the Vercel Function, and park-data.js's
// fallback. No network: Supabase is the local fake, the file store a temp folder.

var test = require("node:test");
var assert = require("node:assert/strict");
var crypto = require("node:crypto");
var fs = require("node:fs");
var path = require("node:path");
var vm = require("node:vm");
var parks = require("../parks");
var vercelApp = require("../vercel-app");
var support = require("./support");
var fake = require("./fake-supabase");

var ROOT = path.join(__dirname, "..");

// A complete, valid park form as the editor posts it.
function parkForm(overrides) {
  return Object.assign({
    city: "San Jose",
    park_location_id: "LOC-9001",
    park_name: "Test Meadow Park",
    park_category: "Neighborhood Park",
    address: "1 Meadow Way",
    latitude: "37.3382",
    longitude: "-121.8863",
    status: "Open",
    published: "on",
    total_acres: "2.5",
    park_page_url: "https://parks.example.com/meadow",
    has_bbq_grill: "yes",
    has_dog_park: "no",
    has_playground: "unknown"
  }, overrides);
}

function encode(form) {
  return Object.keys(form).map(function (name) {
    return encodeURIComponent(name) + "=" + encodeURIComponent(form[name]);
  }).join("&");
}

// ---------------------------------------------------------------- validation

test("validatePark: a complete form becomes a typed row", function () {
  var row = parks.validatePark(parkForm());
  assert.equal(row.park_name, "Test Meadow Park");
  assert.equal(row.latitude, 37.3382);
  assert.equal(row.longitude, -121.8863);
  assert.equal(row.total_acres, 2.5);
  assert.equal(row.developed_acres, null);
  assert.equal(row.published, true);
  assert.equal(row.has_bbq_grill, true);
  assert.equal(row.has_dog_park, false);
  assert.equal(row.has_playground, null);
  assert.equal(row.has_beach, null, "a flag that was not sent is Unknown");
  assert.equal(row.park_page_url, "https://parks.example.com/meadow");
  assert.equal(parks.validatePark(parkForm({ published: undefined })).published, false);
  assert.equal(Object.keys(row).indexOf("id"), -1, "the id is never taken from the form");
  assert.equal(Object.keys(row).indexOf("seed_key"), -1);
});

test("validatePark: the same checks as the table (required, ranges, URLs, acres >= 0)", function () {
  function errorsFor(overrides) {
    try {
      parks.validatePark(parkForm(overrides));
    } catch (error) {
      assert.ok(error instanceof parks.ParkValidationError);
      return error.errors;
    }
    return {};
  }
  ["city", "park_location_id", "park_name", "park_category", "latitude", "longitude"].forEach(function (name) {
    var empty = {};
    empty[name] = "  ";
    assert.ok(errorsFor(empty)[name], name + " is required");
  });
  assert.ok(errorsFor({ latitude: "90.5" }).latitude);
  assert.ok(errorsFor({ latitude: "abc" }).latitude);
  assert.ok(errorsFor({ longitude: "-181" }).longitude);
  assert.ok(errorsFor({ longitude: "0x10" }).longitude);
  assert.deepEqual(errorsFor({ latitude: "-90", longitude: "180" }), {});
  assert.ok(errorsFor({ total_acres: "-1" }).total_acres);
  assert.ok(errorsFor({ water_acres: "1e3" }).water_acres);
  assert.deepEqual(errorsFor({ water_acres: "0" }), {});
  assert.ok(errorsFor({ amenity_asset_count: "2.5" }).amenity_asset_count);
  assert.ok(errorsFor({ park_page_url: "javascript:alert(1)" }).park_page_url);
  assert.ok(errorsFor({ google_maps_search_url: "ftp://example.com" }).google_maps_search_url);
  assert.ok(errorsFor({ park_page_url: "https://" }).park_page_url);
  assert.deepEqual(errorsFor({ park_page_url: "" }), {}, "links are optional");
  assert.ok(errorsFor({ park_name: "x".repeat(201) }).park_name);
  assert.ok(errorsFor({ address: "x".repeat(301) }).address);
  assert.ok(errorsFor({ has_bbq_grill: "maybe" }).has_bbq_grill);
  assert.equal(parks.validatePark(parkForm({ park_name: "Line\r\nBreak Park" })).park_name, "Line Break Park");
});

// ---------------------------------------------------------------- public shape

test("the 47 amenity flags have the workbook's names", function () {
  assert.equal(parks.AMENITIES.length, 47);
  var byField = {};
  parks.AMENITIES.forEach(function (amenity) { byField[amenity.field] = amenity.label; });
  assert.equal(byField.has_bbq_grill, "BBQ Grill");
  assert.equal(byField.has_boat_dock_house, "Boat Dock");
  assert.equal(byField.has_tee_ball, "Tee-Ball");
  assert.equal(byField.has_amphitheater_stage, "Amphitheater / Stage");
  var migration = fs.readFileSync(path.join(ROOT, "supabase", "migrations", "20261212000000_parks_from_spreadsheet.sql"), "utf8");
  var columns = migration.match(/\bhas_[a-z_]+(?= boolean)/g);
  assert.deepEqual(parks.AMENITIES.map(function (amenity) { return amenity.field; }), columns, "same flags, same order as the table");
});

test("has_* flags become amenity names: Yes only, the source's own detail first", function () {
  var row = { amenities_present: "Playground 2-5; Picnic Area; Pickle Ball", has_bbq_grill: true, has_dog_park: false,
    has_beach: null, has_playground: true, has_picnic_area: true, has_pickleball: true, has_restroom: true };
  assert.deepEqual(parks.amenityLabels(row), ["Playground 2-5", "Picnic Area", "Pickle Ball", "BBQ Grill", "Restroom"]);
  assert.deepEqual(parks.amenityLabels({ has_playground: true }), ["Playground"]);
  assert.deepEqual(parks.amenityLabels({}), []);
});

test("/parks.json shape: what park-map.js's built-in list uses", function () {
  var park = parks.toPublicPark({ id: 7, park_name: "Lake Park", city: "Oakland", latitude: 37.8, longitude: -122.26,
    address: "1 Lake Dr", park_category: "Regional Park", park_page_url: "https://parks.example.org/lake", has_beach: true });
  assert.deepEqual(park, { name: "Lake Park", city: "Oakland", region: "East Bay", lat: 37.8, lng: -122.26,
    address: "1 Lake Dr", category: "Regional Park", amenities: ["Beach"], website: "https://parks.example.org/lake" });
  assert.equal(parks.toPublicPark({ park_name: "A", city: "San Jose", latitude: 1, longitude: 2 }).region, "South Bay");
  assert.equal(parks.toPublicPark({ park_name: "A", city: "Palo Alto", latitude: 1, longitude: 2 }).region, "Peninsula");
  assert.equal(parks.toPublicPark({ park_name: "A", city: "San Francisco", latitude: 1, longitude: 2 }).region, "San Francisco");
  assert.equal(parks.toPublicPark({ park_name: "A", city: "Somewhere", latitude: 1, longitude: 2 }).website, undefined);
  // the keys of one built-in park in park-map.js
  var builtIn = /const realParks = \[\s*\{([\s\S]*?)\n\s*\}/.exec(fs.readFileSync(path.join(ROOT, "park-map.js"), "utf8"));
  if (builtIn) {
    var keys = builtIn[1].match(/^\s*"([a-z]+)":/gm).map(function (key) { return key.replace(/[\s":]/g, ""); });
    keys.forEach(function (key) { assert.ok(key in park, "/parks.json parks have " + key); });
  }
});

// ---------------------------------------------------------------- server.js

async function harness(t) {
  var h = await support.createHarness();
  t.after(function () { return h.close(); });
  h.parksFile = path.join(h.directory, "parks.json");
  h.post = function (pathname, form, headers) {
    return h.session().then(function (session) {
      return h.request("POST", pathname, {
        headers: Object.assign({ Cookie: session.cookie, "Content-Type": "application/x-www-form-urlencoded", Origin: h.origin }, headers),
        body: encode(Object.assign({ csrfToken: session.csrfToken }, form))
      });
    });
  };
  h.seedParks = function (rows) {
    fs.writeFileSync(h.parksFile, JSON.stringify(rows.map(function (row, index) {
      return Object.assign({ id: index + 1, seed_key: null, city: "San Jose", park_location_id: "LOC-" + (index + 1),
        park_name: "Park " + String(index + 1).padStart(3, "0"), park_category: "Neighborhood Park", address: (index + 1) + " Main St",
        latitude: 37.3, longitude: -121.9, status: "Open", published: true }, row);
    })));
  };
  h.parks = function () { return JSON.parse(fs.readFileSync(h.parksFile, "utf8")); };
  return h;
}

test("server.js: /parks.json is empty without parks, then lists only published ones, cached 5 minutes", async function (t) {
  var h = await harness(t);
  var empty = await h.request("GET", "/parks.json");
  assert.equal(empty.status, 200);
  assert.deepEqual(JSON.parse(empty.body), []);
  h.seedParks([{ park_name: "Shown Park", has_dog_park: true }, { park_name: "Hidden Park", published: false }]);
  var response = await h.request("GET", "/parks.json");
  assert.equal(response.headers["cache-control"], "public, max-age=300");
  assert.match(response.headers["content-type"], /^application\/json/);
  var list = JSON.parse(response.body);
  assert.deepEqual(list.map(function (park) { return park.name; }), ["Shown Park"]);
  assert.deepEqual(list[0].amenities, ["Dog Park"]);
  var script = await h.request("GET", "/park-data.js");
  assert.equal(script.status, 200);
  assert.match(script.headers["content-type"], /javascript/);
});

test("server.js: /admin/parks needs the sign-in", async function (t) {
  var h = await harness(t);
  for (var pathname of ["/admin/parks", "/admin/parks/new", "/admin/parks/1/edit", "/admin/parks/1/delete"]) {
    assert.equal((await h.request("GET", pathname)).status, 401, pathname);
  }
  var post = await h.request("POST", "/admin/parks", {
    headers: { "Content-Type": "application/x-www-form-urlencoded", Origin: h.origin }, body: encode(parkForm())
  });
  assert.equal(post.status, 401);
});

test("server.js: list with search, filters and 25 per page", async function (t) {
  var h = await harness(t);
  var rows = [];
  for (var index = 0; index < 60; index++) rows.push({});
  rows.push({ park_name: "Zeta Lake Park", city: "Oakland", status: "Closed", published: false, park_location_id: "OAK-77" });
  h.seedParks(rows);
  var first = await h.adminGet("/admin/parks");
  assert.equal(first.status, 200);
  assert.equal((first.body.match(/<tr><td>/g) || []).length, 25);
  assert.match(first.body, /Page 1 of 3 · 61 parks/);
  assert.equal(first.headers["cache-control"], "no-store");
  assert.match(first.headers["content-security-policy"], /default-src 'none'/);
  var third = await h.adminGet("/admin/parks?page=3");
  assert.equal((third.body.match(/<tr><td>/g) || []).length, 11);
  var search = await h.adminGet("/admin/parks?q=zeta");
  assert.match(search.body, /1 parks/);
  assert.match(search.body, /Zeta Lake Park/);
  assert.match((await h.adminGet("/admin/parks?q=OAK-77")).body, /Zeta Lake Park/);
  assert.match((await h.adminGet("/admin/parks?q=61")).body, /Zeta Lake Park/, "search by id");
  assert.match((await h.adminGet("/admin/parks?q=61+Main")).body, /Zeta Lake Park|Park 061/, "search by address");
  assert.match((await h.adminGet("/admin/parks?city=Oakland")).body, /Page 1 of 1 · 1 parks/);
  assert.match((await h.adminGet("/admin/parks?status=Closed")).body, /1 parks/);
  assert.match((await h.adminGet("/admin/parks?published=no")).body, /1 parks/);
  assert.match((await h.adminGet("/admin/parks?published=yes")).body, /60 parks/);
  var escaped = await h.adminGet("/admin/parks?q=%3Cscript%3E");
  assert.doesNotMatch(escaped.body, /<script>/);
});

test("server.js: add, edit, publish toggle, delete with a confirm step", async function (t) {
  var h = await harness(t);
  var form = await h.adminGet("/admin/parks/new");
  assert.equal(form.status, 200);
  assert.match(form.body, /<legend>Basics<\/legend>/);
  assert.match(form.body, /<legend>BBQ Grill<\/legend>/);
  assert.match(form.body, /name="has_bbq_grill" value="unknown"[^>]* checked/);

  var invalid = await h.post("/admin/parks", parkForm({ latitude: "123", park_page_url: "javascript:x" }));
  assert.equal(invalid.status, 400);
  assert.match(invalid.body, /Latitude must be a number between -90 and 90/);
  assert.match(invalid.body, /Park page URL must be a web address/);
  assert.match(invalid.body, /value="Test Meadow Park"/, "the form keeps what was typed");
  assert.ok(!fs.existsSync(h.parksFile), "nothing saved");

  var created = await h.post("/admin/parks", parkForm());
  assert.equal(created.status, 303);
  assert.equal(created.headers.location, "/admin/parks/1/edit?notice=created");
  var saved = h.parks()[0];
  assert.equal(saved.park_name, "Test Meadow Park");
  assert.equal(saved.has_bbq_grill, true);
  assert.equal(saved.seed_key, null);

  var edit = await h.adminGet("/admin/parks/1/edit");
  assert.match(edit.body, /name="has_bbq_grill" value="yes"[^>]* checked/);
  assert.match(edit.body, /name="has_dog_park" value="no"[^>]* checked/);
  var updated = await h.post("/admin/parks/1", parkForm({ park_name: "Renamed Park", has_dog_park: "yes" }));
  assert.equal(updated.status, 303);
  assert.equal(h.parks()[0].park_name, "Renamed Park");
  assert.equal(h.parks()[0].has_dog_park, true);
  assert.equal((await h.post("/admin/parks/99", parkForm())).status, 404);

  var hidden = await h.post("/admin/parks/1/publish", { published: "no", return: "/admin/parks?city=San+Jose" });
  assert.equal(hidden.status, 303);
  assert.equal(hidden.headers.location, "/admin/parks?city=San+Jose&notice=unpublished");
  assert.equal(h.parks()[0].published, false);
  assert.deepEqual(JSON.parse((await h.request("GET", "/parks.json")).body), []);
  var shown = await h.post("/admin/parks/1/publish", { published: "yes", return: "https://evil.example/" });
  assert.equal(shown.headers.location, "/admin/parks?notice=published", "only an admin address to go back to");
  assert.equal(h.parks()[0].published, true);

  var confirm = await h.adminGet("/admin/parks/1/delete");
  assert.match(confirm.body, /Delete <strong>Renamed Park<\/strong>/);
  var withoutConfirm = await h.post("/admin/parks/1/delete", {});
  assert.equal(withoutConfirm.status, 303);
  assert.equal(withoutConfirm.headers.location, "/admin/parks/1/delete");
  assert.equal(h.parks().length, 1, "not deleted without the confirm step");
  var deleted = await h.post("/admin/parks/1/delete", { confirm: "yes" });
  assert.equal(deleted.headers.location, "/admin/parks?notice=deleted");
  assert.equal(h.parks().length, 0);
  assert.equal((await h.adminGet("/admin/parks/1/edit")).status, 404);
});

test("server.js: every park change needs the CSRF token and this site's origin", async function (t) {
  var h = await harness(t);
  h.seedParks([{ park_name: "Guarded Park" }]);
  var writes = [["/admin/parks", parkForm()], ["/admin/parks/1", parkForm({ park_name: "Changed" })],
    ["/admin/parks/1/publish", { published: "no" }], ["/admin/parks/1/delete", { confirm: "yes" }]];
  for (var write of writes) {
    var wrongToken = await h.post(write[0], Object.assign({}, write[1], { csrfToken: "0".repeat(64) }));
    assert.equal(wrongToken.status, 403, write[0] + " with a wrong token");
    var noToken = await h.session().then(function (session) {
      return h.request("POST", write[0], {
        headers: { Cookie: session.cookie, "Content-Type": "application/x-www-form-urlencoded", Origin: h.origin },
        body: encode(write[1])
      });
    });
    assert.equal(noToken.status, 403, write[0] + " without a token");
    var foreign = await h.post(write[0], write[1], { Origin: "https://evil.example" });
    assert.equal(foreign.status, 403, write[0] + " from another site");
    var json = await h.post(write[0], write[1], { "Content-Type": "application/json" });
    assert.equal(json.status, 403, write[0] + " not as a form");
  }
  assert.deepEqual(h.parks().map(function (row) { return [row.park_name, row.published]; }), [["Guarded Park", true]]);
});

// ---------------------------------------------------------------- Vercel

var SECRET = "sb_secret_parks_" + crypto.randomBytes(6).toString("hex");
var ORIGIN = "https://parks.example.test";

function env(url, overrides) {
  return Object.assign({
    RESEND_API_KEY: "re_test", RESEND_FROM_EMAIL: "parks@example.test", PARK_REVIEW_EMAIL: "review@example.test",
    PARK_ADMIN_PASSWORD: "parks-test-password", SUPABASE_URL: url, SUPABASE_SECRET_KEY: SECRET
  }, overrides);
}

function call(handlers, method, pathname, options) {
  options = options || {};
  var request = new Request(ORIGIN + pathname, {
    method: method, headers: Object.assign({ "x-forwarded-for": "203.0.113.20" }, options.headers), body: options.body
  });
  return handlers[method](request).then(async function (response) {
    return { status: response.status, headers: response.headers, body: await response.text() };
  });
}

async function vercelSignIn(handlers) {
  var form = await call(handlers, "GET", "/api/park?route=admin/login");
  var token = /name="csrfToken" value="([a-f0-9]{64})"/.exec(form.body)[1];
  var csrfCookie = form.headers.getSetCookie().find(function (c) { return c.indexOf("park_login_csrf=") === 0; }).split(";")[0];
  var signedIn = await call(handlers, "POST", "/api/park?route=admin/login", {
    headers: { Cookie: csrfCookie, "Content-Type": "application/x-www-form-urlencoded", Origin: ORIGIN },
    body: "csrfToken=" + token + "&passkey=parks-test-password"
  });
  var cookie = signedIn.headers.getSetCookie().find(function (c) { return c.indexOf("park_admin_session=") === 0; }).split(";")[0];
  var page = await call(handlers, "GET", "/api/park?route=admin/parks", { headers: { Cookie: cookie } });
  return { cookie: cookie, csrfToken: /name="csrfToken" value="([a-f0-9]{64})"/.exec(page.body)[1] };
}

test("Vercel: /parks.json reads every published park from Supabase, past the 1000-row page", async function (t) {
  var db = await fake.createFakeSupabase(SECRET);
  t.after(function () { return db.close(); });
  for (var index = 0; index < 1135; index++) {
    db.tables.parks.push({ id: index + 1, city: index % 2 ? "Oakland" : "San Jose", park_name: "Park " + index,
      park_category: "Neighborhood Park", address: "", latitude: 37.5, longitude: -122, published: true, has_restroom: index === 0 });
  }
  db.tables.parks.push({ id: 5000, city: "Berkeley", park_name: "Closed Park", park_category: "x", latitude: 37.8, longitude: -122.3, published: false });
  // Only Supabase is set: the park list works, the admin still says what is missing.
  var handlers = vercelApp.createVercelHandlers({ SUPABASE_URL: db.url, SUPABASE_SECRET_KEY: SECRET });
  var response = await call(handlers, "GET", "/api/park?route=parks.json");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "public, max-age=300");
  var list = JSON.parse(response.body);
  assert.equal(list.length, 1135);
  assert.ok(!list.some(function (park) { return park.name === "Closed Park"; }));
  assert.deepEqual(list.find(function (park) { return park.name === "Park 0"; }).amenities, ["Restroom"]);
  assert.equal(list.find(function (park) { return park.city === "Oakland"; }).region, "East Bay");
  assert.equal((await call(handlers, "GET", "/api/park?route=admin/parks")).status, 503);
});

test("Vercel: /parks.json answers 200 and [] without Supabase or when it is down, so the map keeps its built-in parks", async function (t) {
  var handlers = vercelApp.createVercelHandlers({});
  var response = await call(handlers, "GET", "/api/park?route=parks.json");
  assert.equal(response.status, 200);
  assert.equal(response.body, "[]");
  assert.equal(response.headers.get("cache-control"), "no-store");
  // Supabase set but unreachable (the fake is closed): same answer, never a 502.
  var db = await fake.createFakeSupabase(SECRET);
  var url = db.url;
  await db.close();
  var down = vercelApp.createVercelHandlers({ SUPABASE_URL: url, SUPABASE_SECRET_KEY: SECRET });
  var failed = await call(down, "GET", "/api/park?route=parks.json");
  assert.equal(failed.status, 200);
  assert.equal(failed.body, "[]");
  assert.equal(failed.headers.get("cache-control"), "no-store");
  var config = JSON.parse(fs.readFileSync(path.join(ROOT, "vercel.json"), "utf8"));
  assert.ok(config.rewrites.some(function (rule) {
    return rule.source === "/parks.json" && rule.destination === "/api/park?route=parks.json";
  }));
});

test("Vercel: the park editor writes to Supabase (add, search, edit, hide, delete) and checks CSRF", async function (t) {
  var db = await fake.createFakeSupabase(SECRET);
  t.after(function () { return db.close(); });
  var handlers = vercelApp.createVercelHandlers(env(db.url), { sendEmail: support.createMailStub().send });
  var session = await vercelSignIn(handlers);
  function post(pathname, form, token) {
    return call(handlers, "POST", "/api/park?route=" + pathname.slice(1), {
      headers: { Cookie: session.cookie, "Content-Type": "application/x-www-form-urlencoded", Origin: ORIGIN },
      body: encode(Object.assign({ csrfToken: token === undefined ? session.csrfToken : token }, form))
    });
  }
  assert.equal((await post("/admin/parks", parkForm(), "0".repeat(64))).status, 403);
  assert.equal(db.tables.parks.length, 0);
  var created = await post("/admin/parks", parkForm({ park_name: "Supa Park" }));
  assert.equal(created.status, 303);
  var id = db.tables.parks[0].id;
  assert.equal(created.headers.get("location"), "/admin/parks/" + id + "/edit?notice=created");
  assert.equal(db.tables.parks[0].has_bbq_grill, true);

  var list = await call(handlers, "GET", "/api/park?route=admin/parks&q=supa", { headers: { Cookie: session.cookie } });
  assert.match(list.body, /Supa Park/);
  assert.match(list.body, /Page 1 of 1 · 1 parks/);
  var none = await call(handlers, "GET", "/api/park?route=admin/parks&q=" + encodeURIComponent("x),id.gt.0,(y"), { headers: { Cookie: session.cookie } });
  assert.match(none.body, /No parks match/, "search text cannot add filters");

  assert.equal((await post("/admin/parks/" + id, parkForm({ park_name: "Supa Park 2" }))).status, 303);
  assert.equal(db.tables.parks[0].park_name, "Supa Park 2");
  assert.equal((await post("/admin/parks/" + id + "/publish", { published: "no" }, "")).status, 403);
  assert.equal((await post("/admin/parks/" + id + "/publish", { published: "no" })).status, 303);
  assert.equal(db.tables.parks[0].published, false);
  assert.equal((await post("/admin/parks/" + id + "/delete", { confirm: "yes" }, "0".repeat(64))).status, 403);
  assert.equal((await post("/admin/parks/" + id + "/delete", { confirm: "yes" })).status, 303);
  assert.equal(db.tables.parks.length, 0);
  db.requests.forEach(function (request) {
    assert.equal(request.headers.apikey, SECRET);
    assert.equal(request.headers.authorization, undefined);
  });
});

// ---------------------------------------------------------------- park-data.js

function runParkData(fetchImpl, dataLoad) {
  var appended = [];
  var context = {
    window: {},
    document: {
      currentScript: { getAttribute: function (name) { return name === "data-load" ? dataLoad || null : null; } },
      createElement: function () { return {}; },
      body: { appendChild: function (element) { appended.push(element.src); } }
    },
    fetch: fetchImpl,
    AbortController: AbortController,
    setTimeout: setTimeout,
    clearTimeout: clearTimeout,
    Promise: Promise,
    isFinite: isFinite
  };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, "park-data.js"), "utf8"), context);
  return context.window.bayAreaParkData.then(function (list) {
    return { list: list, window: context.window, appended: appended };
  });
}

test("park-data.js: uses /parks.json when it answers with parks, else leaves the built-in list", async function () {
  var good = [{ name: "A", city: "Oakland", lat: 37.8, lng: -122.2, amenities: [] }];
  var ok = await runParkData(function () { return Promise.resolve({ ok: true, json: function () { return Promise.resolve(good); } }); }, "park-map.js");
  assert.deepEqual(ok.list, good);
  assert.deepEqual(ok.window.bayAreaParkList, good);
  assert.deepEqual(ok.appended, ["park-map.js"], "then loads the map");

  var cases = [
    function () { return Promise.reject(new Error("offline")); },
    function () { return Promise.resolve({ ok: false, json: function () { return Promise.resolve({}); } }); },
    function () { return Promise.resolve({ ok: true, json: function () { return Promise.resolve([]); } }); },
    function () { return Promise.resolve({ ok: true, json: function () { return Promise.reject(new SyntaxError("html")); } }); },
    function () { return Promise.resolve({ ok: true, json: function () { return Promise.resolve([{ name: "No coordinates" }]); } }); }
  ];
  for (var fetchImpl of cases) {
    var result = await runParkData(fetchImpl, "park-map.js");
    assert.equal(result.list, null);
    assert.deepEqual(result.appended, ["park-map.js"], "the map still loads");
  }
  var foreign = await runParkData(cases[0], "https://evil.example/x.js");
  assert.deepEqual(foreign.appended, [], "only a local script name");
});
