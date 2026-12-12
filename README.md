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

   Add your Resend and Supabase settings to `.env`. The server reads it automatically when it starts. Keep `.env` private; it is excluded from Git.

   ```dotenv
   RESEND_API_KEY=your_resend_api_key
   RESEND_FROM_EMAIL=parks@example.com
   PARK_REVIEW_EMAIL=review-inbox@example.com
   PARK_PUBLIC_URL=
   TRUST_PROXY=0
   SUPABASE_URL=https://your-project-ref.supabase.co
   SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   SUPABASE_SECRET_KEY=sb_secret_...
   PARK_COOKIE_SECURE=false
   ```

   `PARK_PUBLIC_URL` is optional locally. Set it to the site's public HTTPS URL in production so review emails link to the admin page. Existing PowerShell environment variables take precedence over values in `.env`.

   `TRUST_PROXY` is the number of proxies (the host's load balancer, a CDN) in front of the server. Leave it at 0 when visitors reach the server directly. Behind a host that puts its own proxy in front, set `TRUST_PROXY=1`: the limit of 5 applications per 15 minutes then counts each visitor separately, instead of counting the host's proxy as one visitor for everybody. The visitor's address is the one the nearest proxy added to `X-Forwarded-For`; entries before it are written by the visitor and are never used.

   `PARK_REVIEW_EMAIL` is the inbox that receives new suggestions. It is required: the server does not start without it.

   `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and `SUPABASE_SECRET_KEY` sign administrators in through Supabase Auth (see "Supabase setup" below). Never put the secret key in browser code or commit it.

   `PARK_COOKIE_SECURE=false` lets the admin sign-in cookie work on `http://127.0.0.1` while developing. Leave it out (or set `true`) on the public HTTPS site.

   `HOST` and `PORT` (optional) say where the server listens. The defaults, `127.0.0.1` and `8080`, keep it on this computer. On a host that puts its own proxy in front of the server, set `HOST=0.0.0.0`, and `PORT` if the host does not set it.
   Do the Supabase setup below and create your first administrator before starting the server.
3. Start the server:

   ```powershell
   node .\server.js
   ```

4. Open `http://127.0.0.1:8080` to use the park map and application form.
5. Open `http://127.0.0.1:8080/admin/login` and sign in with an administrator's Supabase email and password.

No email address, password or key is stored in the code or the public HTML. The server refuses to start if its required email or Supabase settings are missing.

`/admin` lists 20 applications per page, newest first. Only signed-in Supabase users on the `admin_users` allowlist can open it. After 5 sign-in attempts from one visitor within 15 minutes, `/admin/login` refuses that visitor until the 15 minutes are over.

Run the checks with `node --test`. It runs `server.test.js`, `admin-auth.test.js` and everything in `tests\`; none of them sends email, calls Supabase or touches `data\`.

### Supabase setup and first administrator

1. In Supabase, disable public sign-ups in the Authentication settings. Create administrator accounts yourself from **Authentication -> Users -> Add user**; do not expose a public registration route.
2. Apply [`supabase/migrations/20261211000000_admin_auth_and_park_rls.sql`](./supabase/migrations/20261211000000_admin_auth_and_park_rls.sql) to the intended Supabase project using its SQL Editor or your reviewed migration workflow. The application does not run migrations automatically.
3. In **Authentication -> Users**, copy the UUID of the account you intend to trust. Do not use the email address as the identifier.
4. In that same project's SQL Editor, bootstrap the first allowlist entry by replacing the UUID below with the verified Auth user UUID:

   ```sql
   insert into public.admin_users (user_id)
   values ('00000000-0000-4000-8000-000000000000');
   ```

   Run this only as a trusted Supabase project owner after checking the UUID. Future allowlist additions and removals are restricted by RLS to existing administrators. Never insert an unknown user's UUID.
5. In **Project Settings -> API Keys**, copy the publishable key (`sb_publishable_...`) and create a secret key (`sb_secret_...`). Set them, with the project URL, in the server's private environment as `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and `SUPABASE_SECRET_KEY`. The secret key is server-only and bypasses RLS; keep it secret. The server uses it only to check the UUID allowlist, and sends it only in the `apikey` header. Browser code uses no secret key. The legacy anon and service-role keys are not used.

The migration enables RLS on `admin_users` and `parks`. Public/anonymous clients can select only published park rows and receive no write grants. Authenticated non-admin users cannot insert, update, or delete parks. Administrators can manage parks and the allowlist through the policies. Existing map content remains local until park records are added to Supabase.


### Deployment and data

- Deploy on a Node.js host with persistent storage and configure the same environment variables there.
- Put the server behind HTTPS before making it publicly accessible, and keep `PARK_COOKIE_SECURE` unset or `true` there. Do not expose the admin sign-in over plain HTTP.
- Ensure the `data` directory is private, persistent, included in backups, and not served as static content. It contains applicant email addresses and submitted photos. The directory is excluded from Git.
- The server accepts up to five JPG, PNG, GIF, or WebP photos per application, 4 MB each and 10 MB total.
- Photos are saved as files in `data/photos/<application id>/`; `applications.json` keeps only their names. Back up the whole `data` directory.
- Run one server process per `data` directory. Saved applications are changed one request at a time inside that process, so two servers sharing one disk could overwrite each other.
- On a host with a proxy in front, set `TRUST_PROXY=1` and set `PARK_PUBLIC_URL` to the public HTTPS address: the admin buttons, `/robots.txt` and `/sitemap.xml` use it.
