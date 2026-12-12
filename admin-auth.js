"use strict";

var crypto = require("crypto");

var SESSION_COOKIE = "park_admin_session";
var LOGIN_CSRF_COOKIE = "park_login_csrf";
var SESSION_TTL_MS = 8 * 60 * 60 * 1000;
var LOGIN_CSRF_TTL_MS = 10 * 60;
var LOGIN_WINDOW_MS = 15 * 60 * 1000;
var LOGIN_LIMIT = 5;
var SESSION_KEY_LABEL = "bay-area-parks admin session v1";
var SIGNED_OUT_PAGE = '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Sign in required | Bay Area Parks</title>'
  + '<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f5f5ef;color:#183228;font-family:"Segoe UI",Arial,sans-serif}main{max-width:420px;margin:24px;padding:28px;border:1px solid #dfe8dc;border-radius:16px;background:#fff;text-align:center}h1{margin:0 0 8px;font-size:1.4rem}p{margin:0 0 20px;color:#56645b}a{display:inline-flex;align-items:center;min-height:44px;padding:0 20px;border-radius:10px;background:#1b4a37;color:#fff;font-weight:700;text-decoration:none}a:focus-visible{outline:2px solid #1b4a37;outline-offset:3px}</style></head>'
  + '<body><main><h1>Sign in required</h1><p>Authentication required. Sign in to review park suggestions.</p><a href="/admin/login">Sign in</a></main></body></html>';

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

// What the two ways of keeping a session share: cookies, the signed-out page, the
// sign-in form's CSRF cookie, the sign-in steps. `sessions` says where a session lives:
//   read(request) -> session or null      create(response) -> session or null (full)
//   end(response, session)
// and `attempts` counts sign-in tries per visitor address (may answer with a Promise):
//   take(address) -> true while under the limit     clear(address)
function createAuth(config, addressOf, sessions, attempts) {
  addressOf = addressOf || function (request) { return request.socket.remoteAddress || "unknown"; };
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

  function rejectSession(request, response, session) {
    if (session) sessions.end(response, session);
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
      response.end(SIGNED_OUT_PAGE);
      return;
    }
    writeAuthError(response, 401, "Authentication required. Sign in at /admin/login.");
  }

  // The session itself is the proof: it exists only after the right passkey was given.
  function requireAuth(request, response, callback) {
    var session = sessions.read(request, cookieValue(request, SESSION_COOKIE));
    if (!session) {
      rejectSession(request, response, null);
      return;
    }
    callback(null, { session: session });
  }

  function createLoginCsrf(response) {
    var token = crypto.randomBytes(32).toString("hex");
    setCookie(response, LOGIN_CSRF_COOKIE, token, "/admin/login", LOGIN_CSRF_TTL_MS, true);
    return token;
  }

  function isValidLoginCsrf(request, token) {
    var cookieToken = cookieValue(request, LOGIN_CSRF_COOKIE);
    return /^[a-f0-9]{64}$/i.test(token || "")
      && /^[a-f0-9]{64}$/i.test(cookieToken || "")
      && safeEqual(cookieToken, token);
  }

  function checkCsrf(session, token) {
    return /^[a-f0-9]{64}$/i.test(token || "") && safeEqual(session.csrfToken, token);
  }

  function signIn(request, response, credentials, callback) {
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
    var session = sessions.create(response);
    if (!session) {
      callback(503);
      return;
    }
    whenDone(function () { return attempts.clear(addressOf(request)); }, function () {
      setCookie(response, SESSION_COOKIE, session.cookie, "/admin", Math.floor(SESSION_TTL_MS / 1000), true);
      deleteCookie(response, LOGIN_CSRF_COOKIE, "/admin/login", true);
      callback(null, { session: session });
    }, function () {
      // the count could not be cleared: the sign-in still counts as made
      setCookie(response, SESSION_COOKIE, session.cookie, "/admin", Math.floor(SESSION_TTL_MS / 1000), true);
      deleteCookie(response, LOGIN_CSRF_COOKIE, "/admin/login", true);
      callback(null, { session: session });
    });
  }

  function login(request, response, credentials, callback) {
    whenDone(function () { return attempts.take(addressOf(request)); }, function (allowed) {
      if (!allowed) {
        callback(429);
        return;
      }
      signIn(request, response, credentials, callback);
    }, function () {
      // the limit cannot be checked (storage down): nobody is let in untested
      callback(503);
    });
  }

  function logout(response, session) {
    sessions.end(response, session);
    deleteCookie(response, SESSION_COOKIE, "/admin", true);
  }

  return {
    createLoginCsrf: createLoginCsrf,
    isValidLoginCsrf: isValidLoginCsrf,
    checkCsrf: checkCsrf,
    login: login,
    logout: logout,
    requireAuth: requireAuth,
    // One passkey, one administrator: every signed-in session is the administrator's.
    requireAdmin: requireAuth
  };
}

// Runs fn; calls done with its answer, at once when it answers at once, or when its
// Promise settles. failed runs when fn throws or its Promise rejects.
function whenDone(fn, done, failed) {
  var value;
  try {
    value = fn();
  } catch (error) {
    failed(error);
    return;
  }
  if (value && typeof value.then === "function") value.then(done, failed);
  else done(value);
}

function cookieValue(request, name) {
  return parseCookies(request.headers.cookie)[name];
}

// Sign-in tries per address in this process's memory: LOGIN_LIMIT per LOGIN_WINDOW_MS.
function createMemoryLoginAttempts() {
  var loginAttempts = new Map();
  return {
    take: function (address) {
      var now = Date.now();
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
    },
    clear: function (address) {
      loginAttempts.delete(address);
    }
  };
}

// server.js: sessions in this process's memory. The cookie is a random id; signing out
// deletes the session, so that cookie stops working at once.
// addressOf(request) says who is asking; the server passes the proxy-aware one, so
// behind a host's proxy each visitor has their own sign-in limit.
function createAdminAuth(config, addressOf) {
  var sessions = new Map();
  return createAuth(config, addressOf, {
    read: function (request, sessionId) {
      if (!/^[a-f0-9]{64}$/i.test(sessionId || "")) return null;
      var session = sessions.get(sessionId);
      if (!session) return null;
      if (session.expiresAt <= Date.now()) {
        sessions.delete(sessionId);
        return null;
      }
      session.id = sessionId;
      return session;
    },
    create: function () {
      if (sessions.size >= 5000) {
        sessions.forEach(function (session, id) {
          if (session.expiresAt <= Date.now()) sessions.delete(id);
        });
      }
      if (sessions.size >= 5000) return null;
      var sessionId = crypto.randomBytes(32).toString("hex");
      var session = {
        csrfToken: crypto.randomBytes(32).toString("hex"),
        expiresAt: Date.now() + SESSION_TTL_MS
      };
      sessions.set(sessionId, session);
      return Object.assign({ cookie: sessionId }, session, { id: sessionId });
    },
    end: function (response, session) {
      if (session && session.id) sessions.delete(session.id);
    }
  }, createMemoryLoginAttempts());
}

// The Vercel Function: no memory is shared between calls, so the session is the cookie
// itself, signed with HMAC-SHA256:  <nonce 32 hex>.<expiry ms>.<signature 64 hex>.
// The signing key comes from PARK_ADMIN_PASSWORD (plus config.sessionSecret, the
// server-only Supabase key, when set) and a fixed label, so a new password signs
// everyone out. The CSRF token of the admin forms is derived from the same session.
// Signing out clears the cookie in that browser; a copied cookie keeps working until
// it expires (8 hours) or the password changes.
// attempts: where failed sign-ins are counted (Supabase table admin_login_attempts on
// Vercel; createMemoryLoginAttempts() when none is given).
function createSignedAdminAuth(config, addressOf, attempts) {
  function signingKey() {
    return crypto.createHmac("sha256", SESSION_KEY_LABEL)
      .update(String(config.adminPasskey || "") + "\u0000" + String(config.sessionSecret || ""))
      .digest();
  }
  function sign(key, text) {
    return crypto.createHmac("sha256", key).update(text).digest("hex");
  }
  function sessionFor(key, nonce, expiresAt) {
    return {
      cookie: nonce + "." + expiresAt + "." + sign(key, "session." + nonce + "." + expiresAt),
      csrfToken: sign(key, "csrf." + nonce),
      expiresAt: expiresAt
    };
  }
  return createAuth(config, addressOf, {
    read: function (request, value) {
      if (typeof config.adminPasskey !== "string" || !config.adminPasskey) return null;
      var match = /^([a-f0-9]{32})\.(\d{13})\.([a-f0-9]{64})$/.exec(value || "");
      if (!match) return null;
      var expiresAt = Number(match[2]);
      var now = Date.now();
      if (expiresAt <= now || expiresAt > now + SESSION_TTL_MS + 60000) return null;
      var key = signingKey();
      if (!safeEqual(sign(key, "session." + match[1] + "." + match[2]), match[3])) return null;
      return sessionFor(key, match[1], expiresAt);
    },
    create: function () {
      return sessionFor(signingKey(), crypto.randomBytes(16).toString("hex"), Date.now() + SESSION_TTL_MS);
    },
    end: function () {
      // nothing is kept on the server: logout() clears the cookie
    }
  }, attempts || createMemoryLoginAttempts());
}

module.exports = {
  LOGIN_LIMIT: LOGIN_LIMIT,
  LOGIN_WINDOW_MS: LOGIN_WINDOW_MS,
  SESSION_COOKIE: SESSION_COOKIE,
  SESSION_TTL_MS: SESSION_TTL_MS,
  createAdminAuth: createAdminAuth,
  createMemoryLoginAttempts: createMemoryLoginAttempts,
  createSignedAdminAuth: createSignedAdminAuth,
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
