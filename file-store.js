"use strict";

// Applications kept in files, for server.js (local development, Render):
// data/applications.json plus one folder of photos per application in data/photos/.
// The Vercel Function keeps them in Supabase instead (supabase-store.js); both
// stores answer the same questions (see createRequestHandler in park-app.js).

var fs = require("fs");
var path = require("path");
var core = require("./park-app");

function readApplications(file) {
  var content;
  try {
    content = fs.readFileSync(file, "utf8");
  } catch (error) {
    // A fresh copy has no data folder yet: no file means no applications so far.
    if (error.code === "ENOENT") return [];
    throw error;
  }
  var applications = JSON.parse(content);
  if (!Array.isArray(applications)) throw new Error("Application data must be a JSON array.");
  return applications;
}

function writeApplications(applications, file) {
  var temporaryFile = file + ".tmp";
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(temporaryFile, JSON.stringify(applications, null, 2), { mode: 0o600 });
  fs.renameSync(temporaryFile, file);
}

function findApplication(applications, id) {
  return applications.find(function (record) { return record.id === id; });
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
//
// Every method answers at once (no Promise); the request handler accepts both.
function createApplicationStore(file) {
  var photoDirectory = path.join(path.dirname(file), "photos");

  function update(change) {
    var applications = readApplications(file);
    var outcome = change(applications) || {};
    if (outcome.save !== false) writeApplications(applications, file);
    return outcome;
  }

  return {
    list: function () {
      return readApplications(file);
    },
    // Saves a new application: its photos first, then the record that points to them.
    add: function (application) {
      var directory = path.join(photoDirectory, application.id);
      var record = Object.assign({}, application);
      try {
        record.images = application.images.map(function (image, index) {
          var bytes = Buffer.from(image.data, "base64");
          var stored = { name: image.name, type: image.type, size: bytes.length, file: index + "-" + core.asciiFileName(image.name) };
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
    setNotificationStatus: function (id, status) {
      update(function (applications) {
        var record = findApplication(applications, id);
        if (!record) return { save: false };
        record.notificationStatus = status;
      });
    },
    // Records the decision only while the application is pending.
    decide: function (id, decision, decidedAt) {
      var result = {};
      update(function (applications) {
        var record = findApplication(applications, id);
        if (!record) {
          result.refusal = { status: 404, error: "That application could not be found." };
          return { save: false };
        }
        if (record.status !== "pending") {
          result.refusal = { status: 409, error: "A decision has already been recorded for this application." };
          return { save: false };
        }
        record.status = decision;
        record.decidedAt = decidedAt;
        result.applicant = { email: record.email, parkName: record.parkName };
      });
      return result;
    },
    // Opens a decided application again (its decision email failed), unless something
    // else has changed it since.
    reopen: function (id, decision, decidedAt) {
      update(function (applications) {
        var record = findApplication(applications, id);
        if (!record || record.status !== decision || record.decidedAt !== decidedAt) return { save: false };
        record.status = "pending";
        delete record.decidedAt;
      });
    },
    // The bytes and type of one photo of a saved application, or null.
    photo: function (id, index) {
      var record = findApplication(readApplications(file), id);
      var image = record && (record.images || [])[index];
      if (!image || core.PHOTO_TYPES.indexOf(image.type) === -1) return null;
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


// Parks for server.js: data/parks.json, an array of rows with the columns of the
// Supabase parks table. A missing file is an empty list (the map then shows its
// built-in parks); the file is created on the first save.
function createParkFileStore(file) {
  function readParks() {
    if (!fs.existsSync(file)) return [];
    var parks = JSON.parse(fs.readFileSync(file, "utf8"));
    if (!Array.isArray(parks)) throw new Error("Park data must be a JSON array.");
    return parks;
  }
  function writeParks(parks) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    writeApplications(parks, file);
  }
  function matches(row, query) {
    if (query.city && row.city !== query.city) return false;
    if (query.status === "(none)" ? row.status : (query.status && row.status !== query.status)) return false;
    if (query.published === true && row.published !== true) return false;
    if (query.published === false && row.published !== false) return false;
    if (query.q) {
      var needle = query.q.toLowerCase();
      var found = [row.park_name, row.address, row.park_location_id].some(function (value) {
        return String(value || "").toLowerCase().indexOf(needle) !== -1;
      });
      if (!found && String(row.id) !== query.q) return false;
    }
    return true;
  }
  function byCityThenName(left, right) {
    return String(left.city).localeCompare(String(right.city))
      || String(left.park_name).localeCompare(String(right.park_name)) || left.id - right.id;
  }
  function distinct(values) {
    return Array.from(new Set(values.filter(Boolean))).sort();
  }
  return {
    list: function (query) {
      var rows = readParks().filter(function (row) { return matches(row, query); }).sort(byCityThenName);
      return { rows: rows.slice(query.offset, query.offset + query.limit), total: rows.length };
    },
    facets: function () {
      var rows = readParks();
      return {
        cities: distinct(rows.map(function (row) { return row.city; })),
        statuses: distinct(rows.map(function (row) { return row.status; }))
      };
    },
    get: function (id) {
      return readParks().find(function (row) { return row.id === id; }) || null;
    },
    create: function (row) {
      var parks = readParks();
      var now = new Date().toISOString();
      var saved = Object.assign({ seed_key: null }, row, {
        id: parks.reduce(function (highest, park) { return Math.max(highest, park.id); }, 0) + 1,
        created_at: now,
        updated_at: now
      });
      parks.push(saved);
      writeParks(parks);
      return saved;
    },
    update: function (id, row) {
      var parks = readParks();
      var index = parks.findIndex(function (park) { return park.id === id; });
      if (index === -1) return null;
      parks[index] = Object.assign({}, parks[index], row, { id: id, updated_at: new Date().toISOString() });
      writeParks(parks);
      return parks[index];
    },
    remove: function (id) {
      var parks = readParks();
      var kept = parks.filter(function (park) { return park.id !== id; });
      if (kept.length === parks.length) return false;
      writeParks(kept);
      return true;
    },
    setPublished: function (id, published) {
      return this.update(id, { published: published === true });
    },
    listPublished: function () {
      return readParks().filter(function (row) { return row.published === true; });
    }
  };
}

module.exports = {
  createApplicationStore: createApplicationStore,
  createParkFileStore: createParkFileStore,
  readApplications: readApplications,
  writeApplications: writeApplications
};
