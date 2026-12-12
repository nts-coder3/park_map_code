"use strict";

var crypto = require("crypto");
var https = require("https");

var SESSION_COOKIE = "park_admin_session";
var LOGIN_CSRF_COOKIE = "park_login_csrf";
var SESSION_TTL_MS = 8 * 60 * 60 * 1000;
var LOGIN_CSRF_TTL_MS = 10 * 60;
var LOGIN_WINDOW_MS = 15 * 60 * 1000;
var LOGIN_LIMIT = 5;
var UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function safeEqual(left, right) {
  var leftHash = crypto.createHash("sha256").update(String(left || "")).digest();
  var rightHash = crypto.createHash("sha256").update(String(right || "")).digest();
  return crypto.timingSafeEqual(leftHash, rightHash);
}

function parseCookies(header) {
  var cookies = {};
  String(header || "").split(";").forEach(function (part) {
    var separator = part.indexOf("=");
    if (separator < 0) return;
    var name = part.slice(0, separator).trim();
    if (!name) return;
    cookies[name] = part.slice(separator + 1).trim();
  });
  return cookies;
}

// addressOf(request) says who is asking; the server passes the proxy-aware one, so
// behind a host's proxy each visitor has their own sign-in limit.
function createAdminAuth(config, requestOverride, addressOf) {
  addressOf = addressOf || function (request) { return request.socket.remoteAddress || "unknown"; };
  var sessions = new Map();
  var loginAttempts = new Map();
  var cookieSecure = config.cookieSecure !== false;

  function setCookie(response, name, value, path, maxAge, httpOnly) {
    var cookie = name + "=" + value + "; Path=" + path + "; Max-Age=" + maxAge
      + "; SameSite=Strict" + (httpOnly ? "; HttpOnly" : "")
      + (cookieSecure ? "; Secure" : "");
    var existing = response.getHeader
      ? response.getHeader("Set-Cookie")
      : response.headers && response.headers["Set-Cookie"];
    if (existing) {
      var cookies = Array.isArray(existing) ? existing.slice() : [existing];
      cookies.push(cookie);
      response.setHeader("Set-Cookie", cookies);
    } else {
      response.setHeader("Set-Cookie", cookie);
    }
  }

  function deleteCookie(response, name, path, httpOnly) {
    setCookie(response, name, "", path, 0, httpOnly);
  }

  function writeAuthError(response, statusCode, message) {
    response.writeHead(statusCode, {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store"
    });
    response.end(message);
  }

  function requestSupabase(endpoint, options, callback) {
    if (requestOverride) {
      requestOverride(endpoint, options, callback);
      return;
    }

    var parsed = new URL(config.supabaseUrl.replace(/\/+$/, "") + endpoint);
    // The publishable and secret keys (sb_publishable_..., sb_secret_...) are not JWTs:
    // they go only in the apikey header. Authorization: Bearer carries nothing but a
    // signed-in user's access token.
    var headers = {
      "apikey": options.apiKey,
      "Accept": "application/json"
    };
    if (options.accessToken) headers.Authorization = "Bearer " + options.accessToken;
    var body = options.body ? Buffer.from(JSON.stringify(options.body)) : null;
    if (body) {
      headers["Content-Type"] = "application/json";
      headers["Content-Length"] = body.length;
    }

    var completed = false;
    function finish(error, statusCode, responseBody) {
      if (completed) return;
      completed = true;
      callback(error, statusCode, responseBody);
    }

    var request = https.request({
      hostname: parsed.hostname,
      port: parsed.port || 443,
      path: parsed.pathname + parsed.search,
      method: options.method || "GET",
      headers: headers
    }, function (response) {
      var chunks = [];
      var bytesRead = 0;
      response.on("data", function (chunk) {
        bytesRead += chunk.length;
        if (bytesRead > 1024 * 1024) {
          finish(new Error("Supabase response exceeded the size limit."));
          response.destroy();
          return;
        }
        chunks.push(chunk);
      });
      response.on("end", function () {
        var text = Buffer.concat(chunks).toString("utf8");
        var responseBody = null;
        if (text) {
          try {
            responseBody = JSON.parse(text);
          } catch (error) {
            finish(new Error("Supabase returned an invalid response."));
            return;
          }
        }
        finish(null, response.statusCode, responseBody);
      });
      response.on("error", function () {
        finish(new Error("Could not read the Supabase response."));
      });
    });

    request.setTimeout(15000, function () {
      request.abort();
    });
    request.on("error", function () {
      finish(new Error("Could not connect to Supabase."));
    });
    request.end(body || undefined);
  }

  function readSession(request) {
    var sessionId = parseCookies(request.headers.cookie)[SESSION_COOKIE];
    if (!/^[a-f0-9]{64}$/i.test(sessionId || "")) return null;
    var session = sessions.get(sessionId);
    if (!session) return null;
    if (session.expiresAt <= Date.now()) {
      sessions.delete(sessionId);
      return null;
    }
    session.id = sessionId;
    return session;
  }

  function rejectSession(request, response, session) {
    if (session && session.id) sessions.delete(session.id);
    deleteCookie(response, SESSION_COOKIE, "/admin", true);
    if (request.method !== "GET" && request.method !== "HEAD") request.resume();
    writeAuthError(response, 401, "Authentication required. Sign in at /admin/login.");
  }

  function getCurrentUser(session, callback) {
    requestSupabase("/auth/v1/user", {
      method: "GET",
      apiKey: config.supabasePublishableKey,
      accessToken: session.accessToken
    }, function (error, statusCode, user) {
      if (error) {
        callback(503);
        return;
      }
      if (statusCode === 200 && user && user.id === session.userId) {
        callback(null, user);
        return;
      }
      if (statusCode !== 401 && statusCode !== 403) {
        callback(503);
        return;
      }
      refreshSession(session, callback);
    });
  }

  function refreshSession(session, callback) {
    if (session.refreshCallbacks) {
      session.refreshCallbacks.push(callback);
      return;
    }
    session.refreshCallbacks = [callback];

    function finishRefresh(error, user) {
      var callbacks = session.refreshCallbacks || [];
      delete session.refreshCallbacks;
      callbacks.forEach(function (pendingCallback) {
        pendingCallback(error, user);
      });
    }

    if (!session.refreshToken) {
      finishRefresh(401);
      return;
    }
    requestSupabase("/auth/v1/token?grant_type=refresh_token", {
      method: "POST",
      apiKey: config.supabasePublishableKey,
      body: { refresh_token: session.refreshToken }
    }, function (error, statusCode, data) {
      if (error) {
        finishRefresh(503);
        return;
      }
      if (statusCode !== 200 || !data || !data.access_token || !data.refresh_token
        || !data.user || data.user.id !== session.userId) {
        finishRefresh(statusCode >= 500 ? 503 : 401);
        return;
      }
      session.accessToken = data.access_token;
      session.refreshToken = data.refresh_token;
      requestSupabase("/auth/v1/user", {
        method: "GET",
        apiKey: config.supabasePublishableKey,
        accessToken: session.accessToken
      }, function (verifyError, verifyStatus, user) {
        if (verifyError) {
          finishRefresh(503);
        } else if (verifyStatus === 200 && user && user.id === session.userId) {
          finishRefresh(null, user);
        } else {
          finishRefresh(verifyStatus >= 500 ? 503 : 401);
        }
      });
    });
  }

  function requireAuth(request, response, callback) {
    var session = readSession(request);
    if (!session) {
      rejectSession(request, response, null);
      return;
    }
    getCurrentUser(session, function (error, user) {
      if (error === 401) {
        rejectSession(request, response, session);
        return;
      }
      if (error) {
        if (request.method !== "GET" && request.method !== "HEAD") request.resume();
        writeAuthError(response, 503, "Authentication service is temporarily unavailable.");
        return;
      }
      callback(null, { user: user, session: session });
    });
  }

  function requireAdmin(request, response, callback) {
    requireAuth(request, response, function (error, authenticated) {
      if (error) return;
      requestSupabase("/rest/v1/admin_users?select=user_id&user_id=eq."
        + encodeURIComponent(authenticated.user.id), {
        method: "GET",
        apiKey: config.supabaseSecretKey
      }, function (lookupError, statusCode, rows) {
        if (lookupError || statusCode !== 200 || !Array.isArray(rows)) {
          if (request.method !== "GET" && request.method !== "HEAD") request.resume();
          writeAuthError(response, 503, "Administrator authorization is temporarily unavailable.");
          return;
        }
        var allowed = rows.some(function (row) {
          return row && row.user_id === authenticated.user.id;
        });
        if (!allowed) {
          if (request.method !== "GET" && request.method !== "HEAD") request.resume();
          writeAuthError(response, 403, "Administrator access is required.");
          return;
        }
        callback(null, authenticated);
      });
    });
  }

  function createLoginCsrf(response) {
    var token = crypto.randomBytes(32).toString("hex");
    setCookie(response, LOGIN_CSRF_COOKIE, token, "/admin/login", LOGIN_CSRF_TTL_MS, true);
    return token;
  }

  function isValidLoginCsrf(request, token) {
    var cookieToken = parseCookies(request.headers.cookie)[LOGIN_CSRF_COOKIE];
    return /^[a-f0-9]{64}$/i.test(token || "")
      && /^[a-f0-9]{64}$/i.test(cookieToken || "")
      && safeEqual(cookieToken, token);
  }

  function checkCsrf(session, token) {
    return /^[a-f0-9]{64}$/i.test(token || "") && safeEqual(session.csrfToken, token);
  }

  function withinLoginLimit(request) {
    var now = Date.now();
    var address = addressOf(request);
    if (loginAttempts.size >= 5000 && !loginAttempts.has(address)) {
      loginAttempts.forEach(function (timestamps, knownAddress) {
        if (!timestamps.some(function (timestamp) { return now - timestamp < LOGIN_WINDOW_MS; })) {
          loginAttempts.delete(knownAddress);
        }
      });
      if (loginAttempts.size >= 5000) return false;
    }
    var attempts = (loginAttempts.get(address) || []).filter(function (timestamp) {
      return now - timestamp < LOGIN_WINDOW_MS;
    });
    if (attempts.length >= LOGIN_LIMIT) {
      loginAttempts.set(address, attempts);
      return false;
    }
    attempts.push(now);
    loginAttempts.set(address, attempts);
    return true;
  }

  function login(request, response, credentials, callback) {
    if (!withinLoginLimit(request)) {
      callback(429);
      return;
    }
    if (!isValidLoginCsrf(request, credentials.csrfToken)) {
      callback(403);
      return;
    }
    if (typeof credentials.email !== "string" || credentials.email.length > 254
      || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(credentials.email)
      || typeof credentials.password !== "string" || !credentials.password
      || credentials.password.length > 1024) {
      callback(400);
      return;
    }

    requestSupabase("/auth/v1/token?grant_type=password", {
      method: "POST",
      apiKey: config.supabasePublishableKey,
      body: { email: credentials.email.trim(), password: credentials.password }
    }, function (error, statusCode, data) {
      if (error) {
        callback(503);
        return;
      }
      if (statusCode !== 200 || !data || !data.user || !UUID_PATTERN.test(data.user.id || "")
        || !data.access_token || !data.refresh_token) {
        callback(statusCode === 429 ? 429 : statusCode >= 500 ? 503 : 401);
        return;
      }
      if (sessions.size >= 5000) {
        sessions.forEach(function (session, id) {
          if (session.expiresAt <= Date.now()) sessions.delete(id);
        });
      }
      if (sessions.size >= 5000) {
        callback(503);
        return;
      }
      var sessionId = crypto.randomBytes(32).toString("hex");
      var session = {
        userId: data.user.id,
        accessToken: data.access_token,
        refreshToken: data.refresh_token,
        csrfToken: crypto.randomBytes(32).toString("hex"),
        expiresAt: Date.now() + SESSION_TTL_MS
      };
      sessions.set(sessionId, session);
      loginAttempts.delete(addressOf(request));
      setCookie(response, SESSION_COOKIE, sessionId, "/admin", Math.floor(SESSION_TTL_MS / 1000), true);
      deleteCookie(response, LOGIN_CSRF_COOKIE, "/admin/login", true);
      callback(null, { user: data.user, session: session });
    });
  }

  function logout(response, session) {
    if (session.id) sessions.delete(session.id);
    deleteCookie(response, SESSION_COOKIE, "/admin", true);
  }

  return {
    createLoginCsrf: createLoginCsrf,
    isValidLoginCsrf: isValidLoginCsrf,
    checkCsrf: checkCsrf,
    login: login,
    logout: logout,
    requireAuth: requireAuth,
    requireAdmin: requireAdmin
  };
}

module.exports = {
  createAdminAuth: createAdminAuth,
  // Whether a form post came from this site's own page. publicOrigin (optional) is the
  // site's configured public address.
  isSameOrigin: function (request, cookieSecure, publicOrigin) {
    var origin = request.headers.origin;
    // A page with "Referrer-Policy: no-referrer" posts with Origin: null, also from this
    // site. Sec-Fetch-Site is set by the browser itself and a page cannot change it; a
    // foreign null (sandboxed iframe, data: page) arrives as cross-site and is refused.
    if (origin === "null") return request.headers["sec-fetch-site"] === "same-origin";
    if (!origin || !request.headers.host) return false;
    if (publicOrigin && origin.toLowerCase() === publicOrigin) return true;
    var parsed;
    try {
      parsed = new URL(origin);
    } catch (error) {
      return false;
    }
    if (!parsed.hostname || !parsed.host || parsed.host.toLowerCase() !== request.headers.host.toLowerCase()) {
      return false;
    }
    // Secure cookies only exist on an HTTPS site, so an https:// origin on this host is
    // the site itself, also behind a proxy that ends HTTPS.
    if (cookieSecure !== false) return parsed.protocol === "https:";
    // Without them (local development) the scheme must be the one this server was reached by.
    var forwardedProto = String(request.headers["x-forwarded-proto"] || "").split(",")[0].trim().toLowerCase();
    var encrypted = Boolean(request.socket && request.socket.encrypted);
    return parsed.protocol === (encrypted || forwardedProto === "https" ? "https:" : "http:");
  }
};
