// The park list for the map. Asks the site for /parks.json (the parks kept in the
// admin: Supabase on Vercel, data/parks.json with server.js) and puts a usable answer
// in window.bayAreaParkList. When there is none (a static copy with no server, an
// empty list, an error, no answer within 5 seconds) it stays null, and park-map.js
// keeps its built-in parks.
//
// window.bayAreaParkData is a Promise of that list (or null). A script tag
//   <script src="park-data.js" data-load="park-map.js"></script>
// loads the named script once the list is known, so the map starts with it.
(function () {
  "use strict";
  var current = document.currentScript;
  var next = current && current.getAttribute("data-load");
  window.bayAreaParkList = null;

  function usable(list) {
    return Array.isArray(list) && list.length > 0 && list.every(function (park) {
      return park && typeof park.name === "string" && park.name
        && typeof park.lat === "number" && isFinite(park.lat)
        && typeof park.lng === "number" && isFinite(park.lng)
        && Array.isArray(park.amenities);
    });
  }

  var controller = typeof AbortController === "function" ? new AbortController() : null;
  var timer = controller ? setTimeout(function () { controller.abort(); }, 5000) : null;

  window.bayAreaParkData = (typeof fetch === "function"
    ? fetch("/parks.json", { headers: { Accept: "application/json" }, signal: controller ? controller.signal : undefined })
      .then(function (response) { return response.ok ? response.json() : null; })
      .catch(function () { return null; })
    : Promise.resolve(null)
  ).then(function (list) {
    if (timer) clearTimeout(timer);
    window.bayAreaParkList = usable(list) ? list : null;
    return window.bayAreaParkList;
  });

  // Only a script of this site, by its plain file name.
  if (next && /^[a-z0-9-]+\.js$/.test(next)) {
    window.bayAreaParkData.then(function () {
      var script = document.createElement("script");
      script.src = next;
      document.body.appendChild(script);
    });
  }
})();
