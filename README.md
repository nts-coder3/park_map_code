# Bay Area Parks

## Park application email workflow

The application form lets applicants select park amenities and enter an additional amenity if needed. The form and private review page are served by the built-in Node.js server. Applications are saved in `data/applications.json` (their photos in `data/photos/`), emailed through Resend to the review inbox set in `PARK_REVIEW_EMAIL`, and can be approved or declined at `/admin`. The applicant receives an email after the decision is sent successfully.

The page structure is in `index.html`, `parks.html`, `search.html`, and `application.html`. The park map, directory, and search use `park-map.css` / `park-map.js`; the application form uses `application.css` / `application.js`.

Request handling lives in `park-app.js` and runs on two hosts:

- `server.js`: Node's own HTTP server (local development, Render). It serves the pages too, keeps applications in `data/` (`file-store.js`) and admin sessions in memory.
- Vercel (the live site): the pages are static files; `vercel.json` rewrites `/admin`, `/admin/*`, `POST /api/applications` and `/site-status.js` to one Vercel Function, `api/park.js` (`vercel-app.js`). It keeps applications, photos and the rate-limit counts in Supabase (`supabase-store.js`). See "Vercel (live site)" below.

`site-status.js` says whether a copy of the site can take suggestions. The static file says `closed` (a plain static host cannot answer the form: the Suggest a Park link and the footer's Admin link are hidden and the form page shows a "coming soon" note). `server.js` answers the same address with `open`; on Vercel the Function answers `open` once every required setting is there, else `closed` (`.vercelignore` keeps the static file out of the Vercel upload so the Function gets that address). `vercel.json` also sends the security headers the server sends, and `robots.txt` and `sitemap.xml` are static copies that name the live address. `privacy.html` says what the site and the form collect; update it when the hosting or the form changes.

## Map tiles

The Roadmap layer uses OpenStreetMap's standard `https://tile.openstreetmap.org/{z}/{x}/{y}.png` endpoint and displays its attribution on the map. Tiles are requested as users view the map; the app does not provide bulk downloads, prefetching, or offline tile storage. Public map pages send a same-origin referrer to tile providers, while the application page retains the stricter `no-referrer` policy. The admin page uses `same-origin`: nothing is sent to other sites, and the Approve and Decline buttons can prove they were clicked on the site itself. See the [OpenStreetMap tile usage policy](https://operations.osmfoundation.org/policies/tiles/).

### Configure and run locally

Use Node.js 18 or newer.

1. Create a Resend API key and verify the sender domain/address used for `RESEND_FROM_EMAIL`.
2. If you do not already have a `.env` file, copy the example in PowerShell:

   ```powershell
   Copy-Item .env.example .env
   ```

   Add your Resend settings and an admin passkey to `.env`. The server reads it automatically when it starts. Keep `.env` private; it is excluded from Git.

   ```dotenv
   RESEND_API_KEY=your_resend_api_key
   RESEND_FROM_EMAIL=parks@example.com
   PARK_REVIEW_EMAIL=review-inbox@example.com
   PARK_PUBLIC_URL=
   TRUST_PROXY=0
   PARK_ADMIN_PASSWORD=replace_with_your_admin_password
   PARK_COOKIE_SECURE=false
   ```

   `PARK_PUBLIC_URL` is optional locally. Set it to the site's public HTTPS URL in production so review emails link to the admin page. Existing PowerShell environment variables take precedence over values in `.env`.

   `TRUST_PROXY` is the number of proxies (the host's load balancer, a CDN) in front of the server. Leave it at 0 when visitors reach the server directly. Behind a host that puts its own proxy in front, set `TRUST_PROXY=1`: the limit of 5 applications per 15 minutes then counts each visitor separately, instead of counting the host's proxy as one visitor for everybody. The visitor's address is the one the nearest proxy added to `X-Forwarded-For`; entries before it are written by the visitor and are never used.

   `PARK_REVIEW_EMAIL` is the inbox that receives new suggestions. It is required: the server does not start without it.

   `PARK_ADMIN_PASSWORD` is the one passkey that signs the administrator in at `/admin/login`. It is required (any length); the server does not start without it. A long random one is hardest to guess, for example from PowerShell: `[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(30))`. Set it on the host (on Render: Environment), never in the code, and share it only with the people who review applications. To lock everyone out, change it and restart the server.

   `PARK_COOKIE_SECURE=false` lets the admin sign-in cookie work on `http://127.0.0.1` while developing. Leave it out (or set `true`) on the public HTTPS site.

   `HOST` and `PORT` (optional) say where the server listens. The defaults, `127.0.0.1` and `8080`, keep it on this computer. On a host that puts its own proxy in front of the server, set `HOST=0.0.0.0`, and `PORT` if the host does not set it.
3. Start the server:

   ```powershell
   node .\server.js
   ```

4. Open `http://127.0.0.1:8080` to use the park map and application form.
5. Open `http://127.0.0.1:8080/admin/login` and enter the passkey (`PARK_ADMIN_PASSWORD`).

No email address, passkey or key is stored in the code or the public HTML. The server refuses to start if its required email settings or `PARK_ADMIN_PASSWORD` are missing.

`/admin` lists 20 applications per page, newest first. Only a visitor who signed in with the passkey can open it; the sign-in lasts 8 hours or until **Sign out**. After 5 sign-in attempts from one visitor within 15 minutes, `/admin/login` answers that visitor with "Too many sign-in attempts" (HTTP 429), even for the right passkey, until the 15 minutes are over. Other visitors can still sign in.

Run the checks with `node --test`. It runs `server.test.js`, `admin-auth.test.js` and everything in `tests\`; none of them sends email, touches `data\` or reaches Supabase (the Vercel tests use a local stand-in, `tests\fake-supabase.js`).

### Vercel (live site)

On Vercel the form and `/admin` run as a Vercel Function (Node.js runtime, no packages to install, no build step). Nothing changes in the Vercel project's build settings.

1. **Supabase.** In the Supabase dashboard open **SQL Editor** and run the whole file [`supabase/migrations/20261212000100_applications.sql`](./supabase/migrations/20261212000100_applications.sql) once (it is safe to run again). It creates the `applications` table, the sign-in counter `admin_login_attempts`, the form counter `application_submit_attempts` (Row Level Security on, no policies: only the secret key can use them) and the **private** Storage bucket `application-photos`.
2. **Environment variables** (Vercel > Project > Settings > Environment Variables, Production and Preview):

   | Name | What |
   |---|---|
   | `RESEND_API_KEY` | Resend API key |
   | `RESEND_FROM_EMAIL` | verified sender, e.g. `parks@example.com` |
   | `PARK_REVIEW_EMAIL` | the inbox that receives new suggestions |
   | `PARK_ADMIN_PASSWORD` | the admin passkey |
   | `SUPABASE_URL` | `https://<project>.supabase.co` |
   | `SUPABASE_SECRET_KEY` | the `sb_secret_...` key (server only) |
   | `PARK_PUBLIC_URL` | optional: `https://bayareaparks.vercel.app`, for the link in the review email |

   `SUPABASE_PUBLISHABLE_KEY` is not needed: no browser talks to Supabase. The secret key is sent only from the Function, in the `apikey` header.
3. **Redeploy** (Deployments > ... > Redeploy), because Vercel reads the variables when it deploys.

Until all six required variables are set, `site-status.js` says `closed` (the form and the Admin link stay hidden) and `/admin` answers 503 with the names of the missing variables (never their values).

How it differs from `server.js`:

- **Sign-in.** Function instances share no memory, so the session is the cookie itself: signed with HMAC-SHA256 under a key made from `PARK_ADMIN_PASSWORD` and `SUPABASE_SECRET_KEY`, valid 8 hours (HttpOnly, Secure, SameSite=Strict, path `/admin`). The admin forms' CSRF token is derived from the session. Changing `PARK_ADMIN_PASSWORD` (and redeploying) signs everyone out. **Sign out** clears the cookie in that browser only: a copied cookie keeps working until it expires. Failed sign-ins are counted per visitor in `admin_login_attempts` (5 per 15 minutes, then 429), across all instances; the visitor's address comes from `x-forwarded-for`, which Vercel sets, and only a keyed hash of it is stored.
- **Photos** are saved in the private bucket and reach the admin only through `/admin/applications/<id>/photos/<n>`, never through a public link. Vercel takes at most 4.5 MB per request, so on Vercel the form keeps the photos to 3 MB in all (`site-status.js` tells the form).
- The form's own limits (5 accepted and 30 refused tries per visitor per 15 minutes) are counted in `application_submit_attempts`.

### Parks (admin editor and the map's data)

The admin edits the parks at **`/admin/parks`** (same sign-in, CSRF token and origin check as the rest of `/admin`): search by name, location ID, address or ID, filter by city, status and published, 25 per page; add and edit with the spreadsheet's fields (Basics, Codes and acres, Districts, Links, the 47 amenities as Yes / No / Unknown with the workbook's "All Amenities" names, Source notes); a Publish / Hide button per park; delete with a confirm page. The checks match the table's own (required fields, latitude -90..90, longitude -180..180, acres and counts 0 or more, links starting with `http://` or `https://`). Code: `parks.js`.

**`/parks.json`** lists the published parks in the shape `park-map.js` uses (`name, city, region, lat, lng, address, category, amenities, website`), cached 5 minutes. A park's amenities are the source's own list (`amenities_present`, e.g. "Playground 2-5") plus every Yes flag not already named; No and Unknown add nothing. `park-data.js` fetches it for the map; when it fails or is empty, the map keeps its built-in parks.

Where the parks are kept:

- **Vercel:** the Supabase table `parks`. Run [`supabase/migrations/20261212000000_parks_from_spreadsheet.sql`](./supabase/migrations/20261212000000_parks_from_spreadsheet.sql) and then `supabase/seed/parks_complete_seed.sql` in the SQL Editor (1171 parks; Closed ones unpublished). `/parks.json` needs only `SUPABASE_URL` and `SUPABASE_SECRET_KEY`.
- **`server.js`:** `data/parks.json` (private, like the applications). It starts empty, so locally the map shows its built-in parks until a park is added at `/admin/parks`.

The older migration [`supabase/migrations/20261211000000_admin_auth_and_park_rls.sql`](./supabase/migrations/20261211000000_admin_auth_and_park_rls.sql) (`admin_users`, a first `parks` table) is not used by the site.

### Deployment and data

- With `server.js` (Render or another Node.js host): deploy on a host with persistent storage and configure the same environment variables there.
- Put the server behind HTTPS before making it publicly accessible, and keep `PARK_COOKIE_SECURE` unset or `true` there. Do not expose the admin sign-in over plain HTTP.
- Ensure the `data` directory is private, persistent, included in backups, and not served as static content. It contains applicant email addresses and submitted photos. The directory is excluded from Git.
- The server accepts up to five JPG, PNG, GIF, or WebP photos per application, 4 MB each and 10 MB total.
- Photos are saved as files in `data/photos/<application id>/`; `applications.json` keeps only their names. Back up the whole `data` directory.
- Run one server process per `data` directory. Saved applications are changed one request at a time inside that process, so two servers sharing one disk could overwrite each other.
- On a host with a proxy in front, set `TRUST_PROXY=1` and set `PARK_PUBLIC_URL` to the public HTTPS address: the admin buttons, `/robots.txt` and `/sitemap.xml` use it.
