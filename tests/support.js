"use strict";

// Shared helpers for the node:test suites in this folder.
// Nothing here talks to Resend or any other live service: the mail sender is a stub
// the test controls, the administrator signs in with a random test passkey, and the
// application data lives in a temporary folder.

var crypto = require("node:crypto");
var fs = require("node:fs");
var http = require("node:http");
var os = require("node:os");
var path = require("node:path");
var backend = require("../server");

// A mail sender with the same shape as the real one: (message, callback).
// mode "auto"  answers at once, "hold" keeps every call until released,
// "fail" answers every call with a provider error.
function createMailStub() {
  var stub = {
    calls: [],
    mode: "auto",
    delayFor: null,
    send: function (message, callback) {
      var entry = { message: message, callback: callback, done: false };
      stub.calls.push(entry);
      if (stub.mode === "hold") return;
      var delay = stub.delayFor ? stub.delayFor(stub.calls.length - 1) : 0;
      setTimeout(function () {
        stub.release(entry, stub.mode === "fail" ? new Error("Email provider returned status 500.") : null);
      }, delay);
    },
    release: function (entry, error) {
      if (entry.done) return;
      entry.done = true;
      entry.callback(error || null);
    },
    releaseAll: function () {
      stub.calls.forEach(function (entry) { stub.release(entry); });
    },
    sentTo: function (address) {
      return stub.calls.filter(function (entry) {
        return (entry.message.to || []).indexOf(address) !== -1;
      });
    }
  };
  return stub;
}

function waitUntil(condition, label, timeoutMs) {
  var deadline = Date.now() + (timeoutMs || 2000);
  return new Promise(function (resolve, reject) {
    (function poll() {
      if (condition()) return resolve();
      if (Date.now() > deadline) return reject(new Error("Timed out waiting for: " + label));
      setTimeout(poll, 5);
    })();
  });
}

// Resolves with the promise's value, or rejects with a clear message when it is
// still pending after ms (so a bug that leaves a request hanging fails fast).
function within(promise, ms, label) {
  return new Promise(function (resolve, reject) {
    var timer = setTimeout(function () { reject(new Error("Still waiting after " + ms + " ms: " + label)); }, ms);
    promise.then(function (value) { clearTimeout(timer); resolve(value); }, function (error) { clearTimeout(timer); reject(error); });
  });
}

function validBody(overrides) {
  return Object.assign({
    email: "neighbor@example.test",
    parkName: "Garden Park",
    address: "1 Park Way",
    amenities: [],
    images: []
  }, overrides);
}

function jpegBase64(bytes) {
  var buffer = Buffer.alloc(bytes);
  buffer[0] = 0xff;
  buffer[1] = 0xd8;
  buffer[2] = 0xff;
  return buffer.toString("base64");
}

function cookieFrom(response, name) {
  var cookies = [].concat(response.headers["set-cookie"] || []);
  var cookie = cookies.find(function (value) { return value.indexOf(name + "=") === 0; });
  return cookie ? cookie.split(";")[0] : "";
}

function createHarness(options) {
  options = options || {};
  var directory = fs.mkdtempSync(path.join(os.tmpdir(), "park-map-test-"));
  var file = path.join(directory, "applications.json");
  fs.writeFileSync(file, "[]");
  var adminPasskey = "test-passkey-" + crypto.randomBytes(16).toString("hex");
  var mail = createMailStub();
  var server = backend.createServer({
    applicationsFile: file,
    parksFile: path.join(directory, "parks.json"),
    sendEmail: mail.send,
    config: Object.assign({
      adminPasskey: adminPasskey,
      cookieSecure: false,
      publicUrl: "",
      trustProxy: 0,
      from: "parks@example.test",
      reviewEmail: "review@example.test"
    }, options.config)
  });

  return new Promise(function (resolve) {
    server.listen(0, "127.0.0.1", function () {
      var port = server.address().port;
      var harness = {
        port: port,
        origin: "http://127.0.0.1:" + port,
        file: file,
        directory: directory,
        mail: mail,
        adminPasskey: adminPasskey,

        request: function (method, pathname, requestOptions) {
          requestOptions = requestOptions || {};
          var headers = {};
          Object.keys(requestOptions.headers || {}).forEach(function (name) {
            if (requestOptions.headers[name] !== undefined) headers[name] = requestOptions.headers[name];
          });
          var body = requestOptions.body;
          if (body !== undefined && !Buffer.isBuffer(body)) body = Buffer.from(String(body));
          if (body !== undefined) headers["Content-Length"] = body.length;
          return new Promise(function (resolveRequest, rejectRequest) {
            var request = http.request({
              host: "127.0.0.1",
              port: port,
              method: method,
              path: pathname,
              headers: headers,
              agent: false
            }, function (response) {
              var chunks = [];
              response.on("data", function (chunk) { chunks.push(chunk); });
              response.on("end", function () {
                var raw = Buffer.concat(chunks);
                resolveRequest({
                  status: response.statusCode,
                  headers: response.headers,
                  raw: raw,
                  body: raw.toString("utf8")
                });
              });
            });
            request.on("error", rejectRequest);
            request.end(body);
          });
        },

        // POST /admin/login as the sign-in page does: first its form (for the CSRF
        // cookie and token), then the passkey. Resolves with the response.
        login: function (passkey, headers) {
          return harness.request("GET", "/admin/login", { headers: headers }).then(function (form) {
            var token = /name="csrfToken" value="([a-f0-9]{64})"/.exec(form.body)[1];
            return harness.request("POST", "/admin/login", {
              headers: Object.assign({
                Cookie: cookieFrom(form, "park_login_csrf"),
                "Content-Type": "application/x-www-form-urlencoded",
                Origin: harness.origin
              }, headers),
              body: "csrfToken=" + token + "&passkey=" + encodeURIComponent(passkey)
            });
          });
        },

        // The signed-in administrator's session cookie and the CSRF token its forms
        // carry. Signed in once per harness.
        session: function () {
          if (!harness.sessionPromise) {
            harness.sessionPromise = harness.login(adminPasskey).then(function (response) {
              if (response.status !== 303) throw new Error("Test sign-in failed: " + response.status);
              var cookie = cookieFrom(response, "park_admin_session");
              return harness.request("GET", "/admin", { headers: { Cookie: cookie } }).then(function (page) {
                return { cookie: cookie, csrfToken: /name="csrfToken" value="([a-f0-9]{64})"/.exec(page.body)[1] };
              });
            });
          }
          return harness.sessionPromise;
        },

        // GET (or HEAD) /admin or any admin path as the signed-in administrator
        adminGet: function (pathname, headers, method) {
          return harness.session().then(function (session) {
            return harness.request(method || "GET", pathname || "/admin", {
              headers: Object.assign({ Cookie: session.cookie }, headers)
            });
          });
        },

        // POST /api/applications with a valid body (override fields as needed)
        submit: function (overrides, headers) {
          return harness.request("POST", "/api/applications", {
            headers: Object.assign({ "Content-Type": "application/json" }, headers),
            body: JSON.stringify(validBody(overrides))
          });
        },

        // The approve/decline form post, as the admin page sends it. By default it
        // carries the page's own Origin; pass { Origin: undefined } to drop it.
        decide: function (id, decision, headers, pathname) {
          return harness.session().then(function (session) {
            return harness.request("POST", pathname || "/admin/applications/" + id + "/decision", {
              headers: Object.assign({
                Cookie: session.cookie,
                "Content-Type": "application/x-www-form-urlencoded",
                Origin: harness.origin
              }, headers),
              body: "decision=" + decision + "&csrfToken=" + session.csrfToken
            });
          });
        },

        records: function () {
          return JSON.parse(fs.readFileSync(file, "utf8"));
        },

        seedApplication: function (overrides) {
          var records = harness.records();
          var record = Object.assign({
            id: crypto.randomBytes(16).toString("hex"),
            email: "applicant@example.test",
            parkName: "Seeded Park",
            address: "2 Park Way",
            latitude: "",
            longitude: "",
            amenities: [],
            otherAmenity: "",
            images: [],
            status: "pending",
            notificationStatus: "sent",
            createdAt: "2026-11-01T12:00:00.000Z"
          }, overrides);
          records.push(record);
          fs.writeFileSync(file, JSON.stringify(records, null, 2));
          return record.id;
        },

        close: function () {
          mail.releaseAll();
          return new Promise(function (resolveClose) {
            server.close(function () {
              fs.rmSync(directory, { recursive: true, force: true });
              resolveClose();
            });
            if (server.closeAllConnections) server.closeAllConnections();
          });
        }
      };
      resolve(harness);
    });
  });
}

module.exports = {
  createHarness: createHarness,
  createMailStub: createMailStub,
  jpegBase64: jpegBase64,
  validBody: validBody,
  waitUntil: waitUntil,
  within: within
};
