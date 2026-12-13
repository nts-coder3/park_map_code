"use strict";

// Parks: the admin's park editor (/admin/parks) and the public list the map reads
// (/parks.json). Used by park-app.js on both hosts.
//
// A park record has the columns of the Supabase table public.parks
// (supabase/migrations/20261212000000_parks_from_spreadsheet.sql), which follow the
// "All Parks" tab of Bay_Area_Park_Data_6.1.xlsx. Where they are kept:
//   Vercel     Supabase table parks (supabase-store.js createSupabaseParkStore)
//   server.js  data/parks.json (file-store.js createParkFileStore); it starts empty,
//              and while it is empty the map shows its built-in parks.
//
// A park store answers (with a value or a Promise):
//   list({ q, city, status, published, offset, limit }) -> { rows, total }
//   facets() -> { cities: [...], statuses: [...] }
//   get(id) -> row or null          create(row) -> row
//   update(id, row) -> row or null  remove(id) -> true / false
//   setPublished(id, bool) -> row or null
//   listPublished() -> rows (only the columns PUBLIC_COLUMNS names)

var querystring = require("querystring");

var PAGE_SIZE = 25;

// The 47 amenity flags, named as in the workbook's "All Amenities" tab.
var AMENITIES = [
  ["has_amphitheater_stage", "Amphitheater / Stage"],
  ["has_amusement_ride", "Amusement Ride"],
  ["has_archaeological_site", "Archaeological Site"],
  ["has_athletic_field", "Athletic Field"],
  ["has_baseball_field", "Baseball Field"],
  ["has_basketball_court", "Basketball Court"],
  ["has_bbq_grill", "BBQ Grill"],
  ["has_beach", "Beach"],
  ["has_bike_rack", "Bike Rack"],
  ["has_bmx_bike_course", "BMX Bike Course"],
  ["has_boat_dock_house", "Boat Dock"],
  ["has_bocceball_court", "Bocceball Court"],
  ["has_decorative_fountain", "Decorative Fountain"],
  ["has_dog_park", "Dog Park"],
  ["has_drinking_fountain", "Drinking Fountain"],
  ["has_football_field", "Football Field"],
  ["has_frisbee", "Frisbee"],
  ["has_futsal", "Futsal"],
  ["has_game_tables", "Game Tables"],
  ["has_gateway_arbor_monument", "Gateway Arbor / Monument"],
  ["has_handball_court", "Handball Court"],
  ["has_hillside_slide", "Hillside Slide"],
  ["has_horseshoe_court", "Horseshoe Court"],
  ["has_multiple_uses", "Multiple Uses"],
  ["has_ornamental_gardens", "Ornamental Gardens"],
  ["has_outdoor_gym", "Outdoor Gym"],
  ["has_parcourse", "Parcourse"],
  ["has_parking", "Parking"],
  ["has_pickleball", "Pickleball"],
  ["has_picnic_area", "Picnic Area"],
  ["has_ping_pong_table", "Ping Pong Table"],
  ["has_playground", "Playground"],
  ["has_public_art_installation", "Public Art Installation"],
  ["has_restroom", "Restroom"],
  ["has_sand_play_area", "Sand Play Area"],
  ["has_skate_park", "Skate Park"],
  ["has_soccer_field", "Soccer Field"],
  ["has_softball_field", "Softball Field"],
  ["has_swimming_pool", "Swimming Pool"],
  ["has_tee_ball", "Tee-Ball"],
  ["has_tennis_court", "Tennis Court"],
  ["has_tetherball_court", "Tetherball Court"],
  ["has_track", "Track"],
  ["has_vista_point", "Vista Point"],
  ["has_volleyball_court", "Volleyball Court"],
  ["has_water_play_feature", "Water Play Feature"],
  ["has_waterbody", "Waterbody"]
].map(function (pair) { return { field: pair[0], label: pair[1] }; });

// The editable columns, in the form's groups. type: text, number (>= 0), integer
// (>= 0), coordinate, url (http/https), flag (yes / no / unknown), published.
var GROUPS = [
  { title: "Basics", fields: [
    { name: "city", label: "City", type: "text", required: true, max: 80 },
    { name: "park_location_id", label: "Park location ID", type: "text", required: true, max: 300 },
    { name: "park_name", label: "Park name", type: "text", required: true, max: 200 },
    { name: "park_category", label: "Category", type: "text", required: true, max: 120 },
    { name: "address", label: "Address", type: "text", max: 300 },
    { name: "latitude", label: "Latitude", type: "coordinate", required: true, min: -90, maxValue: 90 },
    { name: "longitude", label: "Longitude", type: "coordinate", required: true, min: -180, maxValue: 180 },
    { name: "status", label: "Status", type: "text", max: 60, hint: "For example Open, Closed or Future Park." },
    { name: "published", label: "Show on the public map", type: "published" }
  ] },
  { title: "Codes and acres", fields: [
    { name: "park_type_code", label: "Park type code", type: "text", max: 60 },
    { name: "park_class_code", label: "Park class code", type: "text", max: 60 },
    { name: "subclass_code", label: "Subclass code", type: "text", max: 60 },
    { name: "total_acres", label: "Total acres", type: "number" },
    { name: "developed_acres", label: "Developed acres", type: "number" },
    { name: "undeveloped_acres", label: "Undeveloped acres", type: "number" },
    { name: "open_space_acres", label: "Open space acres", type: "number" },
    { name: "water_acres", label: "Water acres", type: "number" }
  ] },
  { title: "Districts", fields: [
    { name: "council_district", label: "Council district", type: "text", max: 120 },
    { name: "park_district", label: "Park district", type: "text", max: 120 },
    { name: "planning_area", label: "Planning area", type: "text", max: 120 }
  ] },
  { title: "Links", fields: [
    { name: "park_page_url", label: "Park page URL", type: "url" },
    { name: "google_maps_search_url", label: "Google Maps search URL", type: "url" }
  ] },
  { title: "Amenities", amenities: true, fields: AMENITIES.map(function (amenity) {
    return { name: amenity.field, label: amenity.label, type: "flag" };
  }) },
  { title: "Source notes", fields: [
    { name: "amenities_present", label: "Amenities as listed by the source", type: "text", max: 2000, hint: "Separated by semicolons, for example Playground 2-5; Picnic Area." },
    { name: "amenity_asset_count", label: "Amenity asset count", type: "integer" },
    { name: "coordinate_source", label: "Coordinate source", type: "text", max: 200 },
    { name: "coordinate_verified", label: "Coordinates verified", type: "flag" },
    { name: "source_facility_type", label: "Source facility type", type: "text", max: 200 },
    { name: "address_source", label: "Address source", type: "text", max: 200 },
    { name: "address_status", label: "Address status", type: "text", max: 200 }
  ] }
];

var FIELDS = [];
GROUPS.forEach(function (group) { FIELDS = FIELDS.concat(group.fields); });

// The columns /parks.json needs.
var PUBLIC_COLUMNS = ["id", "city", "park_name", "park_category", "address", "latitude", "longitude",
  "park_page_url", "amenities_present"].concat(AMENITIES.map(function (amenity) { return amenity.field; }));

var REGIONS = {
  "san jose": "South Bay",
  "santa clara": "South Bay",
  "palo alto": "Peninsula",
  "san francisco": "San Francisco",
  "oakland": "East Bay",
  "berkeley": "East Bay"
};

class ParkValidationError extends Error {
  constructor(errors) {
    super("The park has errors.");
    this.errors = errors;
  }
}

function singleLine(value) {
  return String(value === undefined || value === null ? "" : value)
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").trim();
}

function formValue(form, name) {
  var value = form[name];
  if (Array.isArray(value)) value = value[value.length - 1];
  return value === undefined || value === null ? "" : String(value);
}

var DECIMAL = /^-?\d{1,4}(?:\.\d{1,15})?$/;

// Checks a submitted park form (field name -> string, as the form posts it) and
// returns the row to save, or throws ParkValidationError with one message per field.
// The checks match the table's own: required fields, coordinate ranges, acres and
// counts not negative, links starting with http:// or https://.
function validatePark(form) {
  form = form || {};
  var errors = {};
  var row = {};
  FIELDS.forEach(function (field) {
    var raw = singleLine(formValue(form, field.name));
    if (field.type === "published") {
      row.published = raw === "on" || raw === "true" || raw === "1" || raw === "yes";
      return;
    }
    if (field.type === "flag") {
      var flag = raw.toLowerCase();
      if (flag === "yes" || flag === "true") row[field.name] = true;
      else if (flag === "no" || flag === "false") row[field.name] = false;
      else if (flag === "" || flag === "unknown") row[field.name] = null;
      else errors[field.name] = field.label + ": choose Yes, No or Unknown.";
      return;
    }
    if (!raw) {
      if (field.required) errors[field.name] = field.label + " is required.";
      row[field.name] = null;
      return;
    }
    if (field.type === "text") {
      if (raw.length > field.max) errors[field.name] = field.label + " must be " + field.max + " characters or fewer.";
      row[field.name] = raw;
      return;
    }
    if (field.type === "coordinate") {
      var coordinate = Number(raw);
      if (!DECIMAL.test(raw) || coordinate < field.min || coordinate > field.maxValue) {
        errors[field.name] = field.label + " must be a number between " + field.min + " and " + field.maxValue + ".";
      }
      row[field.name] = coordinate;
      return;
    }
    if (field.type === "number" || field.type === "integer") {
      var number = Number(raw);
      var pattern = field.type === "integer" ? /^\d{1,9}$/ : /^\d{1,9}(?:\.\d{1,6})?$/;
      if (!pattern.test(raw) || !Number.isFinite(number) || number < 0) {
        errors[field.name] = field.label + (field.type === "integer"
          ? " must be a whole number, 0 or more." : " must be a number, 0 or more.");
      }
      row[field.name] = number;
      return;
    }
    if (field.type === "url") {
      var valid = false;
      if (raw.length <= 2000 && /^https?:\/\//i.test(raw)) {
        try {
          var parsed = new URL(raw);
          valid = (parsed.protocol === "http:" || parsed.protocol === "https:") && Boolean(parsed.hostname);
        } catch (error) {
          valid = false;
        }
      }
      if (!valid) errors[field.name] = field.label + " must be a web address starting with http:// or https://.";
      row[field.name] = raw;
    }
  });
  if (Object.keys(errors).length) throw new ParkValidationError(errors);
  return row;
}

// The public amenity names of one park: the source's own list (amenities_present,
// "Playground 2-5; Picnic Area") first, then every flag that is Yes whose name is not
// already there. A flag that is No or Unknown adds nothing.
function amenityLabels(row) {
  var labels = [];
  var seen = [];
  function add(label) {
    var key = label.toLowerCase();
    if (!label || seen.indexOf(key) !== -1) return;
    seen.push(key);
    labels.push(label);
  }
  String(row.amenities_present || "").split(";").forEach(function (item) { add(singleLine(item)); });
  AMENITIES.forEach(function (amenity) {
    if (row[amenity.field] !== true) return;
    var key = amenity.label.toLowerCase();
    // "Playground" is covered by "Playground 2-5"; "Pickleball" by "Pickle Ball"
    var covered = seen.some(function (existing) {
      return existing.indexOf(key) === 0 || existing.replace(/\s+/g, "") === key.replace(/\s+/g, "");
    });
    if (!covered) add(amenity.label);
  });
  return labels;
}

// One park as park-map.js uses it (the shape of its built-in list).
function toPublicPark(row) {
  var park = {
    name: row.park_name,
    city: row.city,
    region: REGIONS[String(row.city || "").trim().toLowerCase()] || "Bay Area",
    lat: Number(row.latitude),
    lng: Number(row.longitude),
    address: row.address || "",
    category: row.park_category || "",
    amenities: amenityLabels(row)
  };
  if (row.park_page_url && /^https?:\/\//i.test(row.park_page_url)) park.website = row.park_page_url;
  return park;
}

function publicParks(rows) {
  return (rows || []).filter(function (row) {
    return row.park_name && Number.isFinite(Number(row.latitude)) && Number.isFinite(Number(row.longitude));
  }).map(toPublicPark).sort(function (left, right) {
    return left.city.localeCompare(right.city) || left.name.localeCompare(right.name);
  });
}

// ---------------------------------------------------------------- pages

var STYLE = "body{margin:0;background:#f4f6ef;color:#20352b;font:15px/1.5 'Segoe UI',Arial,sans-serif}"
  + "header{padding:20px max(20px,calc((100% - 1040px)/2));background:#e7eddf}"
  + "header h1{margin:0;font:700 32px Georgia,'Times New Roman',serif}"
  + ".admin-nav{display:flex;flex-wrap:wrap;gap:16px;align-items:center;margin-top:6px}"
  + ".admin-nav a{color:#1b4a37;font-weight:700}"
  + "main{max-width:1040px;margin:24px auto;padding:0 20px 50px}"
  + "a{color:#1b4a37}"
  + ".notice{padding:10px 14px;border-radius:9px;background:#e4efe0;color:#28503c;font-weight:600}"
  + ".notice--error{background:#fff0e9;color:#843d29}"
  + ".filters{display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end;margin:16px 0;padding:14px;border:1px solid #e5e9df;border-radius:12px;background:#fffefa}"
  + ".filters label{display:flex;flex-direction:column;font-weight:600;gap:4px}"
  + "input,select{padding:9px 10px;border:1px solid #cbd5c8;border-radius:8px;font:inherit;background:#fff;color:inherit}"
  + "button,.button{display:inline-flex;align-items:center;min-height:40px;padding:0 14px;border:0;border-radius:9px;background:#315c43;color:#fff;font:inherit;font-weight:700;cursor:pointer;text-decoration:none}"
  + ".button--quiet,button.quiet{background:#fff;color:#20352b;border:1px solid #cbd5c8}"
  + ".button--danger,button.danger{background:#934b38}"
  + ".table-wrap{overflow-x:auto;border-radius:12px}"
  + "table{width:100%;min-width:760px;border-collapse:collapse;background:#fffefa;border:1px solid #e5e9df;border-radius:12px;overflow:hidden}"
  + "th,td{padding:9px 10px;border-bottom:1px solid #eef1ea;text-align:left;vertical-align:middle}"
  + "th{background:#f2f5ee;font-size:13px}"
  + "td form{margin:0}"
  + ".tag{padding:2px 8px;border-radius:999px;font-size:12px;font-weight:700;background:#f2f3ec;color:#566456}"
  + ".tag--yes{background:#e4efe0;color:#28503c}"
  + ".pager{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:16px 0}"
  + "fieldset{margin:18px 0;padding:16px 18px;border:1px solid #e5e9df;border-radius:12px;background:#fffefa}"
  + "legend{padding:0 6px;font:700 20px Georgia,'Times New Roman',serif}"
  + ".grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px 16px}"
  + ".field{display:flex;flex-direction:column;gap:4px}.field label{font-weight:600}"
  + ".field small{color:#5d6b61}.field .error{color:#843d29;font-weight:600}"
  + ".check{display:flex;gap:8px;align-items:center;font-weight:600}"
  + ".amenities{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(360px,100%),1fr));gap:6px 18px}"
  + ".amenity{display:flex;justify-content:space-between;gap:8px;margin:0;padding:6px 0;border:0;border-bottom:1px solid #eef1ea;border-radius:0;background:none}"
  + ".amenity legend{float:left;padding:0;font:600 15px 'Segoe UI',Arial,sans-serif}"
  + ".amenity span{display:flex;gap:10px;flex:none}.amenity label{white-space:nowrap}"
  + ".actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:18px}"
  + ".sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}";

function escapeHtml(value) {
  return String(value === undefined || value === null ? "" : value).replace(/[&<>"']/g, function (character) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character];
  });
}

function page(title, body, csrfToken) {
  return "<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"UTF-8\">"
    + '<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">'
    + "<title>" + escapeHtml(title) + " | Bay Area Parks</title><style>" + STYLE + "</style></head><body>"
    + "<header><h1>" + escapeHtml(title) + "</h1><nav class=\"admin-nav\" aria-label=\"Admin\">"
    + '<a href="/admin">Applications</a><a href="/admin/parks">Parks</a><a href="/admin/parks/new">Add a park</a>'
    + '<form method="post" action="/admin/logout"><input type="hidden" name="csrfToken" value="' + escapeHtml(csrfToken) + '">'
    + '<button class="quiet" type="submit">Sign out</button></form></nav></header><main>' + body + "</main></body></html>";
}

var NOTICES = {
  created: "The park was added.",
  saved: "The changes were saved.",
  deleted: "The park was deleted.",
  published: "The park is now on the public map.",
  unpublished: "The park is no longer on the public map."
};

// The list filters as they arrived (?q=&city=&status=&published=&page=).
function listQuery(searchParams) {
  var published = searchParams.get("published");
  return {
    q: singleLine(searchParams.get("q") || "").slice(0, 100),
    city: singleLine(searchParams.get("city") || "").slice(0, 80),
    status: singleLine(searchParams.get("status") || "").slice(0, 60),
    published: published === "yes" || published === "no" ? published : "",
    page: Math.max(1, Math.floor(Number(searchParams.get("page"))) || 1)
  };
}

function listHref(query, pageNumber) {
  var params = {};
  ["q", "city", "status", "published"].forEach(function (name) { if (query[name]) params[name] = query[name]; });
  if (pageNumber > 1) params.page = pageNumber;
  var search = querystring.stringify(params);
  return "/admin/parks" + (search ? "?" + search : "");
}

// A "go back to" address from a form: only a list address of this admin.
function safeReturn(value) {
  value = String(value || "");
  return /^\/admin\/parks(?:\?[A-Za-z0-9%._~&=+-]*)?$/.test(value) ? value : "/admin/parks";
}

function options(values, selected, anyLabel) {
  return '<option value="">' + escapeHtml(anyLabel) + "</option>" + values.map(function (value) {
    return '<option value="' + escapeHtml(value) + '"' + (value === selected ? " selected" : "") + ">" + escapeHtml(value) + "</option>";
  }).join("");
}

function renderParkList(result, facets, query, csrfToken, notice) {
  var pageCount = Math.max(1, Math.ceil(result.total / PAGE_SIZE));
  var current = Math.min(query.page, pageCount);
  var back = listHref(query, current);
  var statuses = facets.statuses.slice();
  var statusOptions = options(statuses, query.status, "Any status")
    + '<option value="(none)"' + (query.status === "(none)" ? " selected" : "") + ">No status</option>";
  var rows = result.rows.map(function (row) {
    var toggle = '<form method="post" action="/admin/parks/' + row.id + '/publish">'
      + '<input type="hidden" name="csrfToken" value="' + escapeHtml(csrfToken) + '">'
      + '<input type="hidden" name="return" value="' + escapeHtml(back) + '">'
      + '<input type="hidden" name="published" value="' + (row.published ? "no" : "yes") + '">'
      + '<button class="quiet" type="submit" aria-label="' + (row.published ? "Hide " : "Publish ") + escapeHtml(row.park_name) + '">'
      + (row.published ? "Hide" : "Publish") + "</button></form>";
    return "<tr><td>" + row.id + '</td><td><a href="/admin/parks/' + row.id + '/edit">' + escapeHtml(row.park_name) + "</a><br><small>"
      + escapeHtml(row.address || "") + "</small></td><td>" + escapeHtml(row.city) + "</td><td>" + escapeHtml(row.park_location_id)
      + "</td><td>" + escapeHtml(row.status || "") + '</td><td><span class="tag' + (row.published ? " tag--yes" : "") + '">'
      + (row.published ? "Published" : "Hidden") + "</span></td><td>" + toggle + '</td><td><a href="/admin/parks/' + row.id
      + '/delete">Delete<span class="sr-only"> ' + escapeHtml(row.park_name) + "</span></a></td></tr>";
  }).join("");
  var pager = '<nav class="pager" aria-label="Park pages">'
    + (current > 1 ? '<a class="button button--quiet" href="' + escapeHtml(listHref(query, current - 1)) + '">Previous</a>' : "<span></span>")
    + "<span>Page " + current + " of " + pageCount + " · " + result.total + " parks</span>"
    + (current < pageCount ? '<a class="button button--quiet" href="' + escapeHtml(listHref(query, current + 1)) + '">Next</a>' : "<span></span>")
    + "</nav>";
  var body = (notice && NOTICES[notice] ? '<p class="notice" role="status">' + NOTICES[notice] + "</p>" : "")
    + '<form class="filters" method="get" action="/admin/parks">'
    + '<label>Search<input type="search" name="q" value="' + escapeHtml(query.q) + '" placeholder="Name, ID or address" maxlength="100"></label>'
    + '<label>City<select name="city">' + options(facets.cities, query.city, "Any city") + "</select></label>"
    + '<label>Status<select name="status">' + statusOptions + "</select></label>"
    + '<label>Published<select name="published"><option value="">Any</option><option value="yes"'
    + (query.published === "yes" ? " selected" : "") + '>Published</option><option value="no"'
    + (query.published === "no" ? " selected" : "") + ">Hidden</option></select></label>"
    + '<button type="submit">Filter</button><a class="button button--quiet" href="/admin/parks">Clear</a></form>'
    + pager
    + (rows
      ? '<div class="table-wrap" tabindex="0" role="region" aria-label="Parks"><table><thead><tr><th scope="col">ID</th><th scope="col">Park</th><th scope="col">City</th><th scope="col">Location ID</th>'
        + '<th scope="col">Status</th><th scope="col">Map</th><th scope="col"><span class="sr-only">Publish</span></th><th scope="col"><span class="sr-only">Delete</span></th></tr></thead><tbody>'
        + rows + "</tbody></table></div>"
      : '<p class="notice">No parks match these filters.</p>')
    + pager;
  return page("Parks", body, csrfToken);
}

function fieldValue(values, name) {
  var value = values[name];
  return value === undefined || value === null ? "" : value;
}

function renderParkForm(options) {
  var values = options.values || {};
  var errors = options.errors || {};
  var editing = Boolean(options.id);
  var action = editing ? "/admin/parks/" + options.id : "/admin/parks";
  var errorList = Object.keys(errors).length
    ? '<div class="notice notice--error" role="alert"><p>The park was not saved. Fix these and save again:</p><ul>'
      + Object.keys(errors).map(function (name) {
        return '<li><a href="#field-' + escapeHtml(name) + '">' + escapeHtml(errors[name]) + "</a></li>";
      }).join("") + "</ul></div>"
    : "";
  var groups = GROUPS.map(function (group) {
    var inner = group.fields.map(function (field) {
      var id = "field-" + field.name;
      var error = errors[field.name] ? '<span class="error" id="' + id + '-error">' + escapeHtml(errors[field.name]) + "</span>" : "";
      var described = errors[field.name] ? ' aria-describedby="' + id + '-error" aria-invalid="true"' : "";
      if (field.type === "published") {
        return '<div class="field"><label class="check"><input id="' + id + '" type="checkbox" name="published" value="on"'
          + (values.published === true || values.published === "on" ? " checked" : "") + "> " + escapeHtml(field.label) + "</label></div>";
      }
      if (field.type === "flag") {
        var current = values[field.name];
        var state = current === true || current === "yes" ? "yes" : current === false || current === "no" ? "no" : "unknown";
        var choices = [["yes", "Yes"], ["no", "No"], ["unknown", "Unknown"]].map(function (choice, index) {
          return '<label><input type="radio" name="' + field.name + '" value="' + choice[0] + '"'
            + (index === 0 ? ' id="' + id + '"' : "") + (state === choice[0] ? " checked" : "") + "> " + choice[1] + "</label>";
        }).join("");
        return '<fieldset class="amenity"><legend>' + escapeHtml(field.label) + "</legend><span>" + choices + "</span>" + error + "</fieldset>";
      }
      var type = field.type === "url" ? "url" : field.type === "text" ? "text" : "text";
      var mode = field.type === "coordinate" || field.type === "number" ? ' inputmode="decimal"'
        : field.type === "integer" ? ' inputmode="numeric"' : "";
      return '<div class="field"><label for="' + id + '">' + escapeHtml(field.label) + (field.required ? " (required)" : "") + "</label>"
        + '<input id="' + id + '" name="' + field.name + '" type="' + type + '" value="' + escapeHtml(fieldValue(values, field.name)) + '"'
        + (field.max ? ' maxlength="' + field.max + '"' : "") + (field.required ? " required" : "") + mode + described
        + (field.name === "status" ? ' list="park-statuses"' : field.name === "city" ? ' list="park-cities"' : "") + ">"
        + (field.hint ? "<small>" + escapeHtml(field.hint) + "</small>" : "") + error + "</div>";
    }).join("");
    return "<fieldset><legend>" + escapeHtml(group.title) + "</legend>"
      + (group.amenities ? '<p><small>Unknown means the source did not say; it is not shown as a "no".</small></p><div class="amenities">' + inner + "</div>"
        : '<div class="grid">' + inner + "</div>") + "</fieldset>";
  }).join("");
  var lists = '<datalist id="park-cities">' + (options.facets ? options.facets.cities : []).map(function (city) {
    return '<option value="' + escapeHtml(city) + '">';
  }).join("") + '</datalist><datalist id="park-statuses">' + ["Open", "Closed", "Future Park"].concat(options.facets ? options.facets.statuses : [])
    .filter(function (value, index, all) { return all.indexOf(value) === index; })
    .map(function (status) { return '<option value="' + escapeHtml(status) + '">'; }).join("") + "</datalist>";
  var body = (options.notice && NOTICES[options.notice] ? '<p class="notice" role="status">' + NOTICES[options.notice] + "</p>" : "")
    + errorList
    + '<form method="post" action="' + action + '" novalidate>'
    + '<input type="hidden" name="csrfToken" value="' + escapeHtml(options.csrfToken) + '">'
    + groups + lists
    + '<div class="actions"><button type="submit">' + (editing ? "Save changes" : "Add park") + "</button>"
    + '<a class="button button--quiet" href="/admin/parks">Cancel</a>'
    + (editing ? '<a class="button button--danger" href="/admin/parks/' + options.id + '/delete">Delete this park</a>' : "")
    + "</div></form>";
  return page(editing ? "Edit " + (options.title || "park") : "Add a park", body, options.csrfToken);
}

function renderDeleteConfirm(row, csrfToken) {
  var body = "<p>Delete <strong>" + escapeHtml(row.park_name) + "</strong> (" + escapeHtml(row.city) + ", ID " + row.id
    + ")? It disappears from the admin and from the public map. This cannot be undone.</p>"
    + "<p>To take it off the map but keep it, hide it instead.</p>"
    + '<form method="post" action="/admin/parks/' + row.id + '/delete" class="actions">'
    + '<input type="hidden" name="csrfToken" value="' + escapeHtml(csrfToken) + '">'
    + '<input type="hidden" name="confirm" value="yes">'
    + '<button class="danger" type="submit">Delete permanently</button>'
    + '<a class="button button--quiet" href="/admin/parks/' + row.id + '/edit">Cancel</a></form>';
  return page("Delete park", body, csrfToken);
}

// A saved row as form values (numbers as text, flags as yes/no/unknown).
function rowToValues(row) {
  var values = {};
  FIELDS.forEach(function (field) {
    var value = row[field.name];
    if (field.type === "flag") values[field.name] = value === true ? "yes" : value === false ? "no" : "unknown";
    else if (field.type === "published") values.published = row.published === true;
    else values[field.name] = value === null || value === undefined ? "" : String(value);
  });
  return values;
}

function formToValues(form) {
  var values = {};
  FIELDS.forEach(function (field) {
    values[field.name] = field.type === "published" ? formValue(form, "published") === "on" : formValue(form, field.name);
  });
  return values;
}

// ---------------------------------------------------------------- routes

// Handles /parks.json and /admin/parks... Returns false for any other address.
// h: helpers from park-app.js (settle, sendJson, sendText, setAdminPageHeaders,
// parseFormBody, mediaType, isSameOrigin, sendNotFound).
function handleParks(request, response, app, h, method, pathname, requestUrl) {
  if (pathname === "/parks.json") {
    if (method !== "GET") return false;
    // No database, or it cannot be reached: answer an empty list, not an error. The page
    // (park-data.js) treats an empty list as "none" and keeps its built-in parks. Never
    // cached, so the admin-managed parks return as soon as the database works.
    var emptyList = function () {
      var empty = "[]";
      response.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Length": Buffer.byteLength(empty),
        "Cache-Control": "no-store"
      });
      response.end(empty);
    };
    if (!app.parkStore) {
      emptyList();
      return true;
    }
    h.settle(function () { return app.parkStore.listPublished(); }).then(function (rows) {
      var body = JSON.stringify(publicParks(rows));
      response.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Length": Buffer.byteLength(body),
        "Cache-Control": "public, max-age=300",
        // Vercel's CDN keeps it for the same five minutes
        "CDN-Cache-Control": "public, max-age=300"
      });
      response.end(body);
    }, function (error) {
      console.error("Could not load the parks:", error && error.message);
      emptyList();
    });
    return true;
  }

  if (pathname !== "/admin/parks" && pathname.indexOf("/admin/parks/") !== 0) return false;
  var auth = app.auth;
  var store = app.parkStore;
  var match = /^\/admin\/parks(?:\/(new|\d{1,15}))?(?:\/(edit|delete|publish))?$/.exec(pathname);
  if (!match || (match[1] === "new" && match[2])) {
    h.sendNotFound(response, method);
    return true;
  }
  var id = match[1] && match[1] !== "new" ? Number(match[1]) : null;
  var action = match[2] || (match[1] === "new" ? "new" : id ? "update" : "list");

  function fail(error) {
    console.error("Park admin request failed:", error && error.message);
    if (response.headersSent) return;
    response.writeHead(500, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
    response.end("The park data could not be loaded or saved. Please try again later.");
  }
  function sendPage(statusCode, html) {
    h.setAdminPageHeaders(response);
    response.writeHead(statusCode);
    response.end(html);
  }
  function redirect(location) {
    response.writeHead(303, { Location: location, "Cache-Control": "no-store" });
    response.end();
  }
  function notFound() {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
    response.end("That park could not be found.");
  }
  function refuse(message) {
    request.resume();
    response.writeHead(403, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
    response.end(message);
  }

  auth.requireAdmin(request, response, function (authError, authenticated) {
    if (authError) return;
    if (!store) {
      request.resume();
      response.writeHead(503, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
      response.end("Park storage is not configured on this copy of the site.");
      return;
    }
    var csrfToken = authenticated.session.csrfToken;

    if (method === "GET") {
      if (action === "list") {
        var query = listQuery(requestUrl.searchParams);
        h.settle(function () {
          return Promise.all([
            store.list({
              q: query.q, city: query.city, status: query.status,
              published: query.published === "yes" ? true : query.published === "no" ? false : null,
              offset: (query.page - 1) * PAGE_SIZE, limit: PAGE_SIZE
            }),
            store.facets()
          ]);
        }).then(function (results) {
          sendPage(200, renderParkList(results[0], results[1], query, csrfToken, requestUrl.searchParams.get("notice")));
        }).catch(fail);
        return;
      }
      if (action === "new") {
        h.settle(function () { return store.facets(); }).then(function (facets) {
          sendPage(200, renderParkForm({ csrfToken: csrfToken, values: { published: true }, facets: facets }));
        }).catch(fail);
        return;
      }
      if (action === "edit" || action === "delete") {
        h.settle(function () { return Promise.all([store.get(id), store.facets()]); }).then(function (results) {
          var row = results[0];
          if (!row) return notFound();
          if (action === "delete") return sendPage(200, renderDeleteConfirm(row, csrfToken));
          sendPage(200, renderParkForm({
            id: id, title: row.park_name, csrfToken: csrfToken, values: rowToValues(row), facets: results[1],
            notice: requestUrl.searchParams.get("notice")
          }));
        }).catch(fail);
        return;
      }
      h.sendNotFound(response, method);
      return;
    }

    if (method !== "POST" || action === "new" || action === "edit") {
      request.resume();
      h.sendNotFound(response, method);
      return;
    }
    // Every change: this site's own page, a form post, the session's CSRF token.
    if (!h.isSameOrigin(request)) return refuse("The request origin could not be verified.");
    if (h.mediaType(request.headers["content-type"]) !== "application/x-www-form-urlencoded") {
      return refuse("The request format is invalid.");
    }
    h.parseFormBody(request, 32768, function (bodyError, form) {
      if (bodyError) {
        response.writeHead(413, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
        response.end("The request is too large.");
        return;
      }
      if (!auth.checkCsrf(authenticated.session, formValue(form, "csrfToken"))) {
        response.writeHead(403, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
        response.end("The request could not be verified. Reload the page and try again.");
        return;
      }

      if (action === "publish") {
        var publish = formValue(form, "published") === "yes";
        h.settle(function () { return store.setPublished(id, publish); }).then(function (row) {
          if (!row) return notFound();
          var back = safeReturn(formValue(form, "return"));
          redirect(back + (back.indexOf("?") === -1 ? "?" : "&") + "notice=" + (publish ? "published" : "unpublished"));
        }).catch(fail);
        return;
      }

      if (action === "delete") {
        if (formValue(form, "confirm") !== "yes") return redirect("/admin/parks/" + id + "/delete");
        h.settle(function () { return store.remove(id); }).then(function (removed) {
          if (!removed) return notFound();
          redirect("/admin/parks?notice=deleted");
        }).catch(fail);
        return;
      }

      // create or update
      var row;
      try {
        row = validatePark(form);
      } catch (error) {
        if (!(error instanceof ParkValidationError)) return fail(error);
        h.settle(function () { return store.facets(); }).catch(function () { return { cities: [], statuses: [] }; }).then(function (facets) {
          sendPage(400, renderParkForm({
            id: id, title: formValue(form, "park_name"), csrfToken: csrfToken, values: formToValues(form),
            errors: error.errors, facets: facets
          }));
        });
        return;
      }
      if (action === "list") {
        h.settle(function () { return store.create(row); }).then(function (saved) {
          redirect("/admin/parks/" + saved.id + "/edit?notice=created");
        }).catch(fail);
        return;
      }
      h.settle(function () { return store.update(id, row); }).then(function (saved) {
        if (!saved) return notFound();
        redirect("/admin/parks/" + id + "/edit?notice=saved");
      }).catch(fail);
    });
  });
  return true;
}

module.exports = {
  AMENITIES: AMENITIES,
  FIELDS: FIELDS,
  GROUPS: GROUPS,
  PAGE_SIZE: PAGE_SIZE,
  PUBLIC_COLUMNS: PUBLIC_COLUMNS,
  ParkValidationError: ParkValidationError,
  amenityLabels: amenityLabels,
  handleParks: handleParks,
  publicParks: publicParks,
  safeReturn: safeReturn,
  toPublicPark: toPublicPark,
  validatePark: validatePark
};
