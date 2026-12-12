// Can this copy of the site take park suggestions? The form needs server.js (it saves
// the suggestion and emails the review inbox). A static host such as the live site on
// Vercel serves this file as it is: no server, so Suggest a Park is switched off and the
// page shows a "coming soon" note instead (see .needs-applications in the style sheets).
// server.js answers this same address with "open", so the form works wherever it runs.
document.documentElement.dataset.applications = "closed";
