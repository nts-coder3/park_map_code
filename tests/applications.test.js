"use strict";

// POST /api/applications: nothing saved is ever lost (NATH-002), big photos
// (NATH-006), the rate limit (NATH-009) and a failing review email (NATH-015).
// The mail sender is always a stub.

var test = require("node:test");
var assert = require("node:assert/strict");
var crypto = require("node:crypto");
var support = require("./support");
var backend = require("../server");

async function harness(t, options) {
  var h = await support.createHarness(options);
  t.after(h.close);
  return h;
}

// ---------------------------------------------------------------- NATH-002

test("NATH-002: two overlapping submissions are both kept, whichever email finishes first", async function (t) {
  var h = await harness(t);
  h.mail.mode = "hold";

  var first = h.submit({ parkName: "First Park", email: "first@example.test" });
  await support.waitUntil(function () { return h.mail.calls.length === 1; }, "first review email");
  var second = h.submit({ parkName: "Second Park", email: "second@example.test" });
  await support.waitUntil(function () { return h.mail.calls.length === 2; }, "second review email");

  // the later submission's email returns first, then the earlier one's
  h.mail.release(h.mail.calls[1]);
  assert.equal((await support.within(second, 1000, "second response")).status, 201);
  h.mail.release(h.mail.calls[0]);
  assert.equal((await support.within(first, 1000, "first response")).status, 201);

  var records = h.records();
  assert.deepEqual(records.map(function (record) { return record.parkName; }).sort(), ["First Park", "Second Park"]);
  records.forEach(function (record) {
    assert.equal(record.notificationStatus, "sent", record.parkName);
    assert.equal(record.status, "pending");
  });
});

test("NATH-002: 25 submissions with scrambled email times are all kept", async function (t) {
  // 25 different visitors, so the per-visitor limit does not get in the way
  var h = await harness(t, { config: { trustProxy: 1 } });
  // finish in a different order from the one they started in
  h.mail.delayFor = function (index) { return (index * 7) % 13; };
  var responses = await Promise.all(Array.from({ length: 25 }, function (_, index) {
    return h.submit({ parkName: "Park " + index, email: "p" + index + "@example.test" },
      { "X-Forwarded-For": "198.51.100." + index });
  }));
  responses.forEach(function (response) { assert.equal(response.status, 201, response.body); });

  var records = h.records();
  assert.equal(records.length, 25);
  assert.equal(new Set(records.map(function (record) { return record.id; })).size, 25);
  records.forEach(function (record) { assert.equal(record.notificationStatus, "sent", record.parkName); });
});

// ---------------------------------------------------------------- NATH-015

test("NATH-015: an application that is saved but whose review email failed is a success for the applicant", async function (t) {
  var h = await harness(t);
  h.mail.mode = "fail";
  var response = await h.submit({ parkName: "Unlucky Park" });
  assert.equal(response.status, 201, response.body);
  assert.ok(JSON.parse(response.body).id);
  var records = h.records();
  assert.equal(records.length, 1);
  assert.equal(records[0].notificationStatus, "failed", "the admin page still shows the failed notice");
  var admin = await h.adminGet("/admin");
  assert.match(admin.body, /The review email could not be sent\. This application is still saved\./);
});

// ---------------------------------------------------------------- NATH-006

test("NATH-006: a 3.5 MB photo is accepted (the form promises 4 MB each)", async function (t) {
  var h = await harness(t);
  var response = await h.submit({
    images: [{ name: "big.jpg", type: "image/jpeg", data: support.jpegBase64(3.5 * 1024 * 1024) }]
  });
  assert.equal(response.status, 201, response.body.slice(0, 200));
  assert.equal(h.records().length, 1);
});

test("NATH-006: the largest allowed photos (4 MB each, 10 MB in all) are accepted", async function (t) {
  var h = await harness(t);
  var response = await h.submit({
    images: [
      { name: "a.jpg", type: "image/jpeg", data: support.jpegBase64(4 * 1024 * 1024) },
      { name: "b.jpg", type: "image/jpeg", data: support.jpegBase64(4 * 1024 * 1024) },
      { name: "c.jpg", type: "image/jpeg", data: support.jpegBase64(2 * 1024 * 1024) }
    ]
  });
  assert.equal(response.status, 201, response.body.slice(0, 200));
});

test("NATH-006: a photo over 4 MB is refused with the size message, not a stack error", async function (t) {
  var h = await harness(t);
  var response = await h.submit({
    images: [{ name: "huge.jpg", type: "image/jpeg", data: support.jpegBase64(4 * 1024 * 1024 + 1) }]
  });
  assert.equal(response.status, 400);
  assert.match(JSON.parse(response.body).error, /no larger than 4 MB/);
});

test("NATH-006: base64 that is not base64 is still refused", function () {
  var base = { email: "n@example.test", parkName: "P", address: "1 Park Way" };
  var bad = ["ab", "abc=d", "ab==cd", "a===", "====", "ab c=", "ab\n==", "ZmFrZQ=", "ZmFrZQ"];
  bad.forEach(function (data) {
    assert.throws(function () {
      backend.validateApplication(Object.assign({ images: [{ name: "x.png", type: "image/png", data: data }] }, base));
    }, /valid JPG, PNG, GIF, or WebP/, JSON.stringify(data));
  });
  // empty data is not an image either
  assert.throws(function () {
    backend.validateApplication(Object.assign({ images: [{ name: "x.png", type: "image/png", data: "" }] }, base));
  }, /valid image/);
});

test("NATH-006: an unexpected failure is logged and the applicant sees a generic message, not the raw error", async function (t) {
  var h = await harness(t);
  var realRandomBytes = crypto.randomBytes;
  var realConsoleError = console.error;
  var logged = [];
  console.error = function () { logged.push(Array.prototype.join.call(arguments, " ")); };
  crypto.randomBytes = function () { throw new RangeError("Maximum call stack size exceeded"); };
  var response;
  try {
    response = await h.submit();
  } finally {
    crypto.randomBytes = realRandomBytes;
    console.error = realConsoleError;
  }
  assert.equal(response.status, 500);
  assert.doesNotMatch(response.body, /call stack/i);
  assert.equal(JSON.parse(response.body).error, "The application could not be saved. Please try again later.");
  assert.ok(logged.some(function (line) { return /Maximum call stack/.test(line); }), "the real error is logged");
  assert.equal(h.records().length, 0);
});

test("NATH-006: ordinary validation messages still reach the applicant", async function (t) {
  var h = await harness(t);
  var response = await h.submit({ parkName: "x".repeat(121) });
  assert.equal(response.status, 400);
  assert.equal(JSON.parse(response.body).error, "Enter a park name no longer than 120 characters.");
  var broken = await h.request("POST", "/api/applications", {
    headers: { "Content-Type": "application/json" },
    body: "{not json"
  });
  assert.equal(broken.status, 400);
  assert.equal(JSON.parse(broken.body).error, "The application data is invalid.");
});

// ---------------------------------------------------------------- NATH-009

function submitFrom(h, address, overrides) {
  return h.submit(overrides, { "X-Forwarded-For": address });
}

test("NATH-009: refused attempts do not use up the visitor's five", async function (t) {
  var h = await harness(t);
  for (var i = 0; i < 4; i += 1) {
    var refused = await h.submit({ parkName: "x".repeat(121) });
    assert.equal(refused.status, 400);
  }
  for (var j = 0; j < 5; j += 1) {
    var accepted = await h.submit({ parkName: "Park " + j });
    assert.equal(accepted.status, 201, "good attempt " + j + ": " + accepted.body);
  }
  var sixth = await h.submit({ parkName: "Park 6" });
  assert.equal(sixth.status, 429);
});

test("NATH-009: a flood of refused attempts is still stopped, at a higher ceiling", async function (t) {
  var h = await harness(t);
  var last;
  for (var i = 0; i < 31; i += 1) {
    last = await h.submit({ parkName: "x".repeat(121) });
  }
  assert.equal(last.status, 429);
});

test("NATH-009: behind the host's proxy each visitor has their own five", async function (t) {
  var h = await harness(t, { config: { trustProxy: 1 } });
  for (var i = 0; i < 5; i += 1) {
    assert.equal((await submitFrom(h, "198.51.100.1", { parkName: "A" + i })).status, 201);
  }
  assert.equal((await submitFrom(h, "198.51.100.1", { parkName: "A6" })).status, 429, "visitor A is over the limit");
  assert.equal((await submitFrom(h, "198.51.100.2", { parkName: "B1" })).status, 201, "visitor B is not");
});

test("NATH-009: a visitor cannot dodge the limit by adding their own X-Forwarded-For entries", async function (t) {
  var h = await harness(t, { config: { trustProxy: 1 } });
  for (var i = 0; i < 5; i += 1) {
    // the proxy appends the real address on the right; the visitor controls only the left
    var response = await submitFrom(h, "10.0." + i + ".1, 198.51.100.7", { parkName: "A" + i });
    assert.equal(response.status, 201);
  }
  var sixth = await submitFrom(h, "10.0.99.1, 198.51.100.7", { parkName: "A6" });
  assert.equal(sixth.status, 429);
});

test("NATH-009: without a trusted proxy X-Forwarded-For is ignored", async function (t) {
  var h = await harness(t);
  for (var i = 0; i < 5; i += 1) {
    assert.equal((await submitFrom(h, "198.51.100." + i, { parkName: "A" + i })).status, 201);
  }
  assert.equal((await submitFrom(h, "198.51.100.200", { parkName: "A6" })).status, 429);
});

test("NATH-009: the limit lifts after the 15-minute window and old entries are dropped", function () {
  var limiter = backend.createRateLimiter(2, 1000);
  var now = 1000000;
  assert.equal(limiter.take("a", now), true);
  assert.equal(limiter.take("a", now + 1), true);
  assert.equal(limiter.take("a", now + 2), false);
  assert.equal(limiter.isFull("a", now + 2), true);
  assert.equal(limiter.take("b", now + 3), true);
  assert.equal(limiter.size(), 2);
  assert.equal(limiter.isFull("a", now + 1500), false);
  assert.equal(limiter.take("a", now + 1500), true);
  // both entries for "b" have expired by now and the map no longer holds it
  assert.equal(limiter.size(), 1);
});
