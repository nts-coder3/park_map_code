"use strict";

// The administrator signs in with one passkey (PARK_ADMIN_PASSWORD). These checks cover the
// auth module on its own and the sign-in form end to end through the real server.

var test = require("node:test");
var assert = require("assert");
var http = require("http");
var querystring = require("querystring");
var os = require("os");
var path = require("path");
var backend = require("./server");
var authModule = require("./admin-auth");

var PASSKEY = "test-passkey-0123456789-abcdef";

function mockResponse() {
  return {
    headers: {},
    setHeader: function (name, value) { this.headers[name] = value; },
    writeHead: function (statusCode, headers) {
      this.statusCode = statusCode;
      Object.keys(headers || {}).forEach((name) => { this.headers[name] = headers[name]; });
    },
    end: function (body) { this.body = body; }
  };
}

function requestWithCookie(cookie, method, address) {
  return {
    headers: { cookie: cookie || "" },
    method: method || "GET",
    socket: { remoteAddress: address || "127.0.0.1" },
    resume: function () { this.resumed = true; }
  };
}

function findSetCookie(response, name) {
  var cookies = response.headers["Set-Cookie"];
  if (!Array.isArray(cookies)) cookies = [cookies || ""];
  return cookies.find(function (value) { return value.indexOf(name + "=") === 0; }) || "";
}

function findCookie(response, name) {
  return findSetCookie(response, name).split(";")[0];
}

// One sign-in attempt through the module: a fresh login form, then the passkey.
function attempt(auth, passkey, address) {
  var formResponse = mockResponse();
  var csrfToken = auth.createLoginCsrf(formResponse);
  var request = requestWithCookie(findCookie(formResponse, "park_login_csrf"), "POST", address);
  var response = mockResponse();
  return new Promise(function (resolve) {
    auth.login(request, response, { passkey: passkey, csrfToken: csrfToken }, function (error, result) {
      resolve({ error: error, result: result, response: response });
    });
  });
}

function httpRequest(port, pathname, method, headers, body) {
  return new Promise(function (resolve, reject) {
    var request = http.request({
      host: "127.0.0.1", port: port, path: pathname, method: method || "GET", headers: headers || {}
    }, function (response) {
      var content = "";
      response.setEncoding("utf8");
      response.on("data", function (chunk) { content += chunk; });
      response.on("end", function () {
        resolve({ statusCode: response.statusCode, headers: response.headers, body: content });
      });
    });
    request.on("error", reject);
    request.end(body);
  });
}

function getHttpCookie(response, name) {
  var cookies = [].concat(response.headers["set-cookie"] || []);
  var cookie = cookies.find(function (value) { return value.indexOf(name + "=") === 0; });
  return cookie ? cookie.split(";")[0] : "";
}

var config = { adminPasskey: PASSKEY, cookieSecure: false };

test("the right passkey creates a session that passes requireAdmin; sign-out ends it", async function () {
  var auth = authModule.createAdminAuth(config);
  var noCookie = mockResponse();
  auth.requireAuth(requestWithCookie("", "GET"), noCookie, function () {
    assert.fail("Unauthenticated request must not pass requireAuth.");
  });
  assert.strictEqual(noCookie.statusCode, 401);

  var signedIn = await attempt(auth, PASSKEY);
  assert.strictEqual(signedIn.error, null);
  var sessionSetCookie = findSetCookie(signedIn.response, "park_admin_session");
  assert.match(sessionSetCookie, /^park_admin_session=[a-f0-9]{64}; Path=\/admin; Max-Age=28800; SameSite=Strict; HttpOnly$/);
  var cookie = sessionSetCookie.split(";")[0];

  var passed = null;
  auth.requireAdmin(requestWithCookie(cookie, "GET"), mockResponse(), function (error, result) {
    assert.ifError(error);
    passed = result;
  });
  assert.ok(passed, "requireAdmin passes a signed-in session");
  assert.strictEqual(auth.checkCsrf(passed.session, passed.session.csrfToken), true);
  assert.strictEqual(auth.checkCsrf(passed.session, "0".repeat(64)), false);

  auth.logout(mockResponse(), passed.session);
  var afterLogout = mockResponse();
  auth.requireAuth(requestWithCookie(cookie, "GET"), afterLogout, function () {
    assert.fail("A logged-out session must not pass requireAuth.");
  });
  assert.strictEqual(afterLogout.statusCode, 401);
});

test("a wrong, empty or overlong passkey is refused; a bad CSRF token too", async function () {
  var auth = authModule.createAdminAuth(config);
  assert.strictEqual((await attempt(auth, PASSKEY + "x", "10.0.0.1")).error, 401);
  assert.strictEqual((await attempt(auth, PASSKEY.slice(0, -1), "10.0.0.2")).error, 401);
  assert.strictEqual((await attempt(auth, "", "10.0.0.3")).error, 400);
  assert.strictEqual((await attempt(auth, "a".repeat(1025), "10.0.0.4")).error, 400);

  var formResponse = mockResponse();
  auth.createLoginCsrf(formResponse);
  var request = requestWithCookie(findCookie(formResponse, "park_login_csrf"), "POST", "10.0.0.5");
  assert.strictEqual(auth.isValidLoginCsrf(request, "0".repeat(64)), false);
  await new Promise(function (resolve) {
    auth.login(request, mockResponse(), { passkey: PASSKEY, csrfToken: "0".repeat(64) }, function (error) {
      assert.strictEqual(error, 403);
      resolve();
    });
  });
});

test("a missing or empty PARK_ADMIN_PASSWORD setting lets nobody in; a short one works", async function () {
  var unset = authModule.createAdminAuth({ cookieSecure: false });
  assert.strictEqual((await attempt(unset, "anything-at-all-123456")).error, 503);
  var empty = authModule.createAdminAuth({ adminPasskey: "", cookieSecure: false });
  assert.strictEqual((await attempt(empty, "x")).error, 503);
  var short = authModule.createAdminAuth({ adminPasskey: "park", cookieSecure: false });
  assert.strictEqual((await attempt(short, "par")).error, 401);
  assert.strictEqual((await attempt(short, "park")).error, null);
});

test("5 tries per visitor, then 429 even for the right passkey", async function () {
  var auth = authModule.createAdminAuth(config);
  for (var i = 0; i < 5; i += 1) {
    assert.strictEqual((await attempt(auth, "wrong-passkey-wrong-passkey")).error, 401);
  }
  assert.strictEqual((await attempt(auth, PASSKEY)).error, 429);
  assert.strictEqual((await attempt(auth, PASSKEY, "192.0.2.9")).error, null);
});

test("cookies are Secure unless turned off, and isSameOrigin checks the origin", function () {
  var secureAuth = authModule.createAdminAuth({ adminPasskey: PASSKEY, cookieSecure: true });
  var response = mockResponse();
  secureAuth.createLoginCsrf(response);
  var csrfCookie = findSetCookie(response, "park_login_csrf");
  assert(csrfCookie.indexOf("HttpOnly") !== -1);
  assert(csrfCookie.indexOf("SameSite=Strict") !== -1);
  assert(csrfCookie.indexOf("Secure") !== -1);
  assert.strictEqual(authModule.isSameOrigin({
    headers: { origin: "https://parks.example.com", host: "parks.example.com" }
  }, true), true);
  assert.strictEqual(authModule.isSameOrigin({
    headers: { origin: "https://evil.example", host: "parks.example.com" }
  }, true), false);
});

test("requireConfiguration names PARK_ADMIN_PASSWORD when it is missing or empty, and no longer needs Supabase", function () {
  var settings = {
    apiKey: "re_test", from: "parks@example.com", reviewEmail: "review@example.com",
    adminPasskey: PASSKEY, publicUrl: "", trustProxy: 0
  };
  assert.doesNotThrow(function () { backend.requireConfiguration(settings); });
  assert.throws(function () {
    backend.requireConfiguration(Object.assign({}, settings, { adminPasskey: undefined }));
  }, /PARK_ADMIN_PASSWORD/);
  assert.throws(function () {
    backend.requireConfiguration(Object.assign({}, settings, { adminPasskey: "" }));
  }, /PARK_ADMIN_PASSWORD/);
  // no minimum length
  assert.doesNotThrow(function () {
    backend.requireConfiguration(Object.assign({}, settings, { adminPasskey: "a" }));
  });
});

test("the sign-in form end to end: one passkey field, wrong refused, right signs in, sign-out works", async function (t) {
  var server = backend.createServer({ config: config, applicationsFile: path.join(os.tmpdir(), "park-admin-test-" + process.pid, "applications.json") });
  await new Promise(function (resolve) { server.listen(0, "127.0.0.1", resolve); });
  t.after(function () { server.close(); });
  var port = server.address().port;
  var origin = "http://127.0.0.1:" + port;

  async function postLogin(passkey) {
    var page = await httpRequest(port, "/admin/login");
    var csrf = /name="csrfToken" value="([a-f0-9]{64})"/.exec(page.body)[1];
    var form = querystring.stringify({ passkey: passkey, csrfToken: csrf });
    return httpRequest(port, "/admin/login", "POST", {
      Origin: origin,
      Cookie: getHttpCookie(page, "park_login_csrf"),
      "Content-Type": "application/x-www-form-urlencoded",
      "Content-Length": Buffer.byteLength(form)
    }, form);
  }

  var loginPage = await httpRequest(port, "/admin/login");
  assert.strictEqual(loginPage.statusCode, 200);
  assert.match(loginPage.body, /<label for="passkey">Passkey<\/label><input id="passkey" name="passkey" type="password" autocomplete="current-password"/);
  assert.doesNotMatch(loginPage.body, /name="email"|name="password"/);
  assert(!loginPage.body.includes(PASSKEY), "the passkey never appears in a page");

  assert.strictEqual((await httpRequest(port, "/admin")).statusCode, 401);
  assert.strictEqual((await httpRequest(port, "/admin/applications/0123456789abcdef0123456789abcdef/decision",
    "POST", { "Content-Type": "text/plain" }, "decision=approved")).statusCode, 401);
  assert.strictEqual((await httpRequest(port, "/admin/register")).statusCode, 404);

  var wrong = await postLogin("not-the-passkey-at-all");
  assert.strictEqual(wrong.statusCode, 401);
  assert.match(wrong.body, /The passkey was not accepted\./);
  assert(!getHttpCookie(wrong, "park_admin_session"));

  var right = await postLogin(PASSKEY);
  assert.strictEqual(right.statusCode, 303);
  assert.strictEqual(right.headers.location, "/admin");
  var sessionCookie = getHttpCookie(right, "park_admin_session");
  assert(sessionCookie);

  var adminPage = await httpRequest(port, "/admin", "GET", { Cookie: sessionCookie });
  assert.strictEqual(adminPage.statusCode, 200);
  assert(adminPage.body.includes('action="/admin/logout"'));
  var csrf = /name="csrfToken" value="([a-f0-9]{64})"/.exec(adminPage.body)[1];
  var logoutForm = querystring.stringify({ csrfToken: csrf });
  var logout = await httpRequest(port, "/admin/logout", "POST", {
    Origin: origin,
    Cookie: sessionCookie,
    "Content-Type": "application/x-www-form-urlencoded",
    "Content-Length": Buffer.byteLength(logoutForm)
  }, logoutForm);
  assert.strictEqual(logout.statusCode, 303);
  assert.strictEqual((await httpRequest(port, "/admin", "GET", { Cookie: sessionCookie })).statusCode, 401);
});
