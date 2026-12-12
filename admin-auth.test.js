"use strict";

var assert = require("assert");
var http = require("http");
var querystring = require("querystring");
var backend = require("./server");
var authModule = require("./admin-auth");

var userId = "22222222-2222-4222-8222-222222222222";
var allowlistEnabled = false;
var calls = [];

function fakeSupabase(endpoint, options, callback) {
  calls.push({
    endpoint: endpoint,
    key: options.apiKey,
    accessToken: options.accessToken,
    authorizationToken: options.authorizationToken
  });
  if (endpoint === "/auth/v1/token?grant_type=password") {
    if (options.body.email !== "admin@example.com" || options.body.password !== "valid-password") {
      callback(null, 400, { error: "invalid_grant" });
      return;
    }
    callback(null, 200, {
      access_token: "access-token",
      refresh_token: "refresh-token",
      user: { id: userId, app_metadata: { role: "admin" } }
    });
    return;
  }
  if (endpoint === "/auth/v1/token?grant_type=refresh_token") {
    callback(null, 200, {
      access_token: "refreshed-access-token",
      refresh_token: "rotated-refresh-token",
      user: { id: userId }
    });
    return;
  }
  if (endpoint === "/auth/v1/user") {
    if (options.accessToken === "expired-access-token") {
      callback(null, 401, { message: "expired" });
      return;
    }
    callback(null, 200, { id: userId, app_metadata: { role: "admin" } });
    return;
  }
  if (endpoint === "/rest/v1/admin_users?select=user_id&user_id=eq." + userId) {
    callback(null, 200, allowlistEnabled ? [{ user_id: userId }] : []);
    return;
  }
  callback(new Error("Unexpected Supabase request: " + endpoint));
}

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

function requestWithCookie(cookie, method) {
  return {
    headers: { cookie: cookie || "" },
    method: method || "GET",
    socket: { remoteAddress: "127.0.0.1" },
    resume: function () { this.resumed = true; }
  };
}

function findCookie(response, name) {
  return findSetCookie(response, name).split(";")[0];
}

function findSetCookie(response, name) {
  var cookies = response.headers["Set-Cookie"];
  if (!Array.isArray(cookies)) cookies = [cookies || ""];
  return cookies.find(function (value) {
    return value.indexOf(name + "=") === 0;
  }) || "";
}

function assertMiddleware(auth, methodName, request, expectedStatus, expectedResult) {
  return new Promise(function (resolve, reject) {
    var response = mockResponse();
    auth[methodName](request, response, function (error, result) {
      try {
        assert.ifError(error);
        expectedResult(result);
        resolve();
      } catch (assertionError) {
        reject(assertionError);
      }
    });
    if (expectedStatus !== null) {
      try {
        assert.strictEqual(response.statusCode, expectedStatus);
        resolve();
      } catch (assertionError) {
        reject(assertionError);
      }
    }
  });
}

function httpRequest(port, pathname, method, headers, body) {
  return new Promise(function (resolve, reject) {
    var request = http.request({
      host: "127.0.0.1",
      port: port,
      path: pathname,
      method: method || "GET",
      headers: headers || {}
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
  var cookies = response.headers["set-cookie"] || [];
  if (!Array.isArray(cookies)) cookies = [cookies];
  var cookie = cookies.find(function (value) {
    return value.indexOf(name + "=") === 0;
  });
  return cookie ? cookie.split(";")[0] : "";
}

var config = {
  supabaseUrl: "https://example.supabase.co",
  supabaseAnonKey: "test-anon-key",
  supabaseServiceRoleKey: "test-server-only-key",
  cookieSecure: false
};
var auth = authModule.createAdminAuth(config, fakeSupabase);
var csrfResponse = mockResponse();
var loginCsrf = auth.createLoginCsrf(csrfResponse);
var loginCookie = findCookie(csrfResponse, "park_login_csrf");
var loginRequest = requestWithCookie(loginCookie, "POST");
var loginResponse = mockResponse();
var loggedInCookie = "";

assert.strictEqual(auth.isValidLoginCsrf(loginRequest, loginCsrf), true);
assert.strictEqual(auth.isValidLoginCsrf(loginRequest, "0".repeat(64)), false);

var loginPromise = new Promise(function (resolve, reject) {
  auth.login(loginRequest, loginResponse, {
    email: "admin@example.com",
    password: "valid-password",
    csrfToken: loginCsrf
  }, function (error, authenticated) {
    if (error) {
      reject(new Error("Expected successful test login, got " + error));
      return;
    }
    resolve(authenticated);
  });
});

var noCookieResponse = mockResponse();
auth.requireAuth(requestWithCookie("", "GET"), noCookieResponse, function () {
  assert.fail("Unauthenticated request must not pass requireAuth.");
});
assert.strictEqual(noCookieResponse.statusCode, 401);

loginPromise.then(function () {
  loggedInCookie = findCookie(loginResponse, "park_admin_session");
  assert(loggedInCookie.indexOf("park_admin_session=") === 0);

  var authenticatedRequest = requestWithCookie(loggedInCookie, "GET");
  return assertMiddleware(auth, "requireAuth", authenticatedRequest, null, function (result) {
    assert.strictEqual(result.user.id, userId);
  }).then(function () {
    var directSessionId = loggedInCookie.split("=")[1];
    assert(directSessionId.length === 64);
    return new Promise(function (resolve, reject) {
      var response = mockResponse();
      auth.requireAdmin(authenticatedRequest, response, function (error, result) {
        if (error) {
          reject(error);
          return;
        }
        assert.strictEqual(result.user.id, userId);
        reject(new Error("Allowlist-denied account must not pass requireAdmin."));
      });
      setTimeout(function () {
        try {
          assert.strictEqual(response.statusCode, 403);
          resolve();
        } catch (error) {
          reject(error);
        }
      }, 0);
    });
  });
}).then(function () {
  allowlistEnabled = true;
  var authenticatedRequest = requestWithCookie(loggedInCookie, "GET");
  return new Promise(function (resolve, reject) {
    var response = mockResponse();
    auth.requireAdmin(authenticatedRequest, response, function (error, result) {
      if (error) {
        reject(error);
        return;
      }
      assert.strictEqual(result.user.id, userId);
      assert.strictEqual(auth.checkCsrf(result.session, result.session.csrfToken), true);
      assert.strictEqual(auth.checkCsrf(result.session, "0".repeat(64)), false);
      result.session.accessToken = "expired-access-token";
      auth.requireAuth(authenticatedRequest, mockResponse(), function (refreshError, refreshed) {
        if (refreshError) {
          reject(refreshError);
          return;
        }
        assert.strictEqual(refreshed.session.accessToken, "refreshed-access-token");
        assert.strictEqual(refreshed.session.refreshToken, "rotated-refresh-token");
        var logoutResponse = mockResponse();
        auth.logout(logoutResponse, refreshed.session);
        assert(findCookie(logoutResponse, "park_admin_session").indexOf("park_admin_session=") === 0);
        var afterLogoutResponse = mockResponse();
        auth.requireAuth(requestWithCookie(loggedInCookie, "GET"), afterLogoutResponse, function () {
          assert.fail("A logged-out session must not pass requireAuth.");
        });
        assert.strictEqual(afterLogoutResponse.statusCode, 401);
        resolve();
      });
    });
  });
}).then(function () {
  assert(calls.some(function (call) {
    return call.endpoint.indexOf("/rest/v1/admin_users?") === 0
      && call.key === config.supabaseServiceRoleKey
      && call.authorizationToken === config.supabaseServiceRoleKey;
  }));
  assert(calls.some(function (call) {
    return call.endpoint === "/auth/v1/user" && call.key === config.supabaseAnonKey;
  }));
  assert.strictEqual(authModule.isSameOrigin({
    headers: { origin: "https://parks.example.com", host: "parks.example.com" }
  }, true), true);
  assert.strictEqual(authModule.isSameOrigin({
    headers: { origin: "https://evil.example", host: "parks.example.com" }
  }, true), false);
  var secureCookieResponse = mockResponse();
  var secureAuth = authModule.createAdminAuth({
    supabaseUrl: config.supabaseUrl,
    supabaseAnonKey: config.supabaseAnonKey,
    supabaseServiceRoleKey: config.supabaseServiceRoleKey,
    cookieSecure: true
  }, fakeSupabase);
  secureAuth.createLoginCsrf(secureCookieResponse);
  var secureCsrfCookie = findSetCookie(secureCookieResponse, "park_login_csrf");
  assert(secureCsrfCookie.indexOf("HttpOnly") !== -1);
  assert(secureCsrfCookie.indexOf("SameSite=Strict") !== -1);
  assert(secureCsrfCookie.indexOf("Secure") !== -1);

  var rateLimitAuth = authModule.createAdminAuth(config, fakeSupabase);
  var rateLimitCsrfResponse = mockResponse();
  var rateLimitCsrf = rateLimitAuth.createLoginCsrf(rateLimitCsrfResponse);
  var rateLimitRequest = requestWithCookie(findCookie(rateLimitCsrfResponse, "park_login_csrf"), "POST");
  var rateLimitChain = Promise.resolve();
  for (var attempt = 0; attempt < 6; attempt += 1) {
    (function (attemptNumber) {
      rateLimitChain = rateLimitChain.then(function () {
        return new Promise(function (resolve) {
          rateLimitAuth.login(rateLimitRequest, mockResponse(), {
            email: "wrong@example.com",
            password: "wrong-password",
            csrfToken: rateLimitCsrf
          }, function (error) {
            assert.strictEqual(error, attemptNumber < 5 ? 401 : 429);
            resolve();
          });
        });
      });
    }(attempt));
  }

  return rateLimitChain;
}).then(function () {
  var server = backend.createServer({
    config: config,
    supabaseRequest: fakeSupabase,
    readApplications: function () { return []; }
  });
  server.listen(0, "127.0.0.1", function () {
    var port = server.address().port;
    var origin = "http://127.0.0.1:" + port;
    allowlistEnabled = false;
    httpRequest(port, "/admin/login").then(function (loginPage) {
      assert.strictEqual(loginPage.statusCode, 200);
      assert(String(loginPage.headers["content-type"]).indexOf("text/html") === 0);
      assert(loginPage.body.includes('action="/admin/login"'));
      var csrfMatch = /name="csrfToken" value="([a-f0-9]{64})"/.exec(loginPage.body);
      assert(csrfMatch);
      var csrfCookie = getHttpCookie(loginPage, "park_login_csrf");
      assert(csrfCookie);
      return httpRequest(port, "/admin", "GET", {});
    }).then(function (unauthenticatedPage) {
      assert.strictEqual(unauthenticatedPage.statusCode, 401);
      return httpRequest(port, "/admin/applications/0123456789abcdef0123456789abcdef/decision",
        "POST", { "Content-Type": "text/plain" }, "decision=approved");
    }).then(function (unauthenticatedDecision) {
      assert.strictEqual(unauthenticatedDecision.statusCode, 401);
      return httpRequest(port, "/admin/register", "GET", {});
    }).then(function (registrationPage) {
      assert.strictEqual(registrationPage.statusCode, 404);
      return httpRequest(port, "/admin/login");
    }).then(function (loginPage) {
      var csrfMatch = /name="csrfToken" value="([a-f0-9]{64})"/.exec(loginPage.body);
      var csrfCookie = getHttpCookie(loginPage, "park_login_csrf");
      var form = querystring.stringify({
        email: "admin@example.com",
        password: "valid-password",
        csrfToken: csrfMatch[1]
      });
      return httpRequest(port, "/admin/login", "POST", {
        Origin: origin,
        Cookie: csrfCookie,
        "Content-Type": "application/x-www-form-urlencoded",
        "Content-Length": Buffer.byteLength(form)
      }, form);
    }).then(function (loginResponse) {
      assert.strictEqual(loginResponse.statusCode, 303);
      var sessionCookie = getHttpCookie(loginResponse, "park_admin_session");
      assert(sessionCookie);
      return httpRequest(port, "/admin", "GET", { Cookie: sessionCookie }).then(function (deniedPage) {
        assert.strictEqual(deniedPage.statusCode, 403);
        allowlistEnabled = true;
        return httpRequest(port, "/admin", "GET", { Cookie: sessionCookie }).then(function (adminPage) {
          assert.strictEqual(adminPage.statusCode, 200);
          assert(adminPage.body.includes('action="/admin/logout"'));
          var csrfMatch = /name="csrfToken" value="([a-f0-9]{64})"/.exec(adminPage.body);
          assert(csrfMatch);
          var logoutForm = querystring.stringify({ csrfToken: csrfMatch[1] });
          return httpRequest(port, "/admin/logout", "POST", {
            Origin: origin,
            Cookie: sessionCookie,
            "Content-Type": "application/x-www-form-urlencoded",
            "Content-Length": Buffer.byteLength(logoutForm)
          }, logoutForm).then(function (logoutResponse) {
            assert.strictEqual(logoutResponse.statusCode, 303);
            return httpRequest(port, "/admin", "GET", { Cookie: sessionCookie });
          }).then(function (afterLogout) {
            assert.strictEqual(afterLogout.statusCode, 401);
          });
        });
      });
    }).then(function () {
      console.log("Administrator authentication checks passed.");
      server.close();
    }).catch(function (error) {
      console.error(error);
      server.close();
      process.exitCode = 1;
    });
  });
}).catch(function (error) {
  console.error(error);
  process.exitCode = 1;
});
