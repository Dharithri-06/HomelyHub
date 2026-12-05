# Deployment — HomelyHub v1.0.0

Two processes: the **API** (Node/Express) and the **frontend** (static files
built by Vite). They can live on one host or two.

> Nothing in this document has been executed against a real host as part of
> this release. The configuration is verified against the code and the build is
> verified locally; an actual production deployment is **NOT TESTED**.

---

## 1. What gets deployed

| Piece | Artifact | Runtime |
|---|---|---|
| API | `backend/` (source, or a container) | Node 22 LTS |
| Frontend | `Frontend/dist/` (static) | any static host / CDN |
| Database | MongoDB Atlas cluster | managed |
| Images | ImageKit | managed (required on ephemeral hosts) |

**Node version: 22 LTS.** Both apps pin it (`engines: "22.x"` in
`backend/package.json` and `Frontend/package.json`, plus a `.nvmrc` in
each). Use Node 22 locally (`nvm use` / `nvm install 22`) — newer major
versions work but are not what the lockfiles were verified against. On
Render, set the environment variable `NODE_VERSION=22` as well.

The frontend is a static SPA. It talks to the API at `VITE_API_BASE_URL`, or at
`/api` on the same origin.

---

## 2. Build

```bash
# frontend
cd Frontend
npm ci
npm run build          # -> Frontend/dist

# backend needs no build step; it runs from source
cd ../backend
npm ci --omit=dev
```

Set `VITE_API_BASE_URL` at **build time** if the API is on a different host:

```bash
# Frontend/.env.production
VITE_API_BASE_URL=https://api.your-domain.com/api
```

If you serve the API under the same domain (recommended — the auth cookie stays
first-party), leave it unset and proxy `/api` and `/uploads` to the backend.

---

## 3. Environment

Full variable list and how to verify each service: [INTEGRATIONS.md](INTEGRATIONS.md).
The short version for production:

```ini
NODE_ENV=production
NODE_VERSION=22
MONGO_URI=mongodb+srv://...
JWT_SECRET=<48 random bytes>
CORS_ORIGINS=https://your-frontend-domain
ORIGIN_ACCESS_URL=https://your-frontend-domain
TRUST_PROXY=1            # 2 when the browser reaches the API through two
                         # proxies, e.g. Vercel rewrite -> Render
GROQ_API_KEY=gsk_...              # required in production (free key)
IMAGEKIT_PUBLICKEY=... / IMAGEKIT_PRIVATEKEY=... / IMAGEKIT_URLENDPOINT=...
SMTP_HOST=... / SMTP_PORT=587 / SMTP_USER=... / SMTP_PASS=... / MAIL_FROM=...

# Payments - choose ONE of the following two:
#   demo mode (portfolio / no real money):
ALLOW_SIMULATED_PAYMENTS=true
#   real gateway (start with test keys, go live only at the end of
#   the checklist in section 8):
# RAZORPAY_KEY_ID=rzp_test_... / RAZORPAY_KEY_SECRET=...
```

**Razorpay is optional.** HomelyHub is a portfolio/demo project, so the
default production payment setup is demo mode: `ALLOW_SIMULATED_PAYMENTS=true`
with the Razorpay keys left empty. Bookings are then confirmed by the
internal gateway and labelled as **demo transactions** in the API
(`simulated: true`, `provider: "simulated"`) and in the UI — they are
never presented as real financial transactions. Booking validation,
availability, pricing, cancellation and double-booking prevention run
exactly the same in both modes.

`assertConfig()` refuses to boot in production when there are **neither**
Razorpay keys **nor** the explicit demo flag, so checkout can never be
silently missing. When both Razorpay keys are present they always take
precedence and every payment signature is verified server-side with a
timing-safe HMAC check.

Never set `MAIL_JSON_TRANSPORT` in production — mail must really be sent.

### CORS is exact-match

`CORS_ORIGINS` must contain the **exact** origin: scheme, host and port, no
trailing slash. `https://homelyhub.in` and `https://www.homelyhub.in` are two
different origins; list both if both are served.

---

## 4. Beginner guide — Vercel + Render + MongoDB Atlas, step by step

The recommended pairing for this repo: **frontend on Vercel**, **API on
Render**, **database on MongoDB Atlas**. All three have a free tier and
no credit card is required. Budget about 30 minutes.

What the pairing looks like:

```
browser ──► https://<project>.vercel.app      (React SPA)
                │  vercel.json rewrites /api/* and /uploads/*
                ▼
            https://<name>.onrender.com      (Express API, Node 22)
                ▼
            MongoDB Atlas (mongodb+srv://…)
```

Because the browser only ever talks to `*.vercel.app`, the auth cookie
stays first-party. The rewrite also means you do **not** set
`VITE_API_BASE_URL` — leave it unset.

### Step 0 — prerequisites

- The repo pushed to GitHub.
- Node 22 locally (`node -v` should say `v22…`; `nvm install 22`).
- Free accounts on <https://vercel.com>, <https://render.com> and
  <https://www.mongodb.com/atlas>.

### Step 1 — MongoDB Atlas (the database)

1. <https://www.mongodb.com/atlas> → **Build a Database** → **M0
   Free** → **Create**.
2. Pick a provider/region close to you → **Finish**. Wait until the
   cluster says `Active`.
3. **Database Access → Add New Database User**: method **Password**,
   click **Autogenerate secure password** and copy it somewhere safe,
   role **Read and write to any database** → **Add User**.
4. **Network Access → Add IP Address → Allow Access from Anywhere
   (0.0.0.0/0)** → **Confirm**. Render's free tier does not publish a
   fixed outgoing IP, so a first deploy cannot be allow-listed more
   tightly; the database is still behind the username/password from
   step 3. (On a paid Render service, replace this with the service's
   egress IPs.)
5. **Database → Connect → Connect your application**: driver
   **Node.js**, version **2.7+** (or latest). Copy the string that
   starts `mongodb+srv://`. Replace `<password>` with the password from
   step 3. Keep it secret — anyone with this string has full access.

### Step 2 — Render (the API)

1. <https://dashboard.render.com> → **New + → Web Service** → connect
   your GitHub account → import the HomelyHub repository.
2. Fill in:
   - **Name**: `homelyhub-api` (this becomes
     `https://homelyhub-api.onrender.com`)
   - **Region**: closest to your users
   - **Root Directory**: `backend`
   - **Runtime**: Node
   - **Build Command**: `npm ci`
   - **Start Command**: `npm start`
3. Before creating, open **Advanced → Environment** (you can also add
   these later) and set:

   ```ini
   NODE_ENV=production
   NODE_VERSION=22
   MONGO_URI=mongodb+srv://… (from Step 1)
   JWT_SECRET=<48 random bytes — see below>
   CORS_ORIGINS=https://PLACEHOLDER-VERCEL-URL
   ORIGIN_ACCESS_URL=https://PLACEHOLDER-VERCEL-URL
   TRUST_PROXY=2
   ALLOW_SIMULATED_PAYMENTS=true   # demo payments, no Razorpay needed
   GROQ_API_KEY=…            (required in production - free key from
                              console.groq.com; Trip Genie needs it)
   IMAGEKIT_PUBLICKEY=… / IMAGEKIT_PRIVATEKEY=… / IMAGEKIT_URLENDPOINT=…
   SMTP_HOST=… / SMTP_PORT=587 / SMTP_USER=… / SMTP_PASS=… / MAIL_FROM=…
   ```

   Payments in this guide are **demo mode** (`ALLOW_SIMULATED_PAYMENTS=true`,
   Razorpay keys empty): the site boots and books without processing any
   money, and every such booking is labelled a demo transaction. To offer
   real Razorpay later, replace the demo line with both
   `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` — keys always take
   precedence over demo mode.

   Generate `JWT_SECRET` locally:

   ```bash
   node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
   ```

   Replace `PLACEHOLDER-VERCEL-URL` in **Step 4** once you know the
   Vercel URL — Render env changes just trigger a redeploy.

   Never set `MAIL_JSON_TRANSPORT` in production — mail must really be
   sent. `ALLOW_SIMULATED_PAYMENTS=true` **is** the supported way to run
   production without Razorpay (see the payments note above); the API
   only refuses to boot when there are neither keys nor that flag.

4. **Create Web Service**. Wait for the banner to say **Live**.
5. Open `https://homelyhub-api.onrender.com/api/health`. You want
   `{"status":"ok"…}`. A crash on start that mentions `MONGO_URI`
   means the SRV string or password is wrong; one that mentions
   `JWT_SECRET` means the variable is missing.

### Step 3 — Vercel (the frontend)

1. **First, edit `Frontend/vercel.json` in the repo**: replace
   `YOUR-API-NAME.onrender.com` (it appears twice) with your Render
   URL from Step 2 — for example `homelyhub-api.onrender.com`. Commit
   and push. This is the rewrite that makes `/api` and `/uploads`
   same-origin.
2. <https://vercel.com/new> → **Import** the GitHub repository:
   - **Root Directory**: `Frontend` (click *Edit* next to the detected
     root if Vercel picked the repo root)
   - Framework preset: **Vite** (detected from the directory)
   - Build command `npm run build` and output `dist` come from
     `vercel.json`; you do not need to retype them.
3. **Deploy**. When it finishes, open the
   `https://<project>.vercel.app` URL — the site loads, but API calls
   still fail until Step 4.

### Step 4 — connect the two

1. Copy the exact Vercel URL from the address bar, e.g.
   `https://homelyhub-abc123.vercel.app` — no trailing slash.
2. Render → your service → **Environment** → set both `CORS_ORIGINS`
   and `ORIGIN_ACCESS_URL` to that URL → **Save** (Render redeploys).
3. On the Vercel site, sign up for a new account. If login/signup
   returns `403` from the API, `CORS_ORIGINS` does not match the
   address bar exactly — scheme, host, and any `www.` must be
   identical.
4. Deep-link check: while signed in, open
   `https://<project>.vercel.app/user/mybookings` and refresh the
   page. It must show the app, not a 404 — that is the SPA fallback in
   `vercel.json` doing its job.

### Step 5 — verify before going live

Run the checklist in section 8 in order. The short version for this
pairing:

1. `GET /api/health` on Render → `200` (its `payments` field says
   `simulated` in demo mode or `razorpay` with keys).
2. Sign up, log out, log in on Vercel.
3. Book a stay end to end — in **demo mode** the UI shows the
   *Demo payment mode* banner, the confirmation says no real money was
   charged, and the booking appears under *My bookings* labelled
   "(demo — no money charged)". With Razorpay configured instead, use
   the **test keys** and the test-mode banner.
4. Password-reset email actually arrives (needs the SMTP variables).
5. Publish a listing with a photo and confirm the image URL is on
   ImageKit — Render's disk is wiped on every redeploy.
6. `npm run check:integrations` on the host passes for every service
   you configured (Razorpay reports `SKIPPED` in demo mode — that is
   expected and honest).

### Why these specific settings exist

- **`TRUST_PROXY=2`** — each request passes two proxies (Vercel edge →
  Render router → your app). With the default of `1`, rate limiting and
  logs would record Render's IP for every visitor.
- **`SameSite=None; Secure` cookies** — production cookies are issued
  this way so a separately hosted frontend can send them; both hosts
  are HTTPS, which the browser requires.
- **`CORS_ORIGINS` exact match** — scheme + host + port, no trailing
  slash; it is the browser-side twin of the Vercel rewrite.
- **ImageKit** — Render's filesystem is ephemeral; local `uploads/`
  disappear on redeploy.
- **SMTP on port 587** — works from Render; use an app password (not
  your account password) and keep `MAIL_FROM` on the same domain with
  SPF/DKIM set, or mail lands in spam. Without SMTP the API still
  boots; password reset then reports that mail is unavailable instead
  of failing silently.
- **Demo mode vs Razorpay** — `ALLOW_SIMULATED_PAYMENTS=true` with no
  keys is the intended portfolio setup: bookings confirm without any
  charge and are labelled demo transactions everywhere. Adding both
  Razorpay keys later switches to the real gateway with full
  server-side signature verification; no code change is needed.
- **No payment webhook** — confirmation comes back through the
  browser; a dropped checkout simply expires its 15-minute hold. See
  section 10 before taking live money.

---

## 5. Option A — other two-host combinations (Railway / Fly / a VPS)

**API on Render / Railway / Fly / a VPS**

- Start command: `npm start` (runs `backend/src/index.js`)
- Health check: `GET /api/health` → `200` with `{"status":"ok"}`
- The process validates configuration and connects to MongoDB **before**
  listening. A bad `JWT_SECRET`, a missing Atlas connection or a production
  guard violation exits non-zero, so the platform shows a failed deploy rather
  than serving a broken app.

**Frontend on Vercel / Netlify / Cloudflare Pages**

- Build command: `npm run build`
- Output directory: `dist`
- Rewrite all routes to `/index.html` (SPA). Vercel and Netlify do this for
  Vite automatically when `dist` is the output; confirm deep links like
  `/user/mybookings` return the app, not a 404.
- If the API is on another domain, configure a rewrite from `/api/*` and
  `/uploads/*` to the API host, and keep `VITE_API_BASE_URL` unset.

---

## 6. Option B — one host behind a reverse proxy

Serve `Frontend/dist` as static files and proxy the API, so everything is one
origin.

**Nginx**

```nginx
server {
  listen 443 ssl http2;
  server_name homelyhub.example.com;

  ssl_certificate     /etc/letsencrypt/live/homelyhub.example.com/fullchain.pem;
  ssl_certificate_key /etc/letsencrypt/live/homelyhub.example.com/privkey.pem;

  # uploaded photos served by the API (skip when using ImageKit)
  client_max_body_size 15m;

  location /api/ {
    proxy_pass         http://127.0.0.1:8080;
    proxy_http_version 1.1;
    proxy_set_header   Host              $host;
    proxy_set_header   X-Real-IP         $remote_addr;
    proxy_set_header   X-Forwarded-For   $proxy_add_x_forwarded_for;
    proxy_set_header   X-Forwarded-Proto $scheme;
  }

  location /uploads/ {
    proxy_pass http://127.0.0.1:8080;
  }

  location / {
    root      /var/www/homelyhub/dist;
    try_files $uri $uri/ /index.html;    # SPA: refresh must not 404
    add_header Cache-Control "no-cache" for index.html;
  }

  location /assets/ {
    root      /var/www/homelyhub/dist;
    expires   1y;
    add_header Cache-Control "public, immutable";
  }
}
```

`TRUST_PROXY` (default `1`) is already wired into
`app.set("trust proxy", …)`, so rate limiting sees the real client IP
from `X-Forwarded-For`. Set `TRUST_PROXY=2` only when there are two
proxies in front of the app (see section 4).

The frontend build must be rebuilt when `VITE_API_BASE_URL` changes — Vite
inlines it.

---

## 7. Database

- Atlas cluster, database `homelyhub`.
- Allowlist the **deployment host's egress IP**, not `0.0.0.0/0`.
- Do **not** run `npm run seed` in production. It refuses unless forced with
  `--allow-production`.
- Create the first admin with `npm run create-admin` (run it on the host with
  the production environment, or promote an account you signed up with).

---

## 8. Deploy checklist

Do these in order. Do not skip 5–7.

1. `npm run verify` passes locally (lint + tests + build).
2. `npm run check:secrets` reports no credentials in tracked files.
3. Environment variables set on the host, `.env` **not** committed.
4. `MONGO_URI` reachable from the host (Network Access updated).
5. `npm run check:integrations` on the host: every configured service `PASS`
   (Razorpay `SKIPPED` is expected in demo mode).
6. One booking end to end: in demo mode confirm it and check the booking is
   labelled a demo transaction; with Razorpay configured use **test keys**.
7. One password-reset email actually arrives.
8. Publish a listing with a photo and confirm the image URL is on ImageKit.
9. Deep-link refresh works (`/user/mybookings` reloads without 404).
10. Demo deployments stop here — no real money can ever be taken. Only if
    you intentionally want real payments: switch to `rzp_live_*` keys,
    place one small real charge, refund it, and check the dashboard.

---

## 9. Backups and operations

- Atlas: enable **Cloud Backup**; test a restore into a scratch cluster once.
- Keep `MAIL_FROM` and the sending domain's SPF/DKIM configured, or mail lands
  in spam.
- Watch the API logs for `request failed` with `statusCode >= 500`; 4xx is
  normal client traffic.
- Rotate `JWT_SECRET` only by logging everyone out (all sessions are signed with
  it).
- Rotated a key? Update `.env` and restart. Nothing else caches it.

---

## 10. What is intentionally not included

- **No Dockerfile.** The app needs no build step and deploys fine from source;
  add a file only if your host requires it.
- **No payment webhooks.** Confirmation is driven by the browser returning from
  checkout. A dropped client leaves a hold that expires after 15 minutes and is
  released automatically, so nothing is double-booked — but a real
  server-to-server webhook is the correct long-term design and is not built.
- **No horizontal-scaling tuning.** The expired-hold sweep is concurrency-safe
  across instances (compare-and-set, verified by tests), but rate limiting is
  per-process in memory. Behind several instances, move rate limiting to Redis
  before relying on it as a security control.
