# Bay Area Parks

## Park application email workflow

The application form lets applicants select park amenities and enter an additional amenity if needed. The form and private review page are served by the built-in Node.js server. Applications are saved in `data/applications.json` (their photos in `data/photos/`), emailed through Resend to the review inbox set in `PARK_REVIEW_EMAIL`, and can be approved or declined at `/admin`. The applicant receives an email after the decision is sent successfully.

The page structure is in `index.html`, `parks.html`, `search.html`, and `application.html`. The park map, directory, and search use `park-map.css` / `park-map.js`; the application form uses `application.css` / `application.js`.

The live site is a static copy of these files on Vercel, which cannot run `server.js`. There the Suggest a Park link is hidden and the form page shows a "coming soon" note: the static `site-status.js` says `closed`, and `server.js` answers the same address with `open`, so the form works wherever the server runs. `vercel.json` gives the static copy the security headers the server sends, and `robots.txt` and `sitemap.xml` are static copies for it that name the live address. `privacy.html` says what the site and the form collect; update it when the hosting or the form changes.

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

Run the checks with `node --test`. It runs `server.test.js`, `admin-auth.test.js` and everything in `tests\`; none of them sends email or touches `data\`.

### Supabase (not used for now)

The server does not use Supabase: the administrator signs in with `PARK_ADMIN_PASSWORD`, and the parks shown on the map are in the site's own files. The migration [`supabase/migrations/20261211000000_admin_auth_and_park_rls.sql`](./supabase/migrations/20261211000000_admin_auth_and_park_rls.sql) is kept for later: it creates a `parks` table (with Row Level Security) for when park records move to a database, plus the `admin_users` table of the earlier Supabase sign-in, which is no longer used. Nothing needs to be set up in Supabase to run the site today.


### Deployment and data

- Deploy on a Node.js host with persistent storage and configure the same environment variables there.
- Put the server behind HTTPS before making it publicly accessible, and keep `PARK_COOKIE_SECURE` unset or `true` there. Do not expose the admin sign-in over plain HTTP.
- Ensure the `data` directory is private, persistent, included in backups, and not served as static content. It contains applicant email addresses and submitted photos. The directory is excluded from Git.
- The server accepts up to five JPG, PNG, GIF, or WebP photos per application, 4 MB each and 10 MB total.
- Photos are saved as files in `data/photos/<application id>/`; `applications.json` keeps only their names. Back up the whole `data` directory.
- Run one server process per `data` directory. Saved applications are changed one request at a time inside that process, so two servers sharing one disk could overwrite each other.
- On a host with a proxy in front, set `TRUST_PROXY=1` and set `PARK_PUBLIC_URL` to the public HTTPS address: the admin buttons, `/robots.txt` and `/sitemap.xml` use it.
