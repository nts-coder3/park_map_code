"use strict";

// The site's dynamic addresses on Vercel: the Suggest a Park form (POST
// /api/applications), /admin with its sign-in, photos, decisions and park editor
// (/admin/parks), the public park list /parks.json, and /site-status.js. vercel.json rewrites those addresses to the one Function in
// api/park.js; every other page stays a static file served by Vercel.
//
// Same request handling as server.js (park-app.js), with:
//   - applications, photos and rate-limit counts in Supabase (supabase-store.js)
//   - a signed, expiring session cookie instead of sessions in memory, because
//     Function instances share no memory (admin-auth.js createSignedAdminAuth)
//   - the visitor's address from x-forwarded-for, which Vercel sets itself.
//
// Required settings (Vercel > Project > Settings > Environment Variables):
// RESEND_API_KEY, RESEND_FROM_EMAIL, PARK_REVIEW_EMAIL, PARK_ADMIN_PASSWORD,
// SUPABASE_URL, SUPABASE_SECRET_KEY. Until all are set, site-status.js says "closed"
// (the form and the footer's Admin link stay hidden) and /admin answers 503 with the
// names of the missing ones. SUPABASE_PUBLISHABLE_KEY is not used here: no browser
// talks to Supabase. Optional: PARK_PUBLIC_URL (links in the review email),
// PARK_COOKIE_SECURE=false (only for a local http test run).

var stream = require("stream");
var authModule = require("./admin-auth");
var core = require("./park-app");
var supabase = require("./supabase-store");

// The addresses vercel.json sends here. A direct call to /api/park?route=... can only
// reach these, never a file of the project.
var ROUTES = /^\/(?:admin|admin\/.*|api\/applications|site-status\.js|parks\.json)$/;

function isLocalHttp(url) {
  return /^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?\/?$/i.test(url);
}

// The names of the required settings that are missing or unusable. Values are never
// part of the answer.
function missingSettings(env) {
  var missing = [];
  function needs(name, valid) {
    var value = env[name];
    if (typeof value !== "string" || !value.trim() || (valid && !valid(value.trim()))) missing.push(name);
  }
  function isEmail(value) { return core.EMAIL_PATTERN.test(value); }
  needs("RESEND_API_KEY");
  needs("RESEND_FROM_EMAIL", isEmail);
  needs("PARK_REVIEW_EMAIL", isEmail);
  needs("PARK_ADMIN_PASSWORD");
  needs("SUPABASE_URL", function (value) {
    return /^https:\/\/[^/\s]+\/?$/i.test(value) || isLocalHttp(value);
  });
  needs("SUPABASE_SECRET_KEY");
  if (env.PARK_PUBLIC_URL && !/^https:\/\/[^/]+(?:\/.*)?$/i.test(env.PARK_PUBLIC_URL)) missing.push("PARK_PUBLIC_URL (an https:// address)");
  if (typeof env.PARK_COOKIE_SECURE !== "undefined" && env.PARK_COOKIE_SECURE !== ""
    && env.PARK_COOKIE_SECURE !== "true" && env.PARK_COOKIE_SECURE !== "false") {
    missing.push("PARK_COOKIE_SECURE (true or false)");
  }
  return missing;
}

// deps (for tests): fetch (Supabase), sendEmail, now.
function createVercelApp(env, deps) {
  env = env || process.env;
  deps = deps || {};
  var trimmed = function (name) { return typeof env[name] === "string" ? env[name].trim() : ""; };
  var app = {
    apiKey: trimmed("RESEND_API_KEY"),
    from: trimmed("RESEND_FROM_EMAIL"),
    reviewEmail: trimmed("PARK_REVIEW_EMAIL"),
    publicUrl: trimmed("PARK_PUBLIC_URL").replace(/\/+$/, ""),
    // Vercel puts the visitor's address in x-forwarded-for (and replaces any value the
    // visitor sent), so the last entry is the visitor.
    trustProxy: 1,
    adminPasskey: env.PARK_ADMIN_PASSWORD,
    // Mixed into the session signing key: a copied cookie cannot be checked against
    // password guesses without the secret too.
    sessionSecret: env.SUPABASE_SECRET_KEY || "",
    cookieSecure: env.PARK_COOKIE_SECURE !== "false",
    servePages: false,
    // Vercel takes at most 4.5 MB per request; base64 makes photos a third bigger.
    // site-status.js tells the form, which then keeps the photos to 3 MB in all.
    photoLimitMb: 3,
    missingSettings: missingSettings(env)
  };
  app.publicOrigin = core.originOf(app.publicUrl);

  // The public park list (/parks.json) needs only Supabase; the admin needs everything.
  var supabaseReady = app.missingSettings.indexOf("SUPABASE_URL") === -1 && app.missingSettings.indexOf("SUPABASE_SECRET_KEY") === -1;
  var client = supabaseReady
    ? supabase.createSupabaseClient(trimmed("SUPABASE_URL"), env.SUPABASE_SECRET_KEY, deps.fetch)
    : null;
  if (client) app.parkStore = supabase.createSupabaseParkStore(client);

  if (!app.missingSettings.length) {
    var hashKey = env.SUPABASE_SECRET_KEY;
    app.store = supabase.createSupabaseStore(client);
    app.acceptedLimiter = supabase.createSupabaseLimiter(client, {
      table: "application_submit_attempts", kind: "accepted", hashKey: hashKey,
      limit: core.SUBMISSION_LIMIT, windowMs: core.SUBMISSION_WINDOW_MS
    });
    app.refusedLimiter = supabase.createSupabaseLimiter(client, {
      table: "application_submit_attempts", kind: "refused", hashKey: hashKey,
      limit: core.REFUSED_LIMIT, windowMs: core.SUBMISSION_WINDOW_MS
    });
    var loginAttempts = supabase.createSupabaseLimiter(client, {
      table: "admin_login_attempts", hashKey: hashKey,
      limit: authModule.LOGIN_LIMIT, windowMs: authModule.LOGIN_WINDOW_MS
    });
    app.auth = authModule.createSignedAdminAuth(app, function (request) {
      return core.visitorAddress(request, app);
    }, loginAttempts);
    app.sendEmail = deps.sendEmail || core.createResendSender(app.apiKey, deps.fetchEmail);
  } else {
    // Nothing below is reached: the handler answers 503 for /admin and the form.
    app.auth = authModule.createSignedAdminAuth(app);
  }
  return app;
}

// The address the visitor asked for. A rewrite in vercel.json hands it over as
// ?route=admin/login (Vercel adds the visitor's own query after it); when the request
// already carries the original path, that path is kept.
function originalUrl(url) {
  if (url.pathname !== "/api/park") return url.pathname + url.search;
  var params = new URLSearchParams(url.search);
  var route = params.get("route") || "";
  params.delete("route");
  var query = params.toString();
  return "/" + route.replace(/^\/+/, "") + (query ? "?" + query : "");
}

// Turns a Web Request (what Vercel's Node runtime hands to GET/POST exports) into the
// request and response objects park-app.js works with, and the result back into a
// Web Response. The body is read here in full, so nothing depends on Vercel's own
// body parsing.
function createWebHandler(app) {
  var handle = core.createRequestHandler(app);
  return async function (webRequest) {
    var url = new URL(webRequest.url);
    var target = originalUrl(url);
    var targetPath = target.split("?")[0];
    var body = webRequest.method === "GET" || webRequest.method === "HEAD"
      ? Buffer.alloc(0)
      : Buffer.from(await webRequest.arrayBuffer());

    var headers = {};
    webRequest.headers.forEach(function (value, name) { headers[name.toLowerCase()] = value; });
    if (!headers.host) headers.host = url.host;

    var request = stream.Readable.from(body.length ? [body] : []);
    request.method = webRequest.method;
    request.url = ROUTES.test(targetPath) ? target : "/not-found";
    request.headers = headers;
    request.socket = { remoteAddress: undefined, encrypted: url.protocol === "https:" };

    return new Promise(function (resolve) {
      var stored = new Map();
      var response = {
        statusCode: 200,
        headersSent: false,
        setHeader: function (name, value) { stored.set(name.toLowerCase(), { name: name, value: value }); },
        getHeader: function (name) { var entry = stored.get(name.toLowerCase()); return entry && entry.value; },
        removeHeader: function (name) { stored.delete(name.toLowerCase()); },
        writeHead: function (statusCode, extra) {
          response.statusCode = statusCode;
          Object.keys(extra || {}).forEach(function (name) { response.setHeader(name, extra[name]); });
          response.headersSent = true;
          return response;
        },
        end: function (chunk) {
          response.headersSent = true;
          var out = new Headers();
          stored.forEach(function (entry, key) {
            if (key === "content-length") return; // the Response sets its own
            [].concat(entry.value).forEach(function (value) { out.append(entry.name, String(value)); });
          });
          var noBody = webRequest.method === "HEAD" || [204, 304].indexOf(response.statusCode) !== -1;
          var payload = noBody || chunk === undefined || chunk === null ? null
            : (Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
          resolve(new Response(payload, { status: response.statusCode, headers: out }));
        }
      };
      try {
        handle(request, response);
      } catch (error) {
        console.error("Request failed:", error && error.message);
        resolve(new Response("Something went wrong.", { status: 500, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } }));
      }
    });
  };
}

// The exports of api/park.js: one Web handler per HTTP method.
function createVercelHandlers(env, deps) {
  var handler = createWebHandler(createVercelApp(env, deps));
  return { GET: handler, HEAD: handler, POST: handler };
}

module.exports = {
  createVercelApp: createVercelApp,
  createVercelHandlers: createVercelHandlers,
  createWebHandler: createWebHandler,
  missingSettings: missingSettings,
  originalUrl: originalUrl
};
