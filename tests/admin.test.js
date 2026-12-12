"use strict";

// /admin: who may post a decision (NATH-001) and how a decision is recorded and
// emailed exactly once (NATH-002). The mail sender is always a stub.

var test = require("node:test");
var assert = require("node:assert/strict");
var support = require("./support");

async function harness(t, options) {
  var h = await support.createHarness(options);
  t.after(h.close);
  return h;
}

// ---------------------------------------------------------------- NATH-001

test("NATH-001: the admin page lets its own forms say where they came from", async function (t) {
  var h = await harness(t);
  var page = await h.adminGet("/admin");
  assert.equal(page.status, 200);
  // With "no-referrer" browsers post the decision forms with Origin: null.
  assert.equal(page.headers["referrer-policy"], "same-origin");
  // The sign-in prompt keeps the strict policy (and the existing server.test.js check).
  var prompt = await h.request("GET", "/admin");
  assert.equal(prompt.status, 401);
  assert.equal(prompt.headers["referrer-policy"], "no-referrer");
});

test("NATH-001: a decision from the admin page's own origin is accepted", async function (t) {
  var h = await harness(t);
  var id = h.seedApplication();
  var response = await h.decide(id, "approved");
  assert.equal(response.status, 303);
  assert.equal(response.headers.location, "/admin");
  assert.equal(h.records()[0].status, "approved");
});

test("NATH-001: Chrome, Edge and Safari send Origin: null from a no-referrer page; Sec-Fetch-Site proves it is the same origin", async function (t) {
  var h = await harness(t);
  var id = h.seedApplication();
  var response = await h.decide(id, "approved", { Origin: "null", "Sec-Fetch-Site": "same-origin" });
  assert.equal(response.status, 303, response.body);
  assert.equal(h.records()[0].status, "approved");
});

test("NATH-001: posts from another site are refused and change nothing", async function (t) {
  var h = await harness(t);
  var id = h.seedApplication();
  var attempts = [
    { Origin: "https://evil.example", "Sec-Fetch-Site": "cross-site" },
    { Origin: "https://evil.example" },
    // a forged header cannot make a foreign Origin look same-origin
    { Origin: "https://evil.example", "Sec-Fetch-Site": "same-origin" },
    // a foreign null (sandboxed iframe, data: page, another site's redirect)
    { Origin: "null", "Sec-Fetch-Site": "cross-site" },
    { Origin: "null", "Sec-Fetch-Site": "same-site" },
    { Origin: "null", "Sec-Fetch-Site": "none" },
    { Origin: "null" },
    // no browser evidence at all
    { Origin: undefined },
    { Origin: undefined, "Sec-Fetch-Site": "cross-site" },
    // the same host over the other scheme is another origin
    { Origin: "https://127.0.0.1:" + h.port }
  ];
  for (var i = 0; i < attempts.length; i += 1) {
    var response = await h.decide(id, "approved", attempts[i]);
    assert.equal(response.status, 403, "attempt " + i + " " + JSON.stringify(attempts[i]) + " got " + response.status);
  }
  assert.equal(h.mail.calls.length, 0, "no applicant email for a refused post");
  assert.equal(h.records()[0].status, "pending");
});

test("NATH-001: behind an HTTPS proxy the browser's https:// Origin matches", async function (t) {
  var h = await harness(t);
  var id = h.seedApplication();
  var host = "127.0.0.1:" + h.port;
  var wrongScheme = await h.decide(id, "approved", { Origin: "https://" + host });
  assert.equal(wrongScheme.status, 403, "without X-Forwarded-Proto the server is plain http");
  var response = await h.decide(id, "approved", { Origin: "https://" + host, "X-Forwarded-Proto": "https" });
  assert.equal(response.status, 303, response.body);
  assert.equal(h.records()[0].status, "approved");
});

test("NATH-001: a configured PARK_PUBLIC_URL is the site's own origin", async function (t) {
  var h = await harness(t, { config: { publicUrl: "https://parks.example.test" } });
  var id = h.seedApplication();
  var foreign = await h.decide(id, "approved", { Origin: "https://evil.example" });
  assert.equal(foreign.status, 403);
  var response = await h.decide(id, "approved", { Origin: "https://parks.example.test" });
  assert.equal(response.status, 303, response.body);
  assert.equal(h.records()[0].status, "approved");
});

test("NATH-001: sign-in is still required before the origin is even looked at", async function (t) {
  var h = await harness(t);
  var id = h.seedApplication();
  var response = await h.decide(id, "approved", { Authorization: "Basic " + Buffer.from("admin:wrong").toString("base64") });
  assert.equal(response.status, 401);
  assert.equal(h.records()[0].status, "pending");
});

// ---------------------------------------------------------------- NATH-002

test("NATH-002: approving emails the applicant once and records the decision", async function (t) {
  var h = await harness(t);
  var id = h.seedApplication({ email: "applicant@example.test", parkName: "Garden Park" });
  var response = await h.decide(id, "approved");
  assert.equal(response.status, 303);
  assert.equal(h.mail.calls.length, 1);
  var email = h.mail.calls[0].message;
  assert.deepEqual(email.to, ["applicant@example.test"]);
  assert.equal(email.subject, "Your park application was accepted");
  var record = h.records()[0];
  assert.equal(record.status, "approved");
  assert.ok(record.decidedAt);
});

test("NATH-002: declining emails the applicant once and records the decision", async function (t) {
  var h = await harness(t);
  var id = h.seedApplication();
  var response = await h.decide(id, "rejected");
  assert.equal(response.status, 303);
  assert.equal(h.mail.calls.length, 1);
  assert.equal(h.mail.calls[0].message.subject, "An update on your park application");
  assert.equal(h.records()[0].status, "rejected");
});

test("NATH-002: Approve and Decline fired together decide once: one email, one winner", async function (t) {
  var h = await harness(t);
  var id = h.seedApplication();
  h.mail.mode = "hold"; // the provider is slow: both clicks arrive while the first email is in flight

  var approve = h.decide(id, "approved");
  var decline = h.decide(id, "rejected");
  var loser = await support.within(Promise.race([approve, decline]), 1000,
    "the second decision should be refused at once; both are waiting for their emails");
  assert.equal(loser.status, 409, loser.body);
  assert.equal(h.mail.calls.length, 1, "only the winning decision sends an email");

  h.mail.releaseAll();
  var winner = await support.within(Promise.all([approve, decline]), 1000, "winner response");
  var statuses = winner.map(function (response) { return response.status; }).sort();
  assert.deepEqual(statuses, [303, 409]);

  var winningDecision = winner[0].status === 303 ? "approved" : "rejected";
  var record = h.records()[0];
  assert.equal(record.status, winningDecision);
  assert.equal(h.mail.calls.length, 1);
  assert.equal(h.mail.calls[0].message.subject,
    winningDecision === "approved" ? "Your park application was accepted" : "An update on your park application");
});

test("NATH-002: a double click on Approve sends one email", async function (t) {
  var h = await harness(t);
  var id = h.seedApplication();
  h.mail.mode = "hold";
  var first = h.decide(id, "approved");
  var second = h.decide(id, "approved");
  var refused = await support.within(Promise.race([first, second]), 1000, "the repeated click should be refused at once");
  assert.equal(refused.status, 409);
  h.mail.releaseAll();
  var both = await Promise.all([first, second]);
  assert.deepEqual(both.map(function (response) { return response.status; }).sort(), [303, 409]);
  assert.equal(h.mail.calls.length, 1);
});

test("NATH-002: an application that already has a decision cannot be decided again", async function (t) {
  var h = await harness(t);
  var id = h.seedApplication({ status: "approved", decidedAt: "2026-11-02T10:00:00.000Z" });
  var response = await h.decide(id, "rejected");
  assert.equal(response.status, 409);
  assert.equal(h.mail.calls.length, 0);
  assert.equal(h.records()[0].status, "approved");
});

test("NATH-002: when the decision email fails nothing is recorded and the admin can try again", async function (t) {
  var h = await harness(t);
  var id = h.seedApplication();
  h.mail.mode = "fail";
  var failed = await h.decide(id, "approved");
  assert.equal(failed.status, 502);
  assert.match(JSON.parse(failed.body).error, /No decision was recorded/);
  var record = h.records()[0];
  assert.equal(record.status, "pending");
  assert.equal(record.decidedAt, undefined);

  h.mail.mode = "auto";
  var retry = await h.decide(id, "approved");
  assert.equal(retry.status, 303);
  assert.equal(h.records()[0].status, "approved");
});

test("NATH-002: unknown applications and unknown decisions are refused", async function (t) {
  var h = await harness(t);
  var id = h.seedApplication();
  var missing = await h.decide("0".repeat(32), "approved");
  assert.equal(missing.status, 404);
  var invalid = await h.decide(id, "maybe");
  assert.equal(invalid.status, 400);
  assert.equal(h.mail.calls.length, 0);
  assert.equal(h.records()[0].status, "pending");
});

test("NATH-002: a new submission that arrives while a decision email is in flight is not erased", async function (t) {
  var h = await harness(t);
  var pendingId = h.seedApplication({ parkName: "Waiting Park" });
  h.mail.mode = "hold";

  var decision = h.decide(pendingId, "approved");
  await support.waitUntil(function () { return h.mail.calls.length === 1; }, "decision email to start");

  var submission = h.submit({ parkName: "Newcomer Park" });
  await support.waitUntil(function () { return h.mail.calls.length === 2; }, "review email to start");

  // the review email finishes first, then the slow decision email
  h.mail.release(h.mail.calls[1]);
  var submitted = await support.within(submission, 1000, "submission response");
  assert.equal(submitted.status, 201);
  h.mail.release(h.mail.calls[0]);
  var decided = await support.within(decision, 1000, "decision response");
  assert.equal(decided.status, 303);

  var records = h.records();
  assert.equal(records.length, 2, "the new application must still be saved");
  var waiting = records.find(function (record) { return record.parkName === "Waiting Park"; });
  var newcomer = records.find(function (record) { return record.parkName === "Newcomer Park"; });
  assert.equal(waiting.status, "approved");
  assert.equal(newcomer.status, "pending");
  assert.equal(newcomer.notificationStatus, "sent");
});

test("NATH-002: a decision made while a review email is in flight keeps the decision and the new status", async function (t) {
  var h = await harness(t);
  h.mail.mode = "hold";
  var submission = h.submit({ parkName: "Quick Park" });
  await support.waitUntil(function () { return h.mail.calls.length === 1; }, "review email to start");
  var id = h.records()[0].id;

  var decision = h.decide(id, "rejected");
  await support.waitUntil(function () { return h.mail.calls.length === 2; }, "decision email to start");
  h.mail.release(h.mail.calls[1]);
  assert.equal((await support.within(decision, 1000, "decision response")).status, 303);
  h.mail.release(h.mail.calls[0]);
  assert.equal((await support.within(submission, 1000, "submission response")).status, 201);

  var record = h.records()[0];
  assert.equal(record.status, "rejected");
  assert.equal(record.notificationStatus, "sent");
});

// ------------------------------------------------ NATH-021 and NATH-037 (photos on /admin)

var fs = require("node:fs");
var path = require("node:path");

function photo(bytes, fill) {
  var buffer = Buffer.alloc(bytes, fill || 0);
  buffer[0] = 0xff;
  buffer[1] = 0xd8;
  buffer[2] = 0xff;
  return buffer;
}

test("NATH-021: photos are saved as files; applications.json keeps only their names", async function (t) {
  var h = await harness(t);
  var bytes = photo(300 * 1024, 7);
  var response = await h.submit({ images: [{ name: "My Park (1).jpg", type: "image/jpeg", data: bytes.toString("base64") }] });
  assert.equal(response.status, 201, response.body);

  var record = h.records()[0];
  assert.equal(record.images.length, 1);
  assert.deepEqual(Object.keys(record.images[0]).sort(), ["file", "name", "size", "type"]);
  assert.equal(record.images[0].name, "My Park (1).jpg");
  assert.equal(record.images[0].file, "0-My_Park__1_.jpg");
  assert.equal(record.images[0].size, bytes.length);
  var onDisk = fs.readFileSync(path.join(h.directory, "photos", record.id, record.images[0].file));
  assert.deepEqual(onDisk, bytes);
  assert.ok(fs.statSync(h.file).size < 4096, "applications.json holds no photo data");

  // the review email still carries the photo
  var attachment = h.mail.calls[0].message.attachments[0];
  assert.equal(attachment.filename, "My Park (1).jpg");
  assert.equal(attachment.content, bytes.toString("base64"));
});

test("NATH-021: /admin stays small and links its photos instead of embedding them", async function (t) {
  var h = await harness(t);
  for (var i = 0; i < 3; i += 1) {
    var data = photo(3 * 1024 * 1024, i + 1).toString("base64");
    var response = await h.submit({ parkName: "Park " + i, images: [{ name: "p" + i + ".jpg", type: "image/jpeg", data: data }] });
    assert.equal(response.status, 201, response.body);
  }
  var page = await h.adminGet("/admin");
  assert.equal(page.status, 200);
  assert.ok(page.raw.length < 30 * 1024, "the page is " + page.raw.length + " bytes");
  assert.doesNotMatch(page.body, /data:image/);
  assert.doesNotMatch(page.body, /base64/);
  var record = h.records()[0];
  assert.ok(page.body.includes('src="/admin/applications/' + record.id + '/photos/0"'));
  assert.ok(page.body.includes('<a href="/admin/applications/' + record.id + '/photos/0" target="_blank" rel="noopener">'));
});

test("NATH-037: a photo link on /admin opens the photo, for the admin only", async function (t) {
  var h = await harness(t);
  var bytes = photo(50 * 1024, 9);
  await h.submit({ images: [
    { name: "a.jpg", type: "image/jpeg", data: bytes.toString("base64") },
    { name: "b.png", type: "image/png", data: Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.alloc(100)]).toString("base64") }
  ] });
  var id = h.records()[0].id;

  var first = await h.adminGet("/admin/applications/" + id + "/photos/0");
  assert.equal(first.status, 200);
  assert.equal(first.headers["content-type"], "image/jpeg");
  assert.equal(first.headers["cache-control"], "private, no-store");
  assert.equal(first.headers["x-content-type-options"], "nosniff");
  assert.deepEqual(first.raw, bytes);
  var second = await h.adminGet("/admin/applications/" + id + "/photos/1");
  assert.equal(second.headers["content-type"], "image/png");

  var anonymous = await h.request("GET", "/admin/applications/" + id + "/photos/0");
  assert.equal(anonymous.status, 401);
  assert.equal(anonymous.raw.length < 100, true);

  assert.equal((await h.adminGet("/admin/applications/" + id + "/photos/2")).status, 404);
  assert.equal((await h.adminGet("/admin/applications/" + "f".repeat(32) + "/photos/0")).status, 404);
  assert.equal((await h.adminGet("/admin/applications/" + id + "/photos/..%2F..%2Fapplications.json")).status, 404);
  assert.equal((await h.adminGet("/admin/applications/" + id + "/photos/00x")).status, 404);
});

test("NATH-021: a record whose photo file name was tampered with is not served", async function (t) {
  var h = await harness(t);
  fs.writeFileSync(path.join(h.directory, "secret.txt"), "not a photo");
  var id = h.seedApplication({ images: [{ name: "x.jpg", type: "image/jpeg", size: 3, file: "../../secret.txt" }] });
  assert.equal((await h.adminGet("/admin/applications/" + id + "/photos/0")).status, 404);
  var other = h.seedApplication({ images: [{ name: "x.jpg", type: "text/html", size: 3, file: "0-x.jpg" }] });
  assert.equal((await h.adminGet("/admin/applications/" + other + "/photos/0")).status, 404);
});

test("NATH-021: photos saved the old way (inside the JSON) still show", async function (t) {
  var h = await harness(t);
  var bytes = photo(2048, 3);
  var id = h.seedApplication({ images: [{ name: "old.jpg", type: "image/jpeg", data: bytes.toString("base64") }] });
  var page = await h.adminGet("/admin");
  assert.ok(page.body.includes('src="/admin/applications/' + id + '/photos/0"'));
  assert.doesNotMatch(page.body, /base64/);
  var served = await h.adminGet("/admin/applications/" + id + "/photos/0");
  assert.equal(served.status, 200);
  assert.deepEqual(served.raw, bytes);
});

test("NATH-021: a save that fails leaves no photo files behind", async function (t) {
  var h = await harness(t);
  fs.mkdirSync(h.file + ".tmp"); // the temporary file cannot be written, so the save fails
  var response = await h.submit({ images: [{ name: "a.jpg", type: "image/jpeg", data: photo(1024).toString("base64") }] });
  assert.equal(response.status, 500);
  assert.equal(JSON.parse(response.body).error, "The application could not be saved. Please try again later.");
  var photosFolder = path.join(h.directory, "photos");
  assert.deepEqual(fs.existsSync(photosFolder) ? fs.readdirSync(photosFolder) : [], []);
  assert.equal(h.mail.calls.length, 0, "no email for an application that was not saved");
});

test("NATH-037: the status label says Declined, like the button and the result line", async function (t) {
  var h = await harness(t);
  var pending = h.seedApplication({ parkName: "Pending Park" });
  var declined = h.seedApplication({ parkName: "Declined Park", status: "rejected", decidedAt: "2026-11-02T10:00:00.000Z" });
  var approved = h.seedApplication({ parkName: "Approved Park", status: "approved", decidedAt: "2026-11-02T10:00:00.000Z" });
  var page = (await h.adminGet("/admin")).body;
  assert.match(page, /<span class="status status--rejected">declined<\/span>/);
  assert.match(page, /<span class="status status--approved">approved<\/span>/);
  assert.match(page, /<span class="status status--pending">pending<\/span>/);
  assert.match(page, /Decision: Declined/);
  assert.match(page, />Decline<\/button>/);
  assert.doesNotMatch(page, /rejected<\/span>/);
  assert.ok(pending && declined && approved);
});
