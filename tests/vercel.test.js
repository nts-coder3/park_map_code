"use strict";

// The site on Vercel: the Function's handlers (api/park.js -> vercel-app.js) called
// directly with Web Requests, Supabase played by a local fake (tests/fake-supabase.js),
// mail by a stub. No network and no real keys: every setting here is made up.

var test = require("node:test");
var assert = require("node:assert/strict");
var crypto = require("node:crypto");
var fs = require("node:fs");
var path = require("node:path");
var authModule = require("../admin-auth");
var supabase = require("../supabase-store");
var vercelApp = require("../vercel-app");
var support = require("./support");
var fake = require("./fake-supabase");

var ROOT = path.join(__dirname, "..");
var ORIGIN = "https://parks.example.test";
var SECRET = "sb_secret_test_" + crypto.randomBytes(8).toString("hex");

function env(fakeUrl, overrides) {
  return Object.assign({
    RESEND_API_KEY: "re_test_not_a_key",
    RESEND_FROM_EMAIL: "parks@example.test",
    PARK_REVIEW_EMAIL: "review@example.test",
    PARK_ADMIN_PASSWORD: "test-password-" + crypto.randomBytes(8).toString("hex"),
    SUPABASE_URL: fakeUrl,
    SUPABASE_SECRET_KEY: SECRET,
    PARK_PUBLIC_URL: ORIGIN
  }, overrides);
}

// One "Function instance": the exports of api/park.js for these settings.
function instance(settings, mail) {
  return vercelApp.createVercelHandlers(settings, { sendEmail: (mail || support.createMailStub()).send });
}

function call(handlers, method, pathname, options) {
  options = options || {};
  var headers = Object.assign({ "x-forwarded-for": options.ip || "203.0.113.7" }, options.headers);
  var request = new Request(ORIGIN + pathname, { method: method, headers: headers, body: options.body });
  return handlers[method](request).then(async function (response) {
    var raw = Buffer.from(await response.arrayBuffer());
    return { status: response.status, headers: response.headers, raw: raw, body: raw.toString("utf8") };
  });
}

function cookieOf(response, name) {
  var found = response.headers.getSetCookie().find(function (value) { return value.indexOf(name + "=") === 0; });
  return found ? found.split(";")[0] : "";
}

// The rewritten address Vercel calls the Function with (see vercel.json).
function routed(pathname) {
  var parts = pathname.split("?");
  return "/api/park?route=" + parts[0].replace(/^\//, "") + (parts[1] ? "&" + parts[1] : "");
}

async function login(handlers, password, ip) {
  var form = await call(handlers, "GET", routed("/admin/login"), { ip: ip });
  var token = /name="csrfToken" value="([a-f0-9]{64})"/.exec(form.body)[1];
  return call(handlers, "POST", routed("/admin/login"), {
    ip: ip,
    headers: {
      Cookie: cookieOf(form, "park_login_csrf"),
      "Content-Type": "application/x-www-form-urlencoded",
      Origin: ORIGIN
    },
    body: "csrfToken=" + token + "&passkey=" + encodeURIComponent(password)
  });
}

async function setup(t, overrides) {
  var db = await fake.createFakeSupabase(SECRET);
  t.after(function () { return db.close(); });
  var settings = env(db.url, overrides);
  var mail = support.createMailStub();
  return { db: db, settings: settings, mail: mail, handlers: instance(settings, mail) };
}

// ---------------------------------------------------------------- vercel.json

test("vercel.json rewrites the dynamic addresses to the Function and keeps the security headers", function () {
  var config = JSON.parse(fs.readFileSync(path.join(ROOT, "vercel.json"), "utf8"));
  var rewrites = {};
  config.rewrites.forEach(function (rule) { rewrites[rule.source] = rule.destination; });
  assert.equal(rewrites["/admin"], "/api/park?route=admin");
  assert.equal(rewrites["/admin/:path*"], "/api/park?route=admin/:path*");
  assert.equal(rewrites["/api/applications"], "/api/park?route=api/applications");
  assert.equal(rewrites["/site-status.js"], "/api/park?route=site-status.js");
  assert.ok(fs.existsSync(path.join(ROOT, "api", "park.js")));

  function headersFor(pathname) {
    var found = {};
    config.headers.forEach(function (rule) {
      if (new RegExp("^" + rule.source + "$").test(pathname)) {
        rule.headers.forEach(function (header) { found[header.key] = (found[header.key] || []).concat(header.value); });
      }
    });
    return found;
  }
  ["/admin", "/admin/login", "/admin/logout", "/admin/applications/" + "a".repeat(32) + "/decision"].forEach(function (pathname) {
    var headers = headersFor(pathname);
    assert.deepEqual(headers["Cache-Control"], ["no-store"], pathname);
    assert.deepEqual(headers["Referrer-Policy"], ["same-origin"], pathname);
    assert.match(headers["Content-Security-Policy"][0], /default-src 'none'.*frame-ancestors 'none'/, pathname);
    assert.deepEqual(headers["X-Frame-Options"], ["DENY"], pathname);
  });
  var photo = headersFor("/admin/applications/" + "a".repeat(32) + "/photos/0");
  assert.deepEqual(photo["Content-Security-Policy"], ["default-src 'none'; sandbox"]);
  assert.deepEqual(photo["Referrer-Policy"], ["same-origin"]);
});

test(".vercelignore keeps the static site-status.js (and local data) out of the deployment", function () {
  var ignore = fs.readFileSync(path.join(ROOT, ".vercelignore"), "utf8").split(/\r?\n/);
  ["/site-status.js", "/data", "/.env"].forEach(function (entry) { assert.ok(ignore.includes(entry), entry); });
  ["/api", "/park-app.js", "/vercel-app.js", "/admin-auth.js", "/supabase-store.js"].forEach(function (entry) {
    assert.ok(!ignore.includes(entry), entry);
  });
  // The local-only server files are not uploaded (not downloadable from the live site)...
  ["/server.js", "/file-store.js"].forEach(function (entry) { assert.ok(ignore.includes(entry), entry); });
  // ...and nothing the Function loads is left out.
  var seen = {};
  (function walk(file) {
    if (seen[file]) return;
    seen[file] = true;
    var source = fs.readFileSync(file, "utf8");
    var found = source.match(/require\("\.\.?\/[^"]+"\)/g) || [];
    found.forEach(function (call) {
      var target = path.resolve(path.dirname(file), call.slice(9, -2));
      if (!/\.js$/.test(target)) target += ".js";
      walk(target);
    });
  })(path.join(ROOT, "api", "park.js"));
  Object.keys(seen).forEach(function (file) {
    var entry = "/" + path.relative(ROOT, file).split(path.sep).join("/");
    assert.ok(!ignore.includes(entry), entry + " is loaded by api/park.js");
  });
  assert.ok(seen[path.join(ROOT, "parks.js")], "the walk follows park-app.js to parks.js");
});

// ---------------------------------------------------------------- settings

test("site-status.js says open only when every required setting is there; /admin names the missing ones", async function (t) {
  var context = await setup(t);
  var open = await call(context.handlers, "GET", routed("/site-status.js"));
  assert.equal(open.status, 200);
  assert.match(open.body, /dataset\.applications = "open";/);
  assert.match(open.body, /dataset\.photoLimitMb = "3";/);

  var settings = env(context.db.url);
  delete settings.PARK_REVIEW_EMAIL;
  settings.SUPABASE_SECRET_KEY = "";
  var closed = instance(settings);
  var status = await call(closed, "GET", routed("/site-status.js"));
  assert.match(status.body, /dataset\.applications = "closed";/);
  assert.doesNotMatch(status.body, /photoLimitMb/);

  var admin = await call(closed, "GET", routed("/admin/login"));
  assert.equal(admin.status, 503);
  assert.match(admin.body, /PARK_REVIEW_EMAIL, SUPABASE_SECRET_KEY/);
  assert.ok(!admin.body.includes(settings.PARK_ADMIN_PASSWORD));
  var form = await call(closed, "POST", routed("/api/applications"), {
    headers: { "Content-Type": "application/json" }, body: JSON.stringify(support.validBody())
  });
  assert.equal(form.status, 503);
  assert.equal(context.db.requests.length, 0, "nothing reached Supabase");

  assert.deepEqual(vercelApp.missingSettings({}), [
    "RESEND_API_KEY", "RESEND_FROM_EMAIL", "PARK_REVIEW_EMAIL", "PARK_ADMIN_PASSWORD", "SUPABASE_URL", "SUPABASE_SECRET_KEY"
  ]);
  assert.ok(!vercelApp.missingSettings(env("https://abc.supabase.co")).length, "the publishable key is not needed");
  assert.deepEqual(vercelApp.missingSettings(env("http://abc.supabase.co")), ["SUPABASE_URL"]);
});

test("the Function only answers its own addresses, never a file of the project", async function (t) {
  var context = await setup(t);
  for (var pathname of ["/api/park?route=server.js", "/api/park?route=.env", "/api/park?route=index.html", "/api/park", "/server.js"]) {
    var response = await call(context.handlers, "GET", pathname);
    assert.equal(response.status, 404, pathname);
    assert.ok(!response.body.includes("createServer"), pathname);
  }
  assert.equal(vercelApp.originalUrl(new URL("https://x.test/api/park?route=admin&page=2")), "/admin?page=2");
  assert.equal(vercelApp.originalUrl(new URL("https://x.test/admin/login")), "/admin/login");
});

// ---------------------------------------------------------------- the whole flow

test("submit with a photo, sign in, see it in /admin, view the photo, approve: all through the Function and Supabase", async function (t) {
  var context = await setup(t);
  var photo = support.jpegBase64(2048);
  var submitted = await call(context.handlers, "POST", routed("/api/applications"), {
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(support.validBody({ parkName: "Vercel Park", images: [{ name: "view.jpg", type: "image/jpeg", data: photo }] }))
  });
  assert.equal(submitted.status, 201, submitted.body);
  var id = JSON.parse(submitted.body).id;

  var row = context.db.tables.applications[0];
  assert.equal(row.id, id);
  assert.equal(row.park_name, "Vercel Park");
  assert.equal(row.notification_status, "sent");
  assert.deepEqual(row.images, [{ name: "view.jpg", type: "image/jpeg", size: 2048, file: "0-view.jpg" }]);
  assert.ok(context.db.objects.has("application-photos/" + id + "/0-view.jpg"));
  assert.equal(context.mail.sentTo("review@example.test").length, 1);
  assert.equal(context.db.tables.application_submit_attempts.length, 1);
  context.db.requests.forEach(function (request) {
    assert.equal(request.headers.apikey, SECRET);
    assert.equal(request.headers.authorization, undefined);
  });

  var signedOut = await call(context.handlers, "GET", routed("/admin"), { headers: { Accept: "text/html" } });
  assert.equal(signedOut.status, 401);

  var signedIn = await login(context.handlers, context.settings.PARK_ADMIN_PASSWORD);
  assert.equal(signedIn.status, 303);
  var setCookie = signedIn.headers.getSetCookie().find(function (value) { return value.indexOf("park_admin_session=") === 0; });
  assert.match(setCookie, /^park_admin_session=[a-f0-9]{32}\.\d{13}\.[a-f0-9]{64}; Path=\/admin; Max-Age=28800; SameSite=Strict; HttpOnly; Secure$/);
  var cookie = setCookie.split(";")[0];

  // A second instance (no shared memory) accepts the same cookie.
  var other = instance(context.settings, context.mail);
  var page = await call(other, "GET", routed("/admin"), { headers: { Cookie: cookie } });
  assert.equal(page.status, 200);
  assert.match(page.body, /Vercel Park/);
  assert.equal(page.headers.get("cache-control"), "no-store");
  assert.match(page.headers.get("content-security-policy"), /default-src 'none'/);
  var csrfToken = /name="csrfToken" value="([a-f0-9]{64})"/.exec(page.body)[1];

  var image = await call(other, "GET", routed("/admin/applications/" + id + "/photos/0"), { headers: { Cookie: cookie } });
  assert.equal(image.status, 200);
  assert.equal(image.headers.get("content-type"), "image/jpeg");
  assert.equal(image.raw.toString("base64"), photo);
  var noPhoto = await call(other, "GET", routed("/admin/applications/" + id + "/photos/3"), { headers: { Cookie: cookie } });
  assert.equal(noPhoto.status, 404);
  var anonymousPhoto = await call(other, "GET", routed("/admin/applications/" + id + "/photos/0"));
  assert.equal(anonymousPhoto.status, 401);

  var decide = function (handlers, token) {
    return call(handlers, "POST", routed("/admin/applications/" + id + "/decision"), {
      headers: { Cookie: cookie, "Content-Type": "application/x-www-form-urlencoded", Origin: ORIGIN },
      body: "decision=approved&csrfToken=" + token
    });
  };
  assert.equal((await decide(context.handlers, "0".repeat(64))).status, 403, "a wrong CSRF token is refused");
  var approved = await decide(context.handlers, csrfToken);
  assert.equal(approved.status, 303);
  assert.equal(context.db.tables.applications[0].status, "approved");
  assert.ok(context.db.tables.applications[0].decided_at);
  assert.equal(context.mail.sentTo("neighbor@example.test").length, 1);
  var again = await decide(other, csrfToken);
  assert.equal(again.status, 409, "decided once, also from another instance");
  assert.equal(context.mail.sentTo("neighbor@example.test").length, 1);

  var listed = await call(context.handlers, "GET", routed("/admin"), { headers: { Cookie: cookie } });
  assert.match(listed.body, /Decision: Approved/);

  var logout = await call(context.handlers, "POST", routed("/admin/logout"), {
    headers: { Cookie: cookie, "Content-Type": "application/x-www-form-urlencoded", Origin: ORIGIN },
    body: "csrfToken=" + csrfToken
  });
  assert.equal(logout.status, 303);
  assert.match(logout.headers.getSetCookie().join("\n"), /park_admin_session=; Path=\/admin; Max-Age=0/);
});

test("a failed decision email opens the application again (Supabase store)", async function (t) {
  var context = await setup(t);
  await call(context.handlers, "POST", routed("/api/applications"), {
    headers: { "Content-Type": "application/json" }, body: JSON.stringify(support.validBody())
  });
  var id = context.db.tables.applications[0].id;
  var cookie = cookieOf(await login(context.handlers, context.settings.PARK_ADMIN_PASSWORD), "park_admin_session");
  var page = await call(context.handlers, "GET", routed("/admin"), { headers: { Cookie: cookie } });
  var csrfToken = /name="csrfToken" value="([a-f0-9]{64})"/.exec(page.body)[1];
  context.mail.mode = "fail";
  var response = await call(context.handlers, "POST", routed("/admin/applications/" + id + "/decision"), {
    headers: { Cookie: cookie, "Content-Type": "application/x-www-form-urlencoded", Origin: ORIGIN, Accept: "text/html" },
    body: "decision=rejected&csrfToken=" + csrfToken
  });
  assert.equal(response.status, 502);
  assert.equal(context.db.tables.applications[0].status, "pending");
  assert.equal(context.db.tables.applications[0].decided_at, null);
});

test("a photo upload that fails leaves no record and no stray photos", async function (t) {
  var context = await setup(t);
  var store = supabase.createSupabaseStore(supabase.createSupabaseClient(context.db.url, SECRET));
  var application = require("../park-app").validateApplication(support.validBody({
    images: [{ name: "a.jpg", type: "image/jpeg", data: support.jpegBase64(100) }, { name: "b.jpg", type: "image/jpeg", data: support.jpegBase64(100) }]
  }));
  context.db.objects.set("application-photos/" + application.id + "/1-b.jpg", { type: "image/jpeg", bytes: Buffer.alloc(1) });
  await assert.rejects(store.add(application), /answered 409/);
  assert.equal(context.db.tables.applications.length, 0);
  assert.ok(!context.db.objects.has("application-photos/" + application.id + "/0-a.jpg"));
});

// ---------------------------------------------------------------- limits

test("5 sign-in tries per visitor per 15 minutes, counted in Supabase across instances, then 429", async function (t) {
  var context = await setup(t);
  for (var index = 0; index < 5; index++) {
    var handlers = instance(context.settings); // a fresh instance each time
    var wrong = await login(handlers, "not-the-password", "198.51.100.4");
    assert.equal(wrong.status, 401, "try " + (index + 1));
  }
  var blocked = await login(instance(context.settings), context.settings.PARK_ADMIN_PASSWORD, "198.51.100.4");
  assert.equal(blocked.status, 429);
  assert.equal(cookieOf(blocked, "park_admin_session"), "");
  var otherVisitor = await login(instance(context.settings), context.settings.PARK_ADMIN_PASSWORD, "198.51.100.5");
  assert.equal(otherVisitor.status, 303);
  // only a keyed hash of the address is stored
  context.db.tables.admin_login_attempts.forEach(function (row) {
    assert.match(row.visitor, /^[a-f0-9]{64}$/);
    assert.ok(!JSON.stringify(row).includes("198.51.100"));
  });
  // the blocked try is not counted, and a successful sign-in clears that visitor's count
  assert.equal(context.db.tables.admin_login_attempts.length, 5);
});

test("the form allows 5 accepted suggestions per visitor in the window, counted in Supabase", async function (t) {
  var context = await setup(t);
  for (var index = 0; index < 5; index++) {
    var response = await call(instance(context.settings, context.mail), "POST", routed("/api/applications"), {
      ip: "192.0.2.9", headers: { "Content-Type": "application/json" }, body: JSON.stringify(support.validBody())
    });
    assert.equal(response.status, 201);
  }
  var sixth = await call(instance(context.settings, context.mail), "POST", routed("/api/applications"), {
    ip: "192.0.2.9", headers: { "Content-Type": "application/json" }, body: JSON.stringify(support.validBody())
  });
  assert.equal(sixth.status, 429);
  assert.equal(context.db.tables.applications.length, 5);
});

test("when Supabase is down the sign-in fails closed (503), never lets anyone in", async function (t) {
  var context = await setup(t, { SUPABASE_URL: "http://127.0.0.1:9" });
  var response = await login(context.handlers, context.settings.PARK_ADMIN_PASSWORD);
  assert.equal(response.status, 503);
  assert.equal(cookieOf(response, "park_admin_session"), "");
});

// ---------------------------------------------------------------- signed cookie

function signedAuth(config) {
  return authModule.createSignedAdminAuth(config);
}

function mockResponse() {
  return {
    headers: {},
    setHeader: function (name, value) { this.headers[name] = value; },
    writeHead: function (statusCode) { this.statusCode = statusCode; },
    end: function (body) { this.body = body; }
  };
}

function signIn(auth) {
  var form = mockResponse();
  var token = auth.createLoginCsrf(form);
  var csrfCookie = [].concat(form.headers["Set-Cookie"])[0].split(";")[0];
  var request = { headers: { cookie: csrfCookie }, method: "POST", socket: { remoteAddress: "127.0.0.1" } };
  var response = mockResponse();
  return new Promise(function (resolve) {
    auth.login(request, response, { passkey: auth.__password, csrfToken: token }, function (error) {
      assert.equal(error, null);
      var session = [].concat(response.headers["Set-Cookie"]).find(function (value) { return value.indexOf("park_admin_session=") === 0; });
      resolve(session.split(";")[0]);
    });
  });
}

function passes(auth, cookie) {
  var result = null;
  auth.requireAdmin({ headers: { cookie: cookie, accept: "" }, method: "GET", resume: function () {} }, mockResponse(), function (error, value) {
    result = value;
  });
  return result;
}

test("signed session cookie: accepted as issued; refused when tampered, expired or after a password change", async function () {
  var config = { adminPasskey: "first-password", sessionSecret: "server-secret", cookieSecure: true };
  var auth = signedAuth(config);
  auth.__password = "first-password";
  var cookie = await signIn(auth);
  var parts = /^park_admin_session=([a-f0-9]{32})\.(\d{13})\.([a-f0-9]{64})$/.exec(cookie);
  assert.ok(parts, cookie);

  var session = passes(auth, cookie);
  assert.ok(session, "the issued cookie passes");
  assert.equal(auth.checkCsrf(session.session, session.session.csrfToken), true);
  assert.equal(auth.checkCsrf(session.session, "0".repeat(64)), false);
  assert.ok(passes(signedAuth(config), cookie), "another instance with the same settings accepts it");

  function flip(hex) { return (hex[0] === "a" ? "b" : "a") + hex.slice(1); }
  assert.equal(passes(auth, "park_admin_session=" + flip(parts[1]) + "." + parts[2] + "." + parts[3]), null, "other nonce");
  assert.equal(passes(auth, "park_admin_session=" + parts[1] + "." + (Number(parts[2]) + 1000) + "." + parts[3]), null, "longer expiry");
  assert.equal(passes(auth, "park_admin_session=" + parts[1] + "." + parts[2] + "." + flip(parts[3])), null, "other signature");
  assert.equal(passes(auth, "park_admin_session=" + "0".repeat(64)), null, "an old-style id");

  var realNow = Date.now;
  try {
    Date.now = function () { return realNow() + authModule.SESSION_TTL_MS + 1000; };
    assert.equal(passes(auth, cookie), null, "expired after 8 hours");
  } finally {
    Date.now = realNow;
  }

  config.adminPasskey = "second-password";
  assert.equal(passes(auth, cookie), null, "a new password signs everyone out");
  config.adminPasskey = "first-password";
  config.sessionSecret = "rotated-secret";
  assert.equal(passes(auth, cookie), null, "a new server secret does too");
  config.sessionSecret = "server-secret";
  assert.ok(passes(auth, cookie));
  config.adminPasskey = "";
  assert.equal(passes(auth, cookie), null, "no password set: nobody is signed in");
});
