"use strict";

var crypto = require("crypto");

var SESSION_COOKIE = "park_admin_session";
var LOGIN_CSRF_COOKIE = "park_login_csrf";
var SESSION_TTL_MS = 8 * 60 * 60 * 1000;
var LOGIN_CSRF_TTL_MS = 10 * 60;
var LOGIN_WINDOW_MS = 15 * 60 * 1000;
var LOGIN_LIMIT = 5;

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

// The administrator signs in with one passkey (config.adminPasskey, from PARK_ADMIN_PASSWORD).
// addressOf(request) says who is asking; the server passes the proxy-aware one, so
// behind a host's proxy each visitor has their own sign-in limit.
function createAdminAuth(config, addressOf) {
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
    // A browser opening /admin while signed out gets a page with a link to sign in;
    // scripts and other clients keep the plain text answer. Both are 401.
    if (request.method === "GET" && /text\/html/.test(request.headers.accept || "")) {
      response.writeHead(401, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
      });
      response.end('<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Sign in required | Bay Area Parks</title>'
        + '<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f5f5ef;color:#183228;font-family:"Segoe UI",Arial,sans-serif}main{max-width:420px;margin:24px;padding:28px;border:1px solid #dfe8dc;border-radius:16px;background:#fff;text-align:center}h1{margin:0 0 8px;font-size:1.4rem}p{margin:0 0 20px;color:#56645b}a{display:inline-flex;align-items:center;min-height:44px;padding:0 20px;border-radius:10px;background:#1b4a37;color:#fff;font-weight:700;text-decoration:none}a:focus-visible{outline:2px solid #1b4a37;outline-offset:3px}</style></head>'
        + '<body><main><h1>Sign in required</h1><p>Authentication required. Sign in to review park suggestions.</p><a href="/admin/login">Sign in</a></main></body></html>');
      return;
    }
    writeAuthError(response, 401, "Authentication required. Sign in at /admin/login.");
  }

  // The session itself is the proof: it exists only after the right passkey was given.
  function requireAuth(request, response, callback) {
    var session = readSession(request);
    if (!session) {
      rejectSession(request, response, null);
      return;
    }
    callback(null, { session: session });
  }

  // One passkey, one administrator: every signed-in session is the administrator's.
  var requireAdmin = requireAuth;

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
    if (typeof credentials.passkey !== "string" || !credentials.passkey
      || credentials.passkey.length > 1024) {
      callback(400);
      return;
    }
    // A missing passkey setting never lets anyone in (startup refuses it too).
    if (typeof config.adminPasskey !== "string" || !config.adminPasskey) {
      callback(503);
      return;
    }
    if (!safeEqual(credentials.passkey, config.adminPasskey)) {
      callback(401);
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
      csrfToken: crypto.randomBytes(32).toString("hex"),
      expiresAt: Date.now() + SESSION_TTL_MS
    };
    sessions.set(sessionId, session);
    loginAttempts.delete(addressOf(request));
    setCookie(response, SESSION_COOKIE, sessionId, "/admin", Math.floor(SESSION_TTL_MS / 1000), true);
    deleteCookie(response, LOGIN_CSRF_COOKIE, "/admin/login", true);
    callback(null, { session: session });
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
