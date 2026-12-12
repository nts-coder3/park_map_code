"use strict";

// Applications kept in Supabase, for the Vercel Function (vercel-app.js). Same
// questions as file-store.js, answered with Promises.
//
// Only the server talks to Supabase, with the secret key (SUPABASE_SECRET_KEY, an
// sb_secret_ key) in the apikey header; it is never sent to a browser. The tables
// have row level security on and no policies, and the photo bucket is private, so the
// publishable key (and anyone without the secret) can read or write none of it.
// Tables and bucket: supabase/migrations/20261212000100_applications.sql.
// Photos reach the administrator only through /admin/applications/<id>/photos/<n>.

var crypto = require("crypto");
var core = require("./park-app");

var BUCKET = "application-photos";
var TIMEOUT_MS = 10000;

// A small client for PostgREST (/rest/v1) and Storage (/storage/v1).
function createSupabaseClient(url, secretKey, fetchImpl) {
  var base = String(url || "").replace(/\/+$/, "");
  fetchImpl = fetchImpl || fetch;

  function request(method, pathname, options) {
    options = options || {};
    return Promise.resolve().then(function () {
      return fetchImpl(base + pathname, {
        method: method,
        headers: Object.assign({ apikey: secretKey }, options.headers),
        body: options.body,
        signal: AbortSignal.timeout(TIMEOUT_MS)
      });
    }).then(function (response) {
      if (options.allow404 && response.status === 404) return response;
      if (response.status < 200 || response.status >= 300) {
        // Only the method, the path (no query: it may hold an address) and the status
        // are reported; never the key or the answer's content.
        return response.arrayBuffer().catch(function () {}).then(function () {
          var error = new Error("Supabase " + method + " " + pathname.split("?")[0] + " answered " + response.status + ".");
          error.status = response.status;
          throw error;
        });
      }
      return response;
    });
  }

  function json(method, pathname, body, headers) {
    return request(method, pathname, {
      headers: Object.assign({ "Content-Type": "application/json", Accept: "application/json" }, headers),
      body: body === undefined ? undefined : JSON.stringify(body)
    }).then(function (response) {
      if (response.status === 204) return null;
      return response.text().then(function (text) { return text ? JSON.parse(text) : null; });
    });
  }

  return { request: request, json: json };
}

function eq(value) {
  return "eq." + encodeURIComponent(String(value));
}

function isoOrEmpty(value) {
  if (!value) return "";
  var date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toISOString();
}

// A table row and the record the pages use (the same fields as data/applications.json).
function toRow(record) {
  return {
    id: record.id,
    email: record.email,
    park_name: record.parkName,
    address: record.address || "",
    latitude: record.latitude || "",
    longitude: record.longitude || "",
    amenities: record.amenities || [],
    other_amenity: record.otherAmenity || "",
    images: record.images || [],
    status: record.status,
    notification_status: record.notificationStatus,
    created_at: record.createdAt
  };
}

function fromRow(row) {
  var record = {
    id: row.id,
    email: row.email,
    parkName: row.park_name,
    address: row.address || "",
    latitude: row.latitude || "",
    longitude: row.longitude || "",
    amenities: row.amenities || [],
    otherAmenity: row.other_amenity || "",
    images: row.images || [],
    status: row.status,
    notificationStatus: row.notification_status,
    createdAt: isoOrEmpty(row.created_at)
  };
  if (row.decided_at) record.decidedAt = isoOrEmpty(row.decided_at);
  return record;
}

function photoPath(id, file) {
  return "/storage/v1/object/" + BUCKET + "/" + encodeURIComponent(id) + "/" + encodeURIComponent(file);
}

function createSupabaseStore(client) {
  function getRow(id) {
    return client.json("GET", "/rest/v1/applications?select=*&id=" + eq(id)).then(function (rows) {
      return rows && rows[0] ? rows[0] : null;
    });
  }

  function removePhotos(id, files) {
    if (!files.length) return Promise.resolve();
    return client.json("DELETE", "/storage/v1/object/" + BUCKET, {
      prefixes: files.map(function (file) { return id + "/" + file; })
    }).catch(function (error) {
      console.error("Could not remove the photos of an unsaved application:", error.message);
    });
  }

  return {
    list: function () {
      return client.json("GET", "/rest/v1/applications?select=*&order=created_at.asc,id.asc").then(function (rows) {
        return (rows || []).map(fromRow);
      });
    },

    // Photos first, then the record that points to them; when anything fails the
    // photos already uploaded are removed again.
    add: function (application) {
      var record = Object.assign({}, application);
      var uploaded = [];
      record.images = application.images.map(function (image, index) {
        var bytes = Buffer.from(image.data, "base64");
        return { name: image.name, type: image.type, size: bytes.length, file: index + "-" + core.asciiFileName(image.name), bytes: bytes };
      });
      return record.images.reduce(function (previous, image) {
        return previous.then(function () {
          return client.request("POST", photoPath(record.id, image.file), {
            headers: { "Content-Type": image.type, "x-upsert": "false", "cache-control": "private, max-age=0" },
            body: image.bytes
          }).then(function () { uploaded.push(image.file); });
        });
      }, Promise.resolve()).then(function () {
        record.images = record.images.map(function (image) {
          return { name: image.name, type: image.type, size: image.size, file: image.file };
        });
        return client.json("POST", "/rest/v1/applications", toRow(record), { Prefer: "return=minimal" });
      }).then(function () {}, function (error) {
        return removePhotos(record.id, uploaded).then(function () { throw error; });
      });
    },

    setNotificationStatus: function (id, status) {
      return client.json("PATCH", "/rest/v1/applications?id=" + eq(id),
        { notification_status: status }, { Prefer: "return=minimal" });
    },

    // One request that changes the row only while it is pending, so two clicks (or two
    // Function instances) can never both decide it.
    decide: function (id, decision, decidedAt) {
      return client.json("PATCH", "/rest/v1/applications?id=" + eq(id) + "&status=eq.pending",
        { status: decision, decided_at: decidedAt }, { Prefer: "return=representation" }).then(function (rows) {
        if (rows && rows[0]) return { applicant: { email: rows[0].email, parkName: rows[0].park_name } };
        return getRow(id).then(function (row) {
          return row
            ? { refusal: { status: 409, error: "A decision has already been recorded for this application." } }
            : { refusal: { status: 404, error: "That application could not be found." } };
        });
      });
    },

    reopen: function (id, decision, decidedAt) {
      return client.json("PATCH", "/rest/v1/applications?id=" + eq(id) + "&status=" + eq(decision)
        + "&decided_at=" + eq(decidedAt), { status: "pending", decided_at: null }, { Prefer: "return=minimal" });
    },

    photo: function (id, index) {
      if (!/^[a-f0-9]{32}$/.test(String(id))) return Promise.resolve(null);
      return getRow(id).then(function (row) {
        var image = row && (row.images || [])[index];
        if (!image || core.PHOTO_TYPES.indexOf(image.type) === -1) return null;
        if (typeof image.file !== "string" || !/^[A-Za-z0-9._-]{1,110}$/.test(image.file) || /^\.+$/.test(image.file)) return null;
        return client.request("GET", photoPath(id, image.file), { allow404: true }).then(function (response) {
          if (response.status === 404) return null;
          return response.arrayBuffer().then(function (buffer) {
            return { type: image.type, bytes: Buffer.from(buffer) };
          });
        });
      });
    }
  };
}

// A limit of `limit` per visitor per window, counted in a Supabase table, so that it
// holds across Function instances. The visitor's address is not stored: only an HMAC
// of it, keyed with the secret key, which says "same visitor" and nothing else.
//   table   admin_login_attempts (sign-ins) or application_submit_attempts (the form)
//   kind    for application_submit_attempts: "accepted" or "refused"
function createSupabaseLimiter(client, options) {
  var limit = options.limit;
  var windowMs = options.windowMs;
  var table = options.table;
  var extra = options.kind ? "&kind=" + eq(options.kind) : "";

  function visitorKey(address) {
    return crypto.createHmac("sha256", String(options.hashKey || "")).update(table + "\u0000" + String(address)).digest("hex");
  }

  function recentCount(visitor, now) {
    var since = new Date(now - windowMs).toISOString();
    return client.json("GET", "/rest/v1/" + table + "?select=id&visitor=" + eq(visitor) + extra
      + "&created_at=gte." + encodeURIComponent(since) + "&limit=" + limit).then(function (rows) {
      return (rows || []).length;
    });
  }

  function dropExpired(now) {
    return client.json("DELETE", "/rest/v1/" + table + "?created_at=lt." + encodeURIComponent(new Date(now - windowMs).toISOString()),
      undefined, { Prefer: "return=minimal" }).catch(function (error) {
      console.error("Could not tidy " + table + ":", error.message);
    });
  }

  return {
    isFull: function (address, now) {
      return recentCount(visitorKey(address), now || Date.now()).then(function (count) { return count >= limit; });
    },
    // Counts one more use unless the visitor is already at the limit.
    take: function (address, now) {
      now = now || Date.now();
      var visitor = visitorKey(address);
      return recentCount(visitor, now).then(function (count) {
        if (count >= limit) return false;
        var row = { visitor: visitor };
        if (options.kind) row.kind = options.kind;
        return client.json("POST", "/rest/v1/" + table, row, { Prefer: "return=minimal" }).then(function () {
          return dropExpired(now);
        }).then(function () { return true; });
      });
    },
    clear: function (address) {
      return client.json("DELETE", "/rest/v1/" + table + "?visitor=" + eq(visitorKey(address)) + extra,
        undefined, { Prefer: "return=minimal" });
    }
  };
}


// Parks in the Supabase table public.parks
// (supabase/migrations/20261212000000_parks_from_spreadsheet.sql). Supabase gives at
// most 1000 rows per request, so whole-table reads come in pages.
var PARK_PAGE = 1000;
var parkColumns = require("./parks").PUBLIC_COLUMNS;

// Characters that would change the meaning of a PostgREST or= filter are dropped from
// a search; what is left is matched anywhere in the name, address or location ID.
function searchFilter(q) {
  var text = String(q || "").replace(/[,()"*\\:]/g, " ").replace(/\s+/g, " ").trim().slice(0, 100);
  if (!text) return "";
  var pattern = encodeURIComponent('"*' + text + '*"');
  var parts = ["park_name.ilike." + pattern, "address.ilike." + pattern, "park_location_id.ilike." + pattern];
  if (/^\d{1,15}$/.test(text)) parts.push("id.eq." + text);
  return "&or=(" + parts.join(",") + ")";
}

function createSupabaseParkStore(client) {
  function getAll(pathname) {
    var rows = [];
    function next(offset) {
      return client.json("GET", pathname + "&limit=" + PARK_PAGE + "&offset=" + offset).then(function (page) {
        rows = rows.concat(page || []);
        return page && page.length === PARK_PAGE ? next(offset + PARK_PAGE) : rows;
      });
    }
    return next(0);
  }
  function one(rows) {
    return rows && rows[0] ? rows[0] : null;
  }
  function validId(id) {
    return Number.isInteger(id) && id > 0;
  }
  function distinct(values) {
    return Array.from(new Set(values.filter(Boolean))).sort();
  }

  return {
    list: function (query) {
      var filters = "";
      if (query.city) filters += "&city=" + eq(query.city);
      if (query.status === "(none)") filters += "&status=is.null";
      else if (query.status) filters += "&status=" + eq(query.status);
      if (query.published === true) filters += "&published=is.true";
      if (query.published === false) filters += "&published=is.false";
      filters += searchFilter(query.q);
      return client.request("GET", "/rest/v1/parks?select=id,city,park_location_id,park_name,address,status,published"
        + filters + "&order=city.asc,park_name.asc,id.asc&limit=" + query.limit + "&offset=" + query.offset, {
        headers: { Accept: "application/json", Prefer: "count=exact" }
      }).then(function (response) {
        // Content-Range: 0-24/1171 (or */0)
        var total = Number(String(response.headers.get("content-range") || "").split("/")[1]);
        return response.json().then(function (rows) {
          return { rows: rows || [], total: Number.isFinite(total) ? total : (rows || []).length };
        });
      });
    },
    facets: function () {
      return getAll("/rest/v1/parks?select=city,status&order=id.asc").then(function (rows) {
        return {
          cities: distinct(rows.map(function (row) { return row.city; })),
          statuses: distinct(rows.map(function (row) { return row.status; }))
        };
      });
    },
    get: function (id) {
      if (!validId(id)) return Promise.resolve(null);
      return client.json("GET", "/rest/v1/parks?select=*&id=" + eq(id)).then(one);
    },
    create: function (row) {
      return client.json("POST", "/rest/v1/parks", row, { Prefer: "return=representation" }).then(one);
    },
    update: function (id, row) {
      if (!validId(id)) return Promise.resolve(null);
      return client.json("PATCH", "/rest/v1/parks?id=" + eq(id), row, { Prefer: "return=representation" }).then(one);
    },
    remove: function (id) {
      if (!validId(id)) return Promise.resolve(false);
      return client.json("DELETE", "/rest/v1/parks?id=" + eq(id), undefined, { Prefer: "return=representation" })
        .then(function (rows) { return Boolean(rows && rows.length); });
    },
    setPublished: function (id, published) {
      if (!validId(id)) return Promise.resolve(null);
      return client.json("PATCH", "/rest/v1/parks?id=" + eq(id), { published: published === true },
        { Prefer: "return=representation" }).then(one);
    },
    listPublished: function () {
      return getAll("/rest/v1/parks?select=" + parkColumns.join(",") + "&published=is.true&order=id.asc");
    }
  };
}

module.exports = {
  BUCKET: BUCKET,
  createSupabaseParkStore: createSupabaseParkStore,
  searchFilter: searchFilter,
  createSupabaseClient: createSupabaseClient,
  createSupabaseLimiter: createSupabaseLimiter,
  createSupabaseStore: createSupabaseStore,
  fromRow: fromRow,
  toRow: toRow
};
