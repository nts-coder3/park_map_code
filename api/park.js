"use strict";

// The one Vercel Function of the site (Node.js runtime, no packages). vercel.json
// rewrites /admin, /admin/*, POST /api/applications and /site-status.js here; the
// work is done in vercel-app.js with the same request handling as server.js.
module.exports = require("../vercel-app").createVercelHandlers(process.env);
