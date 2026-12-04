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
| API | `backend/` (source, or a container) | Node 20+ |
| Frontend | `Frontend/dist/` (static) | any static host / CDN |
| Database | MongoDB Atlas cluster | managed |
| Images | ImageKit | managed (required on ephemeral hosts) |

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
MONGO_URI=mongodb+srv://...
JWT_SECRET=<48 random bytes>
CORS_ORIGINS=https://your-frontend-domain
ORIGIN_ACCESS_URL=https://your-frontend-domain
GROQ_API_KEY=gsk_...
IMAGEKIT_PUBLICKEY=... / IMAGEKIT_PRIVATEKEY=... / IMAGEKIT_URLENDPOINT=...
SMTP_HOST=... / SMTP_PORT=587 / SMTP_USER=... / SMTP_PASS=... / MAIL_FROM=...
RAZORPAY_KEY_ID=rzp_live_... / RAZORPAY_KEY_SECRET=...
```

Never set `ALLOW_SIMULATED_PAYMENTS` or `MAIL_JSON_TRANSPORT` in production. The
API refuses to boot with simulated payments when `NODE_ENV=production`.

### CORS is exact-match

`CORS_ORIGINS` must contain the **exact** origin: scheme, host and port, no
trailing slash. `https://homelyhub.in` and `https://www.homelyhub.in` are two
different origins; list both if both are served.

---

## 4. Option A — two hosts (typical)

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

## 5. Option B — one host behind a reverse proxy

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

`app.set("trust proxy", 1)` is already enabled, so rate limiting sees the real
client IP from `X-Forwarded-For`.

The frontend build must be rebuilt when `VITE_API_BASE_URL` changes — Vite
inlines it.

---

## 6. Database

- Atlas cluster, database `homelyhub`.
- Allowlist the **deployment host's egress IP**, not `0.0.0.0/0`.
- Do **not** run `npm run seed` in production. It refuses unless forced with
  `--allow-production`.
- Create the first admin with `npm run create-admin` (run it on the host with
  the production environment, or promote an account you signed up with).

---

## 7. Deploy checklist

Do these in order. Do not skip 5–7.

1. `npm run verify` passes locally (lint + tests + build).
2. `npm run check:secrets` reports no credentials in tracked files.
3. Environment variables set on the host, `.env` **not** committed.
4. `MONGO_URI` reachable from the host (Network Access updated).
5. `npm run check:integrations` on the host: every configured service `PASS`.
6. One real booking end to end with **Razorpay test keys**.
7. One password-reset email actually arrives.
8. Publish a listing with a photo and confirm the image URL is on ImageKit.
9. Deep-link refresh works (`/user/mybookings` reloads without 404).
10. Then, and only then, switch to `rzp_live_*` keys and place one small real
    charge to confirm the live path, refund it, and check the dashboard.

---

## 8. Backups and operations

- Atlas: enable **Cloud Backup**; test a restore into a scratch cluster once.
- Keep `MAIL_FROM` and the sending domain's SPF/DKIM configured, or mail lands
  in spam.
- Watch the API logs for `request failed` with `statusCode >= 500`; 4xx is
  normal client traffic.
- Rotate `JWT_SECRET` only by logging everyone out (all sessions are signed with
  it).
- Rotated a key? Update `.env` and restart. Nothing else caches it.

---

## 9. What is intentionally not included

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
