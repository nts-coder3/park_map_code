"use strict";

var crypto = require("crypto");
var fs = require("fs");
var http = require("http");
var https = require("https");
var path = require("path");
var zlib = require("zlib");
var querystring = require("querystring");
var authModule = require("./admin-auth");

var ROOT = __dirname;
var DATA_DIRECTORY = path.join(ROOT, "data");
var APPLICATIONS_FILE = path.join(DATA_DIRECTORY, "applications.json");
var STATIC_ASSETS = {
  "/park-map.css": { filename: "park-map.css", contentType: "text/css; charset=utf-8" },
  "/park-map.js": { filename: "park-map.js", contentType: "text/javascript; charset=utf-8" },
  "/application.css": { filename: "application.css", contentType: "text/css; charset=utf-8" },
  "/application.js": { filename: "application.js", contentType: "text/javascript; charset=utf-8" },
  "/favicon.svg": { filename: "favicon.svg", contentType: "image/svg+xml" }
};
var PAGES = {
  "/": "index.html",
  "/index.html": "index.html",
  "/parks.html": "parks.html",
  "/search.html": "search.html",
  "/application.html": "application.html",
  "/privacy.html": "privacy.html"
};
var PAGE_ALIASES = {
  "/parks": "/parks.html",
  "/search": "/search.html",
  "/application": "/application.html",
  "/suggest": "/application.html",
  "/privacy": "/privacy.html"
};
var SITEMAP_PAGES = ["/", "/parks.html", "/search.html", "/application.html", "/privacy.html"];
var EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
var MAX_REQUEST_BYTES = 15 * 1024 * 1024;
var MAX_IMAGE_BYTES = 4 * 1024 * 1024;
var MAX_IMAGES = 5;
var SUBMISSION_WINDOW_MS = 15 * 60 * 1000;
// Applications that pass the checks: 5 per visitor per window. Refused attempts
// (a typo, a photo that is too big) are not counted against those five; they have
// a much higher ceiling so that nobody can flood the server with garbage.
var SUBMISSION_LIMIT = 5;
var REFUSED_LIMIT = 30;
// /admin shows this many applications per page, newest first.
var ADMIN_PAGE_SIZE = 20;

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
  supabaseUrl: (process.env.SUPABASE_URL || "").replace(/\/+$/, ""),
  // Supabase API keys (Project Settings -> API Keys). The publishable key
  // (sb_publishable_...) is safe in a browser; the secret key (sb_secret_...) bypasses
  // Row Level Security, so it stays on this server only.
  supabasePublishableKey: process.env.SUPABASE_PUBLISHABLE_KEY,
  supabaseSecretKey: process.env.SUPABASE_SECRET_KEY,
  cookieSecure: process.env.PARK_COOKIE_SECURE !== "false"
};

function requireConfiguration(settings) {
  settings = settings || config;
  var missing = [];
  var supabaseUrl;
  try {
    supabaseUrl = new URL(settings.supabaseUrl || "");
  } catch (error) {
    supabaseUrl = {};
  }
  if (!settings.apiKey) missing.push("RESEND_API_KEY");
  if (!settings.from || !EMAIL_PATTERN.test(settings.from)) missing.push("RESEND_FROM_EMAIL");
  if (!settings.reviewEmail || !EMAIL_PATTERN.test(settings.reviewEmail)) missing.push("PARK_REVIEW_EMAIL");
  if (supabaseUrl.protocol !== "https:" || !supabaseUrl.hostname || supabaseUrl.username || supabaseUrl.password
    || supabaseUrl.search || supabaseUrl.hash || (supabaseUrl.pathname && supabaseUrl.pathname !== "/")) {
    missing.push("SUPABASE_URL (HTTPS project URL)");
  }
  if (!settings.supabasePublishableKey) missing.push("SUPABASE_PUBLISHABLE_KEY");
  if (!settings.supabaseSecretKey) missing.push("SUPABASE_SECRET_KEY");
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

function readApplications(file) {
  var content = fs.readFileSync(file || APPLICATIONS_FILE, "utf8");
  var applications = JSON.parse(content);
  if (!Array.isArray(applications)) throw new Error("Application data must be a JSON array.");
  return applications;
}

function writeApplications(applications, file) {
  var target = file || APPLICATIONS_FILE;
  var temporaryFile = target + ".tmp";
  fs.writeFileSync(temporaryFile, JSON.stringify(applications, null, 2), { mode: 0o600 });
  fs.renameSync(temporaryFile, target);
}

// All saved applications live in one JSON file. Every change to it goes through
// update(): it reads the file, applies the change and writes the file back in one
// synchronous step, with nothing waited for in between. Node runs one such step at
// a time, so two requests can never overwrite each other's changes. (The old code
// read the file, waited up to 15 seconds for the email provider, and then wrote
// back what it had read before, erasing everything saved in the meantime.)
// Keep it that way: never wait (await, callbacks, timers) between read and write,
// and run one server process per data folder.
// A change that did nothing returns { save: false } and the file is left alone.
//
// Photos are not kept inside that file (a few photos made it megabytes big, and it
// is read and written on every change). Each one is a file in photos/<id>/ next to
// it, and the record keeps only the name, type and size.
var PHOTO_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"];

// The file a photo is saved as: an ASCII name, whatever the visitor's own file was
// called. The record keeps the visitor's name for the reviewer to read.
function asciiFileName(name) {
  return String(name).replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 100);
}

function createApplicationStore(file) {
  var photoDirectory = path.join(path.dirname(file), "photos");

  function update(change) {
    var applications = readApplications(file);
    var outcome = change(applications) || {};
    if (outcome.save !== false) writeApplications(applications, file);
    return outcome;
  }

  return {
    read: function () {
      return readApplications(file);
    },
    update: update,
    // Saves a new application: its photos first, then the record that points to them.
    add: function (application) {
      var directory = path.join(photoDirectory, application.id);
      var record = Object.assign({}, application);
      try {
        record.images = application.images.map(function (image, index) {
          var bytes = Buffer.from(image.data, "base64");
          var stored = { name: image.name, type: image.type, size: bytes.length, file: index + "-" + asciiFileName(image.name) };
          fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
          fs.writeFileSync(path.join(directory, stored.file), bytes, { mode: 0o600 });
          return stored;
        });
        update(function (applications) {
          applications.push(record);
        });
      } catch (error) {
        fs.rmSync(directory, { recursive: true, force: true });
        throw error;
      }
    },
    // The bytes and type of one photo of a saved application, or null.
    photo: function (record, index) {
      var image = (record.images || [])[index];
      if (!image || PHOTO_TYPES.indexOf(image.type) === -1) return null;
      // saved before photos got their own files
      if (typeof image.data === "string") return { type: image.type, bytes: Buffer.from(image.data, "base64") };
      if (!/^[a-f0-9]{32}$/.test(String(record.id)) || typeof image.file !== "string"
        || !image.file || image.file !== path.basename(image.file)) {
        return null;
      }
      try {
        return { type: image.type, bytes: fs.readFileSync(path.join(photoDirectory, record.id, image.file)) };
      } catch (error) {
        return null;
      }
    }
  };
}

function findApplication(applications, id) {
  return applications.find(function (record) { return record.id === id; });
}

// A limit of `limit` per key per window. Entries that have expired are dropped, so
// the map only holds visitors who were active in the last window.
function createRateLimiter(limit, windowMs) {
  var entries = new Map();
  function recent(timestamps, now) {
    return timestamps.filter(function (timestamp) { return now - timestamp < windowMs; });
  }
  return {
    isFull: function (key, now) {
      return recent(entries.get(key) || [], now).length >= limit;
    },
    // Counts one more use unless the key is already at its limit.
    take: function (key, now) {
      entries.forEach(function (timestamps, entryKey) {
        var fresh = recent(timestamps, now);
        if (fresh.length) entries.set(entryKey, fresh); else entries.delete(entryKey);
      });
      var timestamps = entries.get(key) || [];
      if (timestamps.length >= limit) return false;
      timestamps.push(now);
      entries.set(key, timestamps);
      return true;
    },
    // Whole seconds until the key has room again (0 when it has room now).
    retryAfter: function (key, now) {
      var timestamps = recent(entries.get(key) || [], now);
      if (timestamps.length < limit) return 0;
      return Math.max(1, Math.ceil((timestamps[timestamps.length - limit] + windowMs - now) / 1000));
    },
    size: function () {
      return entries.size;
    }
  };
}

// Who is asking. Behind the host's proxy every connection comes from the proxy, so
// with TRUST_PROXY=n the address is the one the n-th proxy from the server
// appended to X-Forwarded-For. Entries to the left of it are written by the
// visitor and are never used.
function visitorAddress(request, app) {
  var connectionAddress = request.socket.remoteAddress || "unknown";
  if (!app.trustProxy) return connectionAddress;
  var hops = String(request.headers["x-forwarded-for"] || "").split(",")
    .map(function (hop) { return hop.trim(); })
    .filter(Boolean);
  return hops[hops.length - app.trustProxy] || connectionAddress;
}

function sendJson(response, statusCode, data) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  response.end(JSON.stringify(data));
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, function (character) {
    return {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[character];
  });
}

function readRequestBody(request, limit, callback) {
  var chunks = [];
  var bytesRead = 0;
  var finished = false;

  function finish(error, body) {
    if (finished) return;
    finished = true;
    callback(error, body);
  }

  if (Number(request.headers["content-length"]) > limit) {
    request.resume();
    finish(new Error("Request body is too large."));
    return;
  }

  request.on("data", function (chunk) {
    bytesRead += chunk.length;
    if (bytesRead > limit) {
      request.resume();
      finish(new Error("Request body is too large."));
      return;
    }
    chunks.push(chunk);
  });
  request.on("end", function () {
    finish(null, Buffer.concat(chunks).toString("utf8"));
  });
  request.on("error", function (error) {
    finish(error);
  });
}

// Problems the applicant can fix. Their message is shown to them as it is; any
// other error is logged and the applicant sees a generic message.
class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = "ValidationError";
  }
}

// Linear check with no repeated group: the old pattern, a group repeated once per
// four characters, ran V8's regex engine out of stack at about 3.3 MB of photo.
function isBase64(data) {
  return data.length % 4 === 0 && /^[A-Za-z0-9+/]*={0,2}$/.test(data);
}

function validateImages(images) {
  var allowedTypes = {
    "image/jpeg": { extension: "jpg", signature: function (buffer) { return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff; } },
    "image/png": { extension: "png", signature: function (buffer) { return buffer.length >= 8 && buffer.slice(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])); } },
    "image/gif": { extension: "gif", signature: function (buffer) { var signature = buffer.slice(0, 6).toString("ascii"); return signature === "GIF87a" || signature === "GIF89a"; } },
    "image/webp": { extension: "webp", signature: function (buffer) { return buffer.length >= 12 && buffer.slice(0, 4).toString("ascii") === "RIFF" && buffer.slice(8, 12).toString("ascii") === "WEBP"; } }
  };
  if (!Array.isArray(images) || images.length > MAX_IMAGES) throw new ValidationError("Select no more than 5 images.");

  var totalBytes = 0;
  var validatedImages = [];
  images.forEach(function (image) {
    if (!image || typeof image.data !== "string" || typeof image.type !== "string") {
      throw new ValidationError("One of the selected image files is invalid.");
    }
    var type = allowedTypes[image.type];
    if (!type || !isBase64(image.data)) {
      throw new ValidationError("Images must be valid JPG, PNG, GIF, or WebP files.");
    }

    var content = Buffer.from(image.data, "base64");
    totalBytes += content.length;
    if (!content.length || content.length > MAX_IMAGE_BYTES || !type.signature(content)) {
      throw new ValidationError("Each image must be a valid image no larger than 4 MB.");
    }

    // The name the reviewer reads keeps its own letters (Thai, Chinese, accents): only
    // invisible or direction-changing characters are dropped and the characters that
    // are not allowed in file names are replaced. The file on disk gets an ASCII name of
    // its own (asciiFileName), and every page and email escapes this one.
    var fileName = Array.from(path.posix.basename(String(image.name || "").replace(/\\/g, "/"))
      .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g, "")
      .replace(/[/:*?"<>|]/g, "_")
      .trim()).slice(0, 100).join("");
    if (!fileName || fileName === "." || fileName === "..") fileName = "park-photo." + type.extension;
    validatedImages.push({
      name: fileName,
      type: image.type,
      data: image.data
    });
  });
  if (totalBytes > 10 * 1024 * 1024) throw new ValidationError("The total size of the images must be no more than 10 MB.");
  return validatedImages;
}

// One line of text: line breaks, tabs and other control characters become a space, so a
// value can never start a new line in an email header (the subject holds the park name)
// or in /admin. The form's own fields cannot hold line breaks; a direct API call can.
function singleLine(value) {
  return String(value).replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").trim();
}

// A coordinate is a plain decimal number such as 37.3382 or -121.8863. Hex (0x25),
// exponents (3.73e1) and the like are refused: other programs read them differently.
var COORDINATE_PATTERN = /^-?\d{1,3}(?:\.\d+)?$/;

function validateApplication(input) {
  if (!input || typeof input !== "object") throw new ValidationError("Enter the application details.");
  var email = String(input.email || "").trim();
  var parkName = singleLine(input.parkName || "");
  var address = singleLine(input.address || "");
  var latitude = input.latitude === undefined || input.latitude === null ? "" : String(input.latitude).trim();
  var longitude = input.longitude === undefined || input.longitude === null ? "" : String(input.longitude).trim();
  var amenities = input.amenities === undefined ? [] : input.amenities;
  var otherAmenity = singleLine(input.otherAmenity || "");
  var otherAmenitySelected = input.otherAmenitySelected === true;

  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new ValidationError("Enter a valid email address.");
  }
  if (!parkName || parkName.length > 120) throw new ValidationError("Enter a park name no longer than 120 characters.");
  if (address.length > 300) throw new ValidationError("The street address must be 300 characters or fewer.");
  if (!Array.isArray(amenities) || amenities.length > 50
    || amenities.some(function (amenity) {
      return typeof amenity !== "string" || !amenity.trim() || amenity.trim().length > 100;
    })) {
    throw new ValidationError("Select valid park amenities.");
  }
  amenities = Array.from(new Set(amenities.map(singleLine)));
  if (otherAmenity.length > 100) throw new ValidationError("Other amenities must be 100 characters or fewer.");
  if (otherAmenitySelected && !otherAmenity) throw new ValidationError("Enter the other park amenity.");
  if (!otherAmenitySelected && otherAmenity) throw new ValidationError("Select Other to enter another park amenity.");

  if ((!address && (!latitude || !longitude)) || (Boolean(latitude) !== Boolean(longitude))) {
    throw new ValidationError("Enter a street address or both latitude and longitude.");
  }
  if (latitude && (!COORDINATE_PATTERN.test(latitude) || Number(latitude) < -90 || Number(latitude) > 90)) {
    throw new ValidationError("Enter a valid latitude between -90 and 90.");
  }
  if (longitude && (!COORDINATE_PATTERN.test(longitude) || Number(longitude) < -180 || Number(longitude) > 180)) {
    throw new ValidationError("Enter a valid longitude between -180 and 180.");
  }

  return {
    id: crypto.randomBytes(16).toString("hex"),
    email: email,
    parkName: parkName,
    address: address,
    // saved as the plain number ("037.50" becomes "37.5")
    latitude: latitude ? String(Number(latitude)) : "",
    longitude: longitude ? String(Number(longitude)) : "",
    amenities: amenities,
    otherAmenity: otherAmenity,
    images: validateImages(input.images || []),
    status: "pending",
    notificationStatus: "pending",
    createdAt: new Date().toISOString()
  };
}

function sendResendEmail(message, callback) {
  var requestBody = Buffer.from(JSON.stringify(message));
  var finished = false;
  function finish(error) {
    if (finished) return;
    finished = true;
    callback(error);
  }

  var request = https.request({
    hostname: "api.resend.com",
    path: "/emails",
    method: "POST",
    headers: {
      "Authorization": "Bearer " + config.apiKey,
      "Content-Type": "application/json",
      "Content-Length": requestBody.length
    }
  }, function (response) {
    response.on("end", function () {
      if (response.statusCode >= 200 && response.statusCode < 300) {
        finish(null);
      } else {
        finish(new Error("Email provider returned status " + response.statusCode + "."));
      }
    });
    response.resume();
  });

  request.setTimeout(15000, function () {
    request.abort();
  });
  request.on("error", function () {
    finish(new Error("Could not connect to the email provider."));
  });
  request.end(requestBody);
}

function applicationEmailMarkup(application, settings) {
  settings = settings || config;
  var location = [];
  var amenities = (application.amenities || []).slice();
  if (application.otherAmenity) amenities.push("Other: " + application.otherAmenity);
  if (application.address) location.push("<p><strong>Address:</strong> " + escapeHtml(application.address) + "</p>");
  if (application.latitude && application.longitude) {
    location.push("<p><strong>Coordinates:</strong> " + escapeHtml(application.latitude) + ", " + escapeHtml(application.longitude) + "</p>");
  }
  if (amenities.length) {
    location.push("<p><strong>Amenities:</strong> " + amenities.map(escapeHtml).join(", ") + "</p>");
  }
  var adminUrl = settings.publicUrl ? settings.publicUrl + "/admin" : "";
  var reviewLink = adminUrl
    ? '<a href="' + escapeHtml(adminUrl) + '">' + escapeHtml(adminUrl) + "</a>"
    : "<code>/admin</code> on the deployed park-map site";
  return "<h1>New park application</h1>"
    + "<p><strong>Park:</strong> " + escapeHtml(application.parkName) + "</p>"
    + "<p><strong>Applicant email:</strong> " + escapeHtml(application.email) + "</p>"
    + location.join("")
    + "<p><strong>Reference:</strong> " + escapeHtml(application.id) + "</p>"
    + "<p>Review this application at " + reviewLink
    + " and approve or decline it to email the applicant.</p>";
}

function createReviewEmail(application, settings) {
  settings = settings || config;
  var adminUrl = settings.publicUrl ? settings.publicUrl + "/admin" : "";
  var attachments = application.images.map(function (image) {
    return {
      filename: image.name,
      content: image.data,
      content_type: image.type
    };
  });
  return {
    from: settings.from,
    to: [settings.reviewEmail],
    reply_to: application.email,
    subject: "Park application: " + application.parkName,
    html: applicationEmailMarkup(application, settings),
    text: "New park application\nPark: " + application.parkName
      + "\nApplicant email: " + application.email
      + (application.address ? "\nAddress: " + application.address : "")
      + (application.latitude && application.longitude
        ? "\nCoordinates: " + application.latitude + ", " + application.longitude
        : "")
      + ((application.amenities || []).length || application.otherAmenity
        ? "\nAmenities: " + (application.amenities || []).concat(application.otherAmenity ? ["Other: " + application.otherAmenity] : []).join(", ")
        : "")
      + "\nReference: " + application.id
      + "\nReview and decide at " + (adminUrl || "the /admin page on the deployed park-map site") + ".",
    attachments: attachments
  };
}

// Sends one email through app.sendEmail. The callback runs once, also when the
// sender throws instead of reporting an error.
function deliverEmail(app, message, callback) {
  var finished = false;
  function finish(error) {
    if (finished) return;
    finished = true;
    callback(error);
  }
  try {
    app.sendEmail(message, finish);
  } catch (error) {
    finish(error);
  }
}

function notifyReviewTeam(application, app, callback) {
  deliverEmail(app, createReviewEmail(application, app), callback);
}

// The page of /admin that `requested` names (?page=2), kept between 1 and the last page.
function adminPageNumber(requested, total) {
  var pageCount = Math.max(1, Math.ceil(total / ADMIN_PAGE_SIZE));
  var page = Math.floor(Number(requested));
  return Number.isFinite(page) ? Math.min(Math.max(page, 1), pageCount) : 1;
}

function adminListUrl(page) {
  return page > 1 ? "/admin?page=" + page : "/admin";
}

// /admin, newest first, ADMIN_PAGE_SIZE applications per page.
function renderAdminPage(applications, requestedPage, csrfToken) {
  var page = adminPageNumber(requestedPage, applications.length);
  var pageCount = Math.max(1, Math.ceil(applications.length / ADMIN_PAGE_SIZE));
  var shown = applications.slice().reverse().slice((page - 1) * ADMIN_PAGE_SIZE, page * ADMIN_PAGE_SIZE);
  var decisionQuery = page > 1 ? "?page=" + page : "";
  var cards = shown.map(function (application) {
    var images = application.images.map(function (image, index) {
      var photoUrl = "/admin/applications/" + escapeHtml(application.id) + "/photos/" + index;
      return '<a href="' + photoUrl + '" target="_blank" rel="noopener"><img class="application-image" src="'
        + photoUrl + '" loading="lazy" alt="' + escapeHtml(image.name) + '"></a>';
    }).join("");
    var location = application.address
      ? "<p><strong>Address:</strong> " + escapeHtml(application.address) + "</p>"
      : "";
    if (application.latitude && application.longitude) {
      location += "<p><strong>Coordinates:</strong> " + escapeHtml(application.latitude) + ", " + escapeHtml(application.longitude) + "</p>";
    }
    var amenities = (application.amenities || []).slice();
    if (application.otherAmenity) amenities.push("Other: " + application.otherAmenity);
    if (amenities.length) {
      location += "<p><strong>Amenities:</strong> " + amenities.map(escapeHtml).join(", ") + "</p>";
    }
    var decision = application.status === "pending"
      ? '<form class="decision-actions" method="post" action="/admin/applications/' + escapeHtml(application.id) + "/decision" + decisionQuery + '">'
        + '<input type="hidden" name="csrfToken" value="' + escapeHtml(csrfToken) + '">'
        + '<button class="approve-button" name="decision" value="approved" type="submit">Approve</button>'
        + '<button class="decline-button" name="decision" value="rejected" type="submit">Decline</button></form>'
      : '<p class="decision-result">Decision: ' + (application.status === "approved" ? "Approved" : "Declined")
        + " · " + escapeHtml(application.decidedAt || "") + "</p>";
    var notice = application.notificationStatus === "failed"
      ? '<p class="notice notice--error">The review email could not be sent. This application is still saved.</p>'
      : "";
    return '<article class="application-card"><div class="card-heading"><h2>' + escapeHtml(application.parkName)
      + '</h2><span class="status status--' + escapeHtml(application.status) + '">'
      + escapeHtml(application.status === "rejected" ? "declined" : application.status)
      + "</span></div><p><strong>Applicant:</strong> <a href=\"mailto:" + escapeHtml(application.email) + "\">"
      + escapeHtml(application.email) + "</a></p>" + location + "<p><strong>Submitted:</strong> "
      + escapeHtml(application.createdAt) + "</p>" + notice + (images ? '<div class="images">' + images + "</div>" : "")
      + decision + "</article>";
  }).join("");

  var pager = pageCount > 1
    ? '<nav class="pager" aria-label="Application pages">'
      + (page > 1 ? '<a href="' + adminListUrl(page - 1) + '">Newer</a>' : "")
      + "<span>Page " + page + " of " + pageCount + " · " + applications.length + " applications</span>"
      + (page < pageCount ? '<a href="' + adminListUrl(page + 1) + '">Older</a>' : "")
      + "</nav>"
    : "";

  return "<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"UTF-8\">"
    + '<meta name="viewport" content="width=device-width, initial-scale=1"><title>Application review | Bay Area Parks</title>'
    + "<style>"
    + "body{margin:0;background:#f4f6ef;color:#20352b;font:15px/1.5 'Segoe UI',Arial,sans-serif}"
    + "header{padding:24px max(24px,calc((100% - 920px)/2));background:#e7eddf}"
    + "main{max-width:920px;margin:28px auto;padding:0 20px 50px}"
    + "h1,h2{font-family:Georgia,'Times New Roman',serif}h1{margin:0;font-size:36px}h2{margin:0}"
    + ".application-card{margin:18px 0;padding:22px;border:1px solid #e5e9df;border-radius:15px;background:#fffefa;box-shadow:0 8px 24px #22392a12}"
    + ".card-heading{display:flex;align-items:center;justify-content:space-between;gap:12px}"
    + ".status{padding:4px 9px;border-radius:999px;background:#f2f3ec;color:#566456;font-size:12px;font-weight:700;text-transform:capitalize}"
    + ".status--approved{background:#e4efe0;color:#28503c}.status--rejected{background:#fff0e9;color:#843d29}"
    + ".images{display:flex;flex-wrap:wrap;gap:10px;margin:15px 0}.application-image{width:150px;height:110px;border-radius:9px;object-fit:cover}"
    + ".decision-actions{display:flex;gap:10px;margin-top:18px}.decision-actions button{padding:10px 14px;border:0;border-radius:9px;color:white;cursor:pointer;font-weight:700}"
    + ".approve-button{background:#315c43}.decline-button{background:#934b38}.decision-result{font-weight:700}"
    + ".notice{padding:10px;border-radius:8px;background:#f8faf5}.notice--error{background:#fff2ed;color:#843d29}"
    + ".empty{padding:30px;border:1px dashed #cbd5c8;border-radius:12px;color:#68776c;text-align:center}"
    + ".pager{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:18px 0}"
    + ".pager a{display:inline-flex;align-items:center;min-height:44px;padding:0 14px;border:1px solid #cbd5c8;border-radius:9px;color:#1b4a37;font-weight:700;text-decoration:none}"
    + ".pager span{color:#4f5e53}"
    + ".logout-form{float:right;margin-top:8px}.logout-form button{padding:9px 13px;border:1px solid #cbd5c8;border-radius:8px;background:#fff;color:#20352b;cursor:pointer}"
    + "</style></head><body><header><form class=\"logout-form\" method=\"post\" action=\"/admin/logout\">"
    + '<input type="hidden" name="csrfToken" value="' + escapeHtml(csrfToken) + '">'
    + '<button type="submit">Sign out</button></form><h1>Park application review</h1></header><main>'
    + pager
    + (cards || '<p class="empty">There are no applications yet.</p>')
    + pager
    + "</main></body></html>";
}

// The decision forms are posted by a browser, so an error comes back as a page with a
// way back to the list. A request that does not ask for HTML (a script) still gets JSON.
function sendDecisionError(request, response, statusCode, message, page) {
  if (!/text\/html/i.test(String(request.headers.accept || ""))) {
    sendJson(response, statusCode, { error: message });
    return;
  }
  var body = "<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"UTF-8\">"
    + '<meta name="viewport" content="width=device-width, initial-scale=1"><title>Decision not recorded | Bay Area Parks</title>'
    + "<style>body{margin:0;background:#f4f6ef;color:#20352b;font:15px/1.5 'Segoe UI',Arial,sans-serif}"
    + "main{max-width:640px;margin:48px auto;padding:0 20px}h1{font-family:Georgia,'Times New Roman',serif}"
    + "a{color:#1b4a37;font-weight:700}</style></head><body><main><h1>The decision was not recorded</h1><p>"
    + escapeHtml(message) + '</p><p><a href="' + adminListUrl(page) + '">Back to the applications</a></p></main></body></html>';
  response.writeHead(statusCode, {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store"
  });
  response.end(body);
}

function renderAdminLogin(csrfToken, message) {
  return "<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"UTF-8\">"
    + '<meta name="viewport" content="width=device-width, initial-scale=1">'
    + "<title>Administrator sign in | Bay Area Parks</title><style>"
    + "body{margin:0;padding:24px;background:#f4f6ef;color:#20352b;font:16px/1.5 'Segoe UI',Arial,sans-serif}"
    + "main{max-width:420px;margin:10vh auto;padding:28px;border:1px solid #dfe8dc;border-radius:16px;background:#fffefa}"
    + "h1{margin-top:0;font:700 30px Georgia,'Times New Roman',serif}"
    + "label{display:block;margin:16px 0 6px;font-weight:600}"
    + "input{box-sizing:border-box;width:100%;padding:11px;border:1px solid #cbd5c8;border-radius:8px;font:inherit}"
    + "button{width:100%;margin-top:22px;padding:12px;border:0;border-radius:9px;background:#315c43;color:white;font:inherit;font-weight:700;cursor:pointer}"
    + ".error{padding:10px;border-radius:8px;background:#fff0eb;color:#843d29}"
    + "</style></head><body><main><h1>Administrator sign in</h1>"
    + (message ? '<p class="error" role="alert">' + escapeHtml(message) + "</p>" : "")
    + '<form method="post" action="/admin/login">'
    + '<input type="hidden" name="csrfToken" value="' + escapeHtml(csrfToken) + '">'
    + '<label for="email">Email</label><input id="email" name="email" type="email" autocomplete="username" maxlength="254" required>'
    + '<label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" required>'
    + '<button type="submit">Sign in</button></form></main></body></html>';
}

function handleApplicationSubmission(request, response, app) {
  var visitor = visitorAddress(request, app);
  function refuseTooMany() {
    sendJson(response, 429, { error: "Too many applications from this connection. Please try again later." });
  }

  // A visitor who is already at a limit is turned away before the body is read.
  // This counts nothing: only attempts that are really made are counted, below.
  if (app.acceptedLimiter.isFull(visitor, Date.now()) || app.refusedLimiter.isFull(visitor, Date.now())) {
    refuseTooMany();
    return;
  }

  readRequestBody(request, MAX_REQUEST_BYTES, function (bodyError, body) {
    if (bodyError) {
      app.refusedLimiter.take(visitor, Date.now());
      sendJson(response, 413, { error: bodyError.message });
      return;
    }

    var application;
    try {
      application = validateApplication(JSON.parse(body));
    } catch (error) {
      if (error instanceof SyntaxError || error instanceof ValidationError) {
        app.refusedLimiter.take(visitor, Date.now());
        sendJson(response, 400, { error: error instanceof SyntaxError ? "The application data is invalid." : error.message });
      } else {
        console.error("Could not check a park application:", error.message);
        sendJson(response, 500, { error: "The application could not be saved. Please try again later." });
      }
      return;
    }

    // Only an application that passed the checks uses up one of the visitor's five.
    if (!app.acceptedLimiter.take(visitor, Date.now())) {
      refuseTooMany();
      return;
    }

    try {
      app.store.add(application);
    } catch (error) {
      console.error("Could not save a park application:", error.message);
      sendJson(response, 500, { error: "The application could not be saved. Please try again later." });
      return;
    }

    notifyReviewTeam(application, app, function (emailError) {
      if (emailError) console.error("Could not notify the review team for application " + application.id + ".");
      // Only this application's status changes. The file is read again first, because
      // other applications and decisions may have been saved while the email was on
      // its way.
      try {
        app.store.update(function (applications) {
          var record = findApplication(applications, application.id);
          if (!record) return { save: false };
          record.notificationStatus = emailError ? "failed" : "sent";
        });
      } catch (error) {
        console.error("Could not save the email notification status:", error.message);
      }
      // The application is saved either way, and /admin shows when the review email
      // failed, so the applicant gets the same answer.
      sendJson(response, 201, { id: application.id, status: application.status });
    });
  });
}

// The caller has checked the signed-in administrator, the origin and the form's
// CSRF token, and read the form.
function handleDecision(request, response, applicationId, app, page, form) {
  var decision = form.decision;
  if (decision !== "approved" && decision !== "rejected") {
    sendDecisionError(request, response, 400, "Choose approve or decline.", page);
    return;
  }

  // One checked step: an application is decided once, and only while it is pending.
  // The decision is written first and the email sent afterwards, so a second click
  // that arrives while the email is on its way finds the application decided and is
  // refused, instead of emailing the applicant again (maybe with the other answer).
  var decidedAt = new Date().toISOString();
  var applicant;
  var refusal;
  try {
    app.store.update(function (applications) {
      var record = findApplication(applications, applicationId);
      if (!record) {
        refusal = { status: 404, error: "That application could not be found." };
        return { save: false };
      }
      if (record.status !== "pending") {
        refusal = { status: 409, error: "A decision has already been recorded for this application." };
        return { save: false };
      }
      record.status = decision;
      record.decidedAt = decidedAt;
      applicant = { email: record.email, parkName: record.parkName };
    });
  } catch (error) {
    console.error("Could not save the application decision:", error.message);
    sendDecisionError(request, response, 500, "The application could not be saved. Please try again later.", page);
    return;
  }
  if (refusal) {
    sendDecisionError(request, response, refusal.status, refusal.error, page);
    return;
  }

  var accepted = decision === "approved";
  var subject = accepted ? "Your park application was accepted" : "An update on your park application";
  var decisionText = accepted
    ? 'Good news! Your suggestion for "' + applicant.parkName + '" has been accepted for the Bay Area Parks guide.'
    : 'Thank you for suggesting "' + applicant.parkName + '". It was not accepted for the Bay Area Parks guide at this time.';
  deliverEmail(app, {
    from: app.from,
    to: [applicant.email],
    subject: subject,
    text: decisionText,
    html: "<p>" + escapeHtml(decisionText) + "</p><p>Thank you for helping people find places to enjoy the outdoors.</p>"
  }, function (emailError) {
    if (!emailError) {
      response.writeHead(303, { Location: adminListUrl(page), "Cache-Control": "no-store" });
      response.end();
      return;
    }

    console.error("Could not send a decision email for application " + applicationId + ".");
    // Nothing reached the applicant: open the application again so the admin can
    // try again, unless something else has changed it since.
    try {
      app.store.update(function (applications) {
        var record = findApplication(applications, applicationId);
        if (!record || record.status !== decision || record.decidedAt !== decidedAt) return { save: false };
        record.status = "pending";
        delete record.decidedAt;
      });
    } catch (error) {
      console.error("Could not reopen application " + applicationId + " after a failed decision email:", error.message);
    }
    sendDecisionError(request, response, 502, "The decision email could not be sent. No decision was recorded; please try again.", page);
  });
}

function setSecurityHeaders(response) {
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("X-Frame-Options", "DENY");
  response.setHeader("Referrer-Policy", "no-referrer");
}

// The URL parser needs a base to resolve a request path against. It is never contacted.
var PATH_BASE = "http://site.invalid";

// The parsed address of the request (its path and query), or null when the request line
// is not a usable address. A path that starts with // stays a path, not a host.
function parseRequestUrl(request) {
  if (String(request.url).charAt(0) !== "/") return null;
  try {
    return new URL(PATH_BASE + request.url);
  } catch (error) {
    return null;
  }
}

function mediaType(contentType) {
  return String(contentType || "").split(";")[0].trim().toLowerCase();
}

function originOf(address) {
  try {
    return address ? new URL(address).origin : "";
  } catch (error) {
    return "";
  }
}

function acceptsGzip(acceptEncoding) {
  return String(acceptEncoding || "").split(",").some(function (item) {
    var parts = item.split(";");
    if (parts[0].trim().toLowerCase() !== "gzip") return false;
    var quality = /^\s*q\s*=\s*([0-9.]+)\s*$/i.exec(parts[1] || "");
    return !quality || Number(quality[1]) > 0;
  });
}

function etagMatches(ifNoneMatch, etag) {
  if (!ifNoneMatch) return false;
  return String(ifNoneMatch).split(",").some(function (candidate) {
    candidate = candidate.trim();
    return candidate === "*" || candidate.replace(/^W\//, "") === etag;
  });
}

// The site's own files, read once and read again only when the file changes: the
// bytes, a gzip copy (browsers get that one when they accept it) and an ETag for
// each, so a returning visitor is told "unchanged" instead of downloading it again.
var staticFiles = new Map();
function loadStaticFile(filename) {
  var fullPath = path.join(ROOT, filename);
  var stat = fs.statSync(fullPath);
  var cached = staticFiles.get(filename);
  if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) return cached;

  var body = fs.readFileSync(fullPath);
  var hash = crypto.createHash("sha1").update(body).digest("hex").slice(0, 20);
  cached = {
    mtimeMs: stat.mtimeMs,
    size: stat.size,
    body: body,
    gzip: body.length > 1024 ? zlib.gzipSync(body, { level: 9 }) : null,
    etag: '"' + hash + '"',
    gzipEtag: '"' + hash + '-gzip"'
  };
  staticFiles.set(filename, cached);
  return cached;
}

function sendStaticFile(request, response, filename, contentType, extraHeaders, missingMessage) {
  var file;
  try {
    file = loadStaticFile(filename);
  } catch (error) {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    response.end(missingMessage);
    return;
  }

  var zipped = Boolean(file.gzip) && acceptsGzip(request.headers["accept-encoding"]);
  var body = zipped ? file.gzip : file.body;
  var etag = zipped ? file.gzipEtag : file.etag;
  var headers = Object.assign({
    "Cache-Control": "no-cache",
    "ETag": etag,
    "Vary": "Accept-Encoding"
  }, extraHeaders);

  if (etagMatches(request.headers["if-none-match"], etag)) {
    response.writeHead(304, headers);
    response.end();
    return;
  }
  if (zipped) headers["Content-Encoding"] = "gzip";
  headers["Content-Type"] = contentType;
  headers["Content-Length"] = body.length;
  response.writeHead(200, headers);
  response.end(body);
}

// The styled 404 page for browsers; plain text for everything that is not a page request.
function sendNotFound(response, method) {
  if (method === "GET") {
    try {
      var page = loadStaticFile("404.html");
      response.writeHead(404, {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Length": page.body.length,
        "Cache-Control": "no-cache",
        "X-Robots-Tag": "noindex"
      });
      response.end(page.body);
      return;
    } catch (error) {
      // no 404.html next to the server: fall back to the plain answer below
    }
  }
  response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  response.end("Not found.");
}

function sendText(response, contentType, text) {
  response.writeHead(200, {
    "Content-Type": contentType,
    "Content-Length": Buffer.byteLength(text),
    "Cache-Control": "no-cache"
  });
  response.end(text);
}

function robotsText(app) {
  return "User-agent: *\nDisallow: /admin\nDisallow: /api/\n"
    + (app.publicUrl ? "Sitemap: " + app.publicUrl + "/sitemap.xml\n" : "");
}

function sitemapXml(app) {
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + SITEMAP_PAGES.map(function (page) {
      return "  <url><loc>" + escapeHtml(app.publicUrl + page) + "</loc></url>\n";
    }).join("")
    + "</urlset>\n";
}

// "/parks", "/PARKS.HTML" and "/parks.html/" are all meant for /parks.html.
function pageRedirectTarget(pathname) {
  var key = pathname.toLowerCase().replace(/\/+$/, "");
  var target = PAGE_ALIASES[key] || (key !== "/index.html" && PAGES[key] ? key : "");
  return target && target !== pathname ? target : "";
}

function setAdminPageHeaders(response) {
  response.setHeader("Content-Type", "text/html; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; "
    + "form-action 'self'; base-uri 'none'; frame-ancestors 'none'; img-src 'self'");
  // Forms on these pages post back to this site; "same-origin" lets the browser send
  // the Origin header with them and still sends nothing to other sites.
  response.setHeader("Referrer-Policy", "same-origin");
}

function respondWithLoginError(response, auth, statusCode, message) {
  var csrfToken = auth.createLoginCsrf(response);
  setAdminPageHeaders(response);
  response.statusCode = statusCode;
  response.end(renderAdminLogin(csrfToken, message));
}

function parseFormBody(request, limit, callback) {
  readRequestBody(request, limit, function (error, body) {
    if (error) {
      callback(error);
      return;
    }
    callback(null, querystring.parse(body));
  });
}

// One saved photo of an application, for a signed-in administrator only.
function sendAdminPhoto(response, app, applicationId, index) {
  var photo = null;
  try {
    var record = findApplication(app.store.read(), applicationId);
    photo = record ? app.store.photo(record, index) : null;
  } catch (error) {
    console.error("Could not load a park photo:", error.message);
  }
  if (!photo) {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
    response.end("Not found.");
    return;
  }
  response.writeHead(200, {
    "Content-Type": photo.type,
    "Content-Length": photo.bytes.length,
    "Cache-Control": "private, no-store",
    "Content-Security-Policy": "default-src 'none'; sandbox"
  });
  response.end(photo.bytes);
}

function createServer(options) {
  options = options || {};
  var app = Object.assign({}, config, options.config);
  app.store = createApplicationStore(options.applicationsFile || APPLICATIONS_FILE);
  app.sendEmail = options.sendEmail || sendResendEmail;
  app.acceptedLimiter = createRateLimiter(SUBMISSION_LIMIT, SUBMISSION_WINDOW_MS);
  app.refusedLimiter = createRateLimiter(REFUSED_LIMIT, SUBMISSION_WINDOW_MS);
  app.publicOrigin = originOf(app.publicUrl);
  // Supabase Auth signs administrators in; its own limiter counts sign-in attempts per
  // visitor (the proxy-aware address, like the submission limits).
  var auth = authModule.createAdminAuth(app, options.supabaseRequest, function (request) {
    return visitorAddress(request, app);
  });

  return http.createServer(function (request, response) {
    setSecurityHeaders(response);
    // HEAD is answered like GET; Node leaves the body out.
    var method = request.method === "HEAD" ? "GET" : request.method;
    var requestUrl = parseRequestUrl(request);
    if (requestUrl === null) {
      sendNotFound(response, method);
      return;
    }
    var pathname = requestUrl.pathname;
    if (pathname === "/admin" || pathname.indexOf("/admin/") === 0 || pathname.indexOf("/api/") === 0) {
      response.setHeader("X-Robots-Tag", "noindex, nofollow");
    }

    if (method === "POST" && pathname === "/api/applications") {
      if (mediaType(request.headers["content-type"]) !== "application/json") {
        sendJson(response, 415, { error: "Applications must be submitted as JSON." });
        return;
      }
      handleApplicationSubmission(request, response, app);
      return;
    }

    if (method === "GET" && pathname === "/admin/login") {
      var loginCsrfToken = auth.createLoginCsrf(response);
      setAdminPageHeaders(response);
      response.writeHead(200);
      response.end(renderAdminLogin(loginCsrfToken, ""));
      return;
    }

    if (method === "POST" && pathname === "/admin/login") {
      if (!authModule.isSameOrigin(request, app.cookieSecure !== false, app.publicOrigin)) {
        request.resume();
        response.writeHead(403, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
        response.end("The sign-in request origin could not be verified.");
        return;
      }
      if (mediaType(request.headers["content-type"]) !== "application/x-www-form-urlencoded") {
        request.resume();
        response.writeHead(415, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
        response.end("The sign-in request format is invalid.");
        return;
      }
      parseFormBody(request, 8192, function (bodyError, credentials) {
        if (bodyError) {
          respondWithLoginError(response, auth, 413, "The sign-in request is too large.");
          return;
        }
        auth.login(request, response, credentials, function (loginError) {
          if (loginError) {
            var messages = {
              400: "Enter a valid email address and password.",
              401: "The email or password was not accepted.",
              403: "Your sign-in form expired. Please try again.",
              429: "Too many sign-in attempts. Please wait and try again."
            };
            respondWithLoginError(response, auth, loginError, messages[loginError] || "Sign-in is temporarily unavailable.");
            return;
          }
          response.writeHead(303, { Location: "/admin", "Cache-Control": "no-store" });
          response.end();
        });
      });
      return;
    }

    if (method === "GET" && pathname === "/admin") {
      auth.requireAdmin(request, response, function (authError, authenticated) {
        if (authError) return;
        try {
          var applications = app.store.read();
          setAdminPageHeaders(response);
          response.writeHead(200);
          response.end(renderAdminPage(applications, requestUrl.searchParams.get("page"), authenticated.session.csrfToken));
        } catch (error) {
          console.error("Could not load park applications:", error.message);
          response.writeHead(500, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
          response.end("Application records could not be loaded.");
        }
      });
      return;
    }

    if (method === "POST" && pathname === "/admin/logout") {
      auth.requireAuth(request, response, function (authError, authenticated) {
        if (authError) return;
        if (!authModule.isSameOrigin(request, app.cookieSecure !== false, app.publicOrigin)
          || mediaType(request.headers["content-type"]) !== "application/x-www-form-urlencoded") {
          request.resume();
          response.writeHead(403, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
          response.end("The sign-out request could not be verified.");
          return;
        }
        parseFormBody(request, 2048, function (bodyError, form) {
          if (bodyError) {
            response.writeHead(413, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
            response.end("The sign-out request is too large.");
            return;
          }
          if (!auth.checkCsrf(authenticated.session, form.csrfToken)) {
            response.writeHead(403, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
            response.end("The sign-out request could not be verified.");
            return;
          }
          auth.logout(response, authenticated.session);
          response.writeHead(303, { Location: "/admin/login", "Cache-Control": "no-store" });
          response.end();
        });
      });
      return;
    }

    var photoMatch = pathname.match(/^\/admin\/applications\/([a-f0-9]{32})\/photos\/(\d{1,2})$/);
    if (method === "GET" && photoMatch) {
      auth.requireAdmin(request, response, function (authError) {
        if (authError) return;
        sendAdminPhoto(response, app, photoMatch[1], Number(photoMatch[2]));
      });
      return;
    }

    var decisionMatch = pathname.match(/^\/admin\/applications\/([a-f0-9]{32})\/decision$/);
    if (method === "POST" && decisionMatch) {
      var page = adminPageNumber(requestUrl.searchParams.get("page"), Infinity);
      auth.requireAdmin(request, response, function (authError, authenticated) {
        if (authError) return;
        if (mediaType(request.headers["content-type"]) !== "application/x-www-form-urlencoded") {
          request.resume();
          sendDecisionError(request, response, 415, "The decision request format is invalid.", page);
          return;
        }
        if (!authModule.isSameOrigin(request, app.cookieSecure !== false, app.publicOrigin)) {
          request.resume();
          sendDecisionError(request, response, 403, "The review request origin could not be verified.", page);
          return;
        }
        parseFormBody(request, 1024, function (bodyError, form) {
          if (bodyError) {
            sendDecisionError(request, response, 413, "The decision request is too large.", page);
            return;
          }
          if (!auth.checkCsrf(authenticated.session, form.csrfToken)) {
            sendDecisionError(request, response, 403, "The review request could not be verified.", page);
            return;
          }
          handleDecision(request, response, decisionMatch[1], app, page, form);
        });
      });
      return;
    }

    // Whether this copy of the site can take suggestions. A static host (the live site)
    // serves the repo's site-status.js, which says "closed": nothing there answers the
    // form. This server answers the same address, so here the form is "open".
    if (method === "GET" && pathname === "/site-status.js") {
      sendText(response, "text/javascript; charset=utf-8", 'document.documentElement.dataset.applications = "open";\n');
      return;
    }

    var staticAsset = STATIC_ASSETS[pathname];
    if (method === "GET" && staticAsset) {
      sendStaticFile(request, response, staticAsset.filename, staticAsset.contentType, {
        "Referrer-Policy": "strict-origin-when-cross-origin"
      }, "Asset not found.");
      return;
    }

    if (method === "GET" && PAGES[pathname]) {
      sendStaticFile(request, response, PAGES[pathname], "text/html; charset=utf-8", {
        "Referrer-Policy": pathname === "/application.html"
          ? "no-referrer"
          : "strict-origin-when-cross-origin"
      }, "Page not found.");
      return;
    }

    if (method === "GET" && pathname === "/robots.txt") {
      sendText(response, "text/plain; charset=utf-8", robotsText(app));
      return;
    }
    // The sitemap needs the site's real address, so it exists once PARK_PUBLIC_URL is set.
    if (method === "GET" && pathname === "/sitemap.xml" && app.publicUrl) {
      sendText(response, "application/xml; charset=utf-8", sitemapXml(app));
      return;
    }

    var redirectTarget = method === "GET" ? pageRedirectTarget(pathname) : "";
    if (redirectTarget) {
      response.writeHead(301, { Location: redirectTarget + requestUrl.search, "Cache-Control": "no-cache" });
      response.end();
      return;
    }

    sendNotFound(response, method);
  });
}

function startServer() {
  requireConfiguration();
  if (!fs.existsSync(DATA_DIRECTORY)) fs.mkdirSync(DATA_DIRECTORY);
  if (!fs.existsSync(APPLICATIONS_FILE)) writeApplications([]);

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
  createRateLimiter: createRateLimiter,
  createReviewEmail: createReviewEmail,
  renderAdminPage: renderAdminPage,
  requireConfiguration: requireConfiguration,
  validateApplication: validateApplication,
  validateImages: validateImages
};
