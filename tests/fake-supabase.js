"use strict";

// A small stand-in for Supabase's PostgREST (/rest/v1) and Storage (/storage/v1) on a
// local port, for the tests of supabase-store.js and vercel-app.js. No network: it
// listens on 127.0.0.1 only. It answers just the requests those files make, and it
// refuses any request without the expected apikey header or with an Authorization
// header (the secret key is sent as apikey only).

var http = require("node:http");

function createFakeSupabase(secretKey) {
  var tables = { applications: [], admin_login_attempts: [], application_submit_attempts: [], parks: [] };
  var objects = new Map(); // "bucket/path" -> { type, bytes }
  var requests = [];
  var nextId = 1;

  function send(response, status, body, headers) {
    var payload = body === undefined ? "" : (Buffer.isBuffer(body) ? body : JSON.stringify(body));
    response.writeHead(status, Object.assign({ "Content-Type": "application/json" }, headers));
    response.end(payload);
  }

  function compare(column, left, right) {
    if (/_at$/.test(column) && left && right) {
      return new Date(left).getTime() - new Date(right).getTime();
    }
    return String(left) < String(right) ? -1 : String(left) > String(right) ? 1 : 0;
  }

  function ilike(value, pattern) {
    pattern = pattern.replace(/^"|"$/g, "");
    var expression = new RegExp("^" + pattern.split("*").map(function (part) {
      return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    }).join(".*") + "$", "i");
    return value !== null && value !== undefined && expression.test(String(value));
  }

  function matches(row, filters) {
    return filters.every(function (filter) {
      var value = row[filter.column];
      if (filter.op === "or") {
        return filter.value.some(function (part) { return matches(row, [part]); });
      }
      if (filter.op === "ilike") return ilike(value, filter.value);
      if (filter.op === "is") {
        return filter.value === "null" ? value === null || value === undefined : value === (filter.value === "true");
      }
      if (filter.op === "eq") return value !== null && value !== undefined && compare(filter.column, value, filter.value) === 0;
      if (filter.op === "gte") return compare(filter.column, value, filter.value) >= 0;
      if (filter.op === "lt") return compare(filter.column, value, filter.value) < 0;
      throw new Error("fake PostgREST: unsupported operator " + filter.op);
    });
  }

  function parseQuery(search) {
    var params = new URLSearchParams(search);
    var query = { filters: [], order: null, limit: null };
    params.forEach(function (value, key) {
      if (key === "select") return;
      if (key === "order") { query.order = value.split(",").map(function (part) { return part.split(".")[0]; }); return; }
      if (key === "limit") { query.limit = Number(value); return; }
      if (key === "offset") { query.offset = Number(value); return; }
      if (key === "or") {
        // or=(park_name.ilike."*x*",id.eq.5): split on commas outside quotes
        var parts = value.slice(1, -1).match(/(?:[^,"]+|"[^"]*")+/g) || [];
        query.filters.push({ op: "or", value: parts.map(function (part) {
          var pieces = /^([a-z_]+)\.([a-z]+)\.(.*)$/.exec(part);
          return { column: pieces[1], op: pieces[2], value: pieces[3] };
        }) });
        return;
      }
      var dot = value.indexOf(".");
      query.filters.push({ column: key, op: value.slice(0, dot), value: value.slice(dot + 1) });
    });
    return query;
  }

  function readBody(request) {
    return new Promise(function (resolve) {
      var chunks = [];
      request.on("data", function (chunk) { chunks.push(chunk); });
      request.on("end", function () { resolve(Buffer.concat(chunks)); });
    });
  }

  var server = http.createServer(async function (request, response) {
    var url = new URL(request.url, "http://127.0.0.1");
    var body = await readBody(request);
    requests.push({ method: request.method, path: url.pathname, search: url.search, headers: request.headers });
    if (request.headers.apikey !== secretKey || request.headers.authorization) {
      send(response, 401, { message: "Invalid API key" });
      return;
    }

    var rest = /^\/rest\/v1\/([a-z_]+)$/.exec(url.pathname);
    if (rest) {
      var table = tables[rest[1]];
      if (!table) return send(response, 404, { message: "no such table" });
      var query = parseQuery(url.search);
      var prefer = String(request.headers.prefer || "");
      if (request.method === "GET") {
        var rows = table.filter(function (row) { return matches(row, query.filters); });
        if (query.order) {
          rows = rows.slice().sort(function (a, b) {
            for (var column of query.order) {
              var difference = compare(column, a[column], b[column]);
              if (difference) return difference;
            }
            return 0;
          });
        }
        var total = rows.length;
        var offset = query.offset || 0;
        // Supabase's default: at most 1000 rows per request
        rows = rows.slice(offset, offset + Math.min(query.limit || 1000, 1000));
        var countHeaders = String(request.headers.prefer || "").indexOf("count=exact") !== -1
          ? { "Content-Range": (rows.length ? offset + "-" + (offset + rows.length - 1) : "*") + "/" + total } : {};
        return send(response, 200, rows, countHeaders);
      }
      if (request.method === "POST") {
        var input = JSON.parse(body.toString("utf8"));
        [].concat(input).forEach(function (row) {
          var stored = Object.assign({}, row);
          if (rest[1] !== "applications") stored.id = nextId++;
          if (rest[1] === "parks") stored.updated_at = stored.created_at || new Date().toISOString();
          else if (table.some(function (existing) { return existing.id === stored.id; })) throw new Error("duplicate id");
          if (!stored.created_at) stored.created_at = new Date().toISOString();
          if (rest[1] === "applications" && stored.decided_at === undefined) stored.decided_at = null;
          table.push(stored);
        });
        var created = table.slice(-[].concat(input).length);
        return send(response, 201, prefer.indexOf("return=minimal") !== -1 ? undefined : created);
      }
      if (request.method === "PATCH") {
        var change = JSON.parse(body.toString("utf8"));
        var changed = table.filter(function (row) { return matches(row, query.filters); });
        changed.forEach(function (row) { Object.assign(row, change); });
        if (prefer.indexOf("return=representation") !== -1) return send(response, 200, changed);
        return send(response, 204);
      }
      if (request.method === "DELETE") {
        var removed = table.filter(function (row) { return matches(row, query.filters); });
        tables[rest[1]] = table.filter(function (row) { return !matches(row, query.filters); });
        if (prefer.indexOf("return=representation") !== -1) return send(response, 200, removed);
        return send(response, 204);
      }
    }

    var object = /^\/storage\/v1\/object\/([a-z-]+)\/(.+)$/.exec(url.pathname);
    if (object) {
      var key = object[1] + "/" + decodeURIComponent(object[2]);
      if (request.method === "POST") {
        if (objects.has(key)) return send(response, 409, { message: "exists" });
        objects.set(key, { type: request.headers["content-type"], bytes: body });
        return send(response, 200, { Key: key });
      }
      if (request.method === "GET") {
        var found = objects.get(key);
        if (!found) return send(response, 404, { message: "not found" });
        response.writeHead(200, { "Content-Type": found.type });
        response.end(found.bytes);
        return;
      }
    }
    var bucket = /^\/storage\/v1\/object\/([a-z-]+)$/.exec(url.pathname);
    if (bucket && request.method === "DELETE") {
      JSON.parse(body.toString("utf8")).prefixes.forEach(function (prefix) { objects.delete(bucket[1] + "/" + prefix); });
      return send(response, 200, []);
    }
    send(response, 404, { message: "fake: not handled " + request.method + " " + url.pathname });
  });

  return new Promise(function (resolve) {
    server.listen(0, "127.0.0.1", function () {
      resolve({
        url: "http://127.0.0.1:" + server.address().port,
        tables: tables,
        objects: objects,
        requests: requests,
        close: function () {
          return new Promise(function (done) {
            server.close(done);
            if (server.closeAllConnections) server.closeAllConnections();
          });
        }
      });
    });
  });
}

module.exports = { createFakeSupabase: createFakeSupabase };
