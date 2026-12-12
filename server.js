"use strict";

// The site on Node's own HTTP server (local development, Render). Request handling
// lives in park-app.js, shared with the Vercel Function (api/park.js); this file reads
// the settings, keeps applications in data/ (file-store.js) and starts the server.

var fs = require("fs");
var http = require("http");
var path = require("path");
var authModule = require("./admin-auth");
var core = require("./park-app");
var fileStore = require("./file-store");

var ROOT = __dirname;
var DATA_DIRECTORY = path.join(ROOT, "data");
var APPLICATIONS_FILE = path.join(DATA_DIRECTORY, "applications.json");
// Parks edited at /admin/parks and served at /parks.json. Empty (no file) until the
// first park is added; the map shows its built-in parks while /parks.json is empty.
var PARKS_FILE = path.join(DATA_DIRECTORY, "parks.json");
var EMAIL_PATTERN = core.EMAIL_PATTERN;

function loadEnvironmentFile(filename) {
  if (!fs.existsSync(filename)) return;

  var lines = fs.readFileSync(filename, "utf8").split(/\r?\n/);
  lines.forEach(function (line, index) {
    var entry = line.trim();
    if (!entry || entry.charAt(0) === "#") return;
    if (entry.indexOf("export ") === 0) entry = entry.slice(7).trim();

    var match = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(entry);
    if (!match) throw new Error("Invalid .env entry on line " + (index + 1) + ".");

    var value = match[2].trim();
    var quote = value.charAt(0);
    if (quote === '"' || quote === "'") {
      var quotedValue = quote === '"'
        ? /^"((?:\\.|[^"])*)"\s*(?:#.*)?$/.exec(value)
        : /^'([^']*)'\s*(?:#.*)?$/.exec(value);
      if (!quotedValue) {
        throw new Error("Unterminated quoted value in .env on line " + (index + 1) + ".");
      }
      value = quotedValue[1];
      if (quote === '"') value = value.replace(/\\n/g, "\n").replace(/\\r/g, "\r").replace(/\\"/g, '"');
    } else {
      value = value.replace(/\s+#.*$/, "").trim();
    }

    if (typeof process.env[match[1]] === "undefined") process.env[match[1]] = value;
  });
}

loadEnvironmentFile(path.join(ROOT, ".env"));

var config = {
  apiKey: process.env.RESEND_API_KEY,
  from: process.env.RESEND_FROM_EMAIL,
  // The inbox that receives new suggestions. It is a setting, so no address is written
  // in the code (the repository is public).
  reviewEmail: process.env.PARK_REVIEW_EMAIL,
  publicUrl: (process.env.PARK_PUBLIC_URL || "").replace(/\/+$/, ""),
  // How many proxies (the host's load balancer, a CDN) sit in front of this server.
  // 0 = none: visitors are told apart by the connection's own address.
  trustProxy: process.env.TRUST_PROXY ? Number(process.env.TRUST_PROXY) : 0,
  // The one passkey that signs the administrator in at /admin/login. It is a setting only: never logged, never written into a page.
  adminPasskey: process.env.PARK_ADMIN_PASSWORD,
  cookieSecure: process.env.PARK_COOKIE_SECURE !== "false"
};

function requireConfiguration(settings) {
  settings = settings || config;
  var missing = [];
  if (!settings.apiKey) missing.push("RESEND_API_KEY");
  if (!settings.from || !EMAIL_PATTERN.test(settings.from)) missing.push("RESEND_FROM_EMAIL");
  if (!settings.reviewEmail || !EMAIL_PATTERN.test(settings.reviewEmail)) missing.push("PARK_REVIEW_EMAIL");
  if (typeof settings.adminPasskey !== "string" || !settings.adminPasskey) {
    missing.push("PARK_ADMIN_PASSWORD");
  }
  if (typeof process.env.PARK_COOKIE_SECURE !== "undefined"
    && process.env.PARK_COOKIE_SECURE !== "true" && process.env.PARK_COOKIE_SECURE !== "false") {
    missing.push("PARK_COOKIE_SECURE (true or false)");
  }
  if (missing.length) {
    throw new Error("Configure these environment variables before starting the server: " + missing.join(", "));
  }
  if (settings.publicUrl && !/^https:\/\/[^/]+(?:\/.*)?$/i.test(settings.publicUrl)) {
    throw new Error("PARK_PUBLIC_URL must be an HTTPS URL.");
  }
  if (!Number.isInteger(settings.trustProxy) || settings.trustProxy < 0 || settings.trustProxy > 10) {
    throw new Error("TRUST_PROXY must be a whole number: how many proxies sit in front of this server (0 for none).");
  }
}

function createServer(options) {
  options = options || {};
  var app = Object.assign({}, config, options.config);
  app.store = fileStore.createApplicationStore(options.applicationsFile || APPLICATIONS_FILE);
  app.parkStore = fileStore.createParkFileStore(options.parksFile || PARKS_FILE);
  app.sendEmail = options.sendEmail || core.createResendSender(app.apiKey);
  app.acceptedLimiter = core.createRateLimiter(core.SUBMISSION_LIMIT, core.SUBMISSION_WINDOW_MS);
  app.refusedLimiter = core.createRateLimiter(core.REFUSED_LIMIT, core.SUBMISSION_WINDOW_MS);
  app.publicOrigin = core.originOf(app.publicUrl);
  // The administrator signs in with PARK_ADMIN_PASSWORD; the limiter counts sign-in attempts
  // per visitor (the proxy-aware address, like the submission limits). Sessions live in
  // this process's memory, so signing out ends them at once.
  app.auth = authModule.createAdminAuth(app, function (request) {
    return core.visitorAddress(request, app);
  });
  return http.createServer(core.createRequestHandler(app));
}

function startServer() {
  requireConfiguration();
  if (!fs.existsSync(DATA_DIRECTORY)) fs.mkdirSync(DATA_DIRECTORY);
  if (!fs.existsSync(APPLICATIONS_FILE)) fileStore.writeApplications([], APPLICATIONS_FILE);

  var port = Number(process.env.PORT || 8080);
  var host = process.env.HOST || "127.0.0.1";
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("PORT must be between 1 and 65535.");

  createServer().listen(port, host, function () {
    console.log("Park map server listening on http://" + host + ":" + port);
    if (host !== "127.0.0.1" && host !== "localhost" && host !== "::1") {
      console.warn("Use HTTPS at the public endpoint; do not expose this server directly over plain HTTP.");
    }
  });
}

if (require.main === module) {
  try {
    startServer();
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}

module.exports = {
  createServer: createServer,
  createRateLimiter: core.createRateLimiter,
  createReviewEmail: function (application, settings) {
    return core.createReviewEmail(application, settings || config);
  },
  loadEnvironmentFile: loadEnvironmentFile,
  renderAdminPage: core.renderAdminPage,
  requireConfiguration: requireConfiguration,
  validateApplication: core.validateApplication,
  validateImages: core.validateImages
};
