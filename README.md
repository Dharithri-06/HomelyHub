# HomelyHub

A homestay booking site for India — browse and filter stays, publish your own
place, book with real date and price rules, and plan a trip with an AI
assistant. React + Vite on the front, Node/Express + MongoDB on the back.

```
HomelyHub/
├── Frontend/     React 18 + Vite + Redux Toolkit
├── backend/      Express API + Mongoose models + tests
├── docs/         setup, integration and deployment guides
└── scripts/      release helpers (secret scan, clean)
```

**Documentation**

| Guide | What it covers |
|---|---|
| [docs/WINDOWS_SETUP.md](docs/WINDOWS_SETUP.md) | Windows + VS Code, from a fresh clone to a running app |
| [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md) | Atlas, Groq, ImageKit, SMTP, Razorpay — variables and how to verify each |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | building, hosting, reverse proxy, pre-launch checklist |
| [QA_DEFECT_REPORT.md](QA_DEFECT_REPORT.md) | the independent audit: what was found and fixed |
| [QA_VERIFICATION_REPORT.md](QA_VERIFICATION_REPORT.md) | what is verified, blocked and untested |

---

## Quick start

You need **Node 22 LTS** (`.nvmrc` pins it in both apps; newer majors
work but are not what the lockfiles were verified against). A MongoDB
server is optional for a first look — see
[Running without MongoDB](#running-without-mongodb). On Windows see
[docs/WINDOWS_SETUP.md](docs/WINDOWS_SETUP.md).

**From the repository root, two commands:**

```bash
npm run setup     # installs backend + frontend from their lockfiles
npm run dev       # API (with embedded MongoDB) + frontend together
```

Then open <http://localhost:5173> and log in as the seeded demo host.

The rest of this section shows the same thing step by step, if you prefer
separate terminals or your own database.

### 1. Backend

```bash
cd backend
npm install
cp .env.example .env          # then edit JWT_SECRET and MONGO_URI at minimum
npm start                     # http://localhost:8080
```

`npm start` runs `src/index.js`, which loads and validates the configuration,
connects to MongoDB (with retries), and only then starts listening. A
production boot **refuses to start** if the database is unreachable or a
secret is missing; in development it starts anyway and only `/api/health`
answers until the database comes up, so you can see the app is alive.

### 2. Frontend

```bash
cd Frontend
npm install
npm run dev                   # http://localhost:5173
```

The dev server proxies `/api` and `/uploads` to `http://localhost:8080`
(override with `VITE_DEV_API_TARGET`). The browser therefore only ever talks
to one origin, which keeps the auth cookie first-party and avoids CORS in
development.

### 3. Something to look at

```bash
cd backend
npm run dev:embedded          # API + a real in-process MongoDB, seeded
```

This starts a real MongoDB inside the API process and seeds three demo
listings with a demo host (`host@homelyhub.demo` / `HomelyHub@123`). It is a
developer convenience — production never uses it.

If you already have MongoDB running, seed it directly instead:

```bash
cd backend
npm run seed                  # adds demo listings if they are missing
npm run seed -- --reset       # removes the demo host and their listings
```

### 4. An administrator

```bash
cd backend
npm run create-admin          # prompts for email, name, phone, password
npm run create-admin -- --email me@example.com --name "Me"
```

Creating an admin for an existing account just promotes it.

---

## Running without MongoDB

The API can boot without a database, but nothing except `/api/health` will
work — every data route answers `503` with a clear message instead of
hanging or pretending to have data. That is deliberate, and it is what you
see in a fresh checkout before `MONGO_URI` points at a running server.

To get a database the easy way:

| Option | Command |
| --- | --- |
| Local install | `brew install mongodb-community` / `apt install mongodb-org`, then `mongod` |
| Docker | `docker run -d -p 27017:27017 --name homelyhub-db mongo:7` |
| Atlas | create a free cluster and copy the connection string into `MONGO_URI` |
| Nothing installed | `npm run dev:embedded` (see above) |

---

## Environment variables

Everything is documented in [`backend/.env.example`](backend/.env.example)
and [`Frontend/.env.example`](Frontend/.env.example). Copy the example and
fill in what you need — nothing else in the repo reads `process.env`
directly, `src/config/env.js` is the single loader.

The values that matter:

| Variable | Needed for | Notes |
| --- | --- | --- |
| `MONGO_URI` | everything | the API retries, then reports the failure |
| `JWT_SECRET` | login | long random string; **the app refuses to start in production without it** |
| `CORS_ORIGINS` | deployed frontend | comma separated list of allowed origins |
| `GROQ_API_KEY` | Trip Genie + description writer | without it those two features answer `503` and say why |
| `RAZORPAY_KEY_ID` / `_SECRET` | real payments (optional) | leave both empty to run in demo mode instead |
| `ALLOW_SIMULATED_PAYMENTS` | demo payments | production: set `=true` to run without Razorpay (portfolio/demo deploys) |
| `IMAGEKIT_*` | image hosting | without them uploads are written to `backend/uploads` (dev only) |
| `SMTP_*` | password reset + booking mail | without them mail is logged, never sent |

Generate a secret with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

### Payments: demo mode vs real Razorpay

Razorpay is **optional** — HomelyHub is a portfolio/demo project and is
meant to run without processing money.

**Demo mode** (the default outside production; in production it must be
enabled explicitly with `ALLOW_SIMULATED_PAYMENTS=true` and no Razorpay
keys) confirms bookings through an internal gateway that:

- labels every response `simulated: true` and shows a plain-language
  **demo payment mode** banner in the UI — a demo booking is never
  presented as a real financial transaction,
- stores the booking with `payment.provider: "simulated"` and shows
  "(demo — no money charged)" in *My bookings*,
- never contacts Razorpay and never claims money moved,
- still runs the full booking pipeline: date availability, pricing from
  the database, guest capacity, cancellation, and double-booking
  prevention are identical in both modes.

`assertConfig()` refuses to boot in production when there are **neither**
Razorpay keys **nor** the explicit demo flag, so a live site can never
silently drop checkout.

**Real mode** — set **both** `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`
and the API switches to the real gateway: it creates a real order, and on
confirmation it verifies the HMAC signature with `RAZORPAY_KEY_SECRET`
before a booking is ever marked paid. Keys always take precedence over
demo mode. Set them only when you intentionally want real money; start
with `rzp_test_*` keys.

The client never sends a price. The amount always comes from the listing in
the database, and the confirmation step re-checks the dates before marking
anything paid.

---

## Testing

```bash
cd backend
npm test              # everything
npm run test:unit     # pure functions, no database, ~0.5s
npm run test:api      # real Express app + real MongoDB
```

Unit tests cover the rules that are easy to get wrong: stay dates, overlap,
pricing, guest capacity, AI JSON repair and normalisation, description
validation, and payment signature verification. API tests drive the actual
Express app with supertest and a real database: signup/login/reset, listing
CRUD and ownership, search and pagination, the whole booking and payment
lifecycle including double-booking and replay attempts, host dashboards, and
the seed/admin scripts.

**Database for the API tests.** The suite uses, in order:

1. `@0q/embedded-mongodb` — a real MongoDB that runs in-process. On some
   base images its prebuilt binary asks for glibc 2.38 and fails to load. If
   that happens, run `npm run test:db:setup` once (it rewrites the version
   tags of the local copy in `node_modules` so the C23 integer parsing
   symbols resolve by their classic names — nothing outside `node_modules`
   is touched).
2. `TEST_MONGO_URI`, if you would rather use a server you control:
   `TEST_MONGO_URI=mongodb://127.0.0.1:27017/homelyhub_test npm run test:api`.
3. Otherwise the database suites **report themselves as skipped, with the
   reason**. They are never silently green. The database is dropped at the
   end of the run.

```bash
cd Frontend
npx eslint .          # 0 errors
npm run build         # production bundle
```

---

## How it fits together

```
Frontend/src
├── pages or components per route
├── store/           Redux slices + thunks, one folder per feature
├── utils/axios.js   one axios instance, credentials on, error messages parsed once
└── ai/              thin clients for the two AI endpoints

backend/src
├── config/env.js    single config loader + production validation
├── index.js         boot → connect → listen → graceful shutdown
├── app.js           buildApp(): middleware, routers, 404, error handler
├── routes/          URL → controller, with auth and upload middleware
├── controllers/     request in, one consistent JSON envelope out
├── services/        availability, pricing, payments (the rules)
├── ai/              prompts, JSON repair, normalisation
├── models/          User, Property, Booking (+ indexes)
├── middleware/      auth, ownership, rate limit, requireDatabase, errors
└── utils/           validate, APIFeatures, mail, storage, logger
```

Every response is one of:

```jsonc
{ "status": "success", "data": { ... } }
{ "status": "fail", "message": "human readable reason" }
```

with the matching HTTP status. Errors are raised as `AppError` and rendered
by one handler, so nothing leaks a stack trace or a database message to the
client — those go to the log instead.

### Dates, prices, and double bookings

- A stay occupies the nights `[check-in, check-out)`. One guest leaving on
  the 13th and another arriving on the 13th is fine; anything that shares a
  night clashes.
- `create-order` validates the dates, the guest count, and the calendar,
  then writes a `pending` booking that **reserves the nights for 15
  minutes**. Two people cannot pay for the same nights at the same time.
- The price is `pricePerNight × nights`, read from the database. A price in
  the request body is ignored.
- `verify-payment` confirms the signature (real gateway) or the demo
  order (demo mode), re-checks the calendar, then marks the booking
  paid and re-syncs the property calendar. Repeating the call returns
  the same booking rather than charging twice.
- Cancelling, or a failed payment, releases the nights immediately.

### AI

Both features call Groq (Llama) server-side; the API key never reaches the
browser.

- **Description writer** — takes the listing facts the host entered and
  writes a description. It is explicitly told not to invent amenities the
  host did not select; the output is a draft in an editable textarea, never
  saved behind the host's back.
- **Trip Genie** — returns JSON, which is repaired if needed (fences, prose,
  trailing commas), validated, and normalised to exactly the requested
  number of days before it is returned. The stays it suggests are then
  looked up in MongoDB — if no listing matches, it says so instead of
  inventing one.

Without `GROQ_API_KEY` both endpoints answer `503` with a message that names
the missing setting. Nothing is faked.

### Maps

Property maps use Leaflet with OpenStreetMap tiles, centred on the listing's
stored coordinates or its city. No coordinates are invented — if a listing
has none, the map shows the city area and says so.

---

## Deployment

The full beginner guide — **Vercel (frontend) + Render (API) + MongoDB
Atlas (database), click by click** — is section 4 of
[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). The shape of it:

1. **Atlas**: create a free M0 cluster, a database user, network
   access, and copy the `mongodb+srv://…` connection string.
2. **Render**: new Web Service, Root Directory `backend`, build
   `npm ci`, start `npm start`, `NODE_VERSION=22`, and the production
   environment variables (`MONGO_URI`, `JWT_SECRET`, `TRUST_PROXY=2`,
   `CORS_ORIGINS`, …). Health check `GET /api/health`.
3. **Vercel**: import the repo with Root Directory `Frontend`; edit
   `Frontend/vercel.json` first so the `/api` and `/uploads` rewrites
   point at your Render URL. No `VITE_API_BASE_URL` needed — the
   browser stays same-origin.
4. Put the exact Vercel URL into `CORS_ORIGINS` / `ORIGIN_ACCESS_URL`
   on Render, then run the deploy checklist (section 8). For a
   portfolio demo, set `ALLOW_SIMULATED_PAYMENTS=true` and leave the
   Razorpay keys empty — no money can move. If you ever want real
   payments, use Razorpay **test** keys first, never live keys until
   the checklist passes.

### Backend (Render / Railway / Fly / a VPS)

1. Set the environment variables from `.env.example`. At minimum:
   `NODE_ENV=production`, `MONGO_URI`, `JWT_SECRET`, `CORS_ORIGINS`,
   `ORIGIN_ACCESS_URL`.
2. Build: none (`npm install` is enough).
3. Start: `npm start`.
4. Health check: `GET /api/health`. It returns `200` with the AI and payment
   mode so you can see at a glance whether the keys took effect.

Behind a proxy the app trusts one hop by default
(`TRUST_PROXY=1` → `app.set("trust proxy", …)`), so rate limiting and
logs see the real client IP. When the request passes **two** proxies —
Vercel rewrite → Render — set `TRUST_PROXY=2` on Render (details in
[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)).

### Frontend (Vercel / Netlify / static hosting)

1. Same-origin is the default: with `Frontend/vercel.json` rewriting
   `/api` and `/uploads` to the API, leave `VITE_API_BASE_URL` unset.
   For a static host without rewrites, set
   `VITE_API_BASE_URL=https://your-api-host/api` instead.
2. Build command `npm run build`, output directory `dist`.
3. Add the site's origin to the backend's `CORS_ORIGINS`.

In development the auth cookie is `SameSite=Lax`. In production it is
issued as `SameSite=None; Secure` (see `src/utils/token.js`) so a separately
hosted frontend can still send it — which means **the API must be served
over HTTPS in production**, or the browser will drop the cookie.

### Before you take real money

Skip this section entirely for a demo deployment running with
`ALLOW_SIMULATED_PAYMENTS=true` — then no real money can be taken at all.
Full checklist and per-service verification: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)
and [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md).

- Rotate `JWT_SECRET` from the example value and never commit it.
- Decide the payment mode: either set both Razorpay keys, or set
  `ALLOW_SIMULATED_PAYMENTS=true` (demo). Production refuses to boot
  with neither.
- Set `IMAGEKIT_*` so uploads survive a redeploy (the local disk does not).
- Set the SMTP values, or password reset reports that mail is unavailable.
- Run `npm run create-admin` once against the production database.
- Run `npm run check:integrations` **on the host** and confirm every service passes.
- Do **not** run `npm run seed` in production. It refuses unless forced with
  `--allow-production`.

---

## API at a glance

Base path `/api/v1/rent`. Full list in the route files.

| Method | Path | Auth | What it does |
| --- | --- | --- | --- |
| `GET` | `/listing` | — | search, filter, sort, paginate |
| `GET` | `/listing/filters` | — | amenity/type vocabulary for the UI |
| `GET` | `/listing/:id` | — | one listing |
| `GET` | `/listing/:id/availability` | — | blocked nights |
| `GET` | `/listing/host/mine` | user | my listings |
| `POST` | `/listing` | user | publish (multipart, up to 12 photos) |
| `PATCH` | `/listing/:id` | owner | edit |
| `DELETE` | `/listing/:id` | owner | remove |
| `POST` | `/user/signup` · `/login` · `/logout` | — | session (httpOnly cookie) |
| `GET` | `/user/me` | user | current user |
| `PATCH` | `/user/updateMe` · `/updateMyPassword` | user | profile |
| `POST` | `/user/forgotPassword` | — | reset mail (never reveals if the address exists) |
| `PATCH` | `/user/resetPassword/:token` | — | single-use token |
| `POST` | `/user/generateDescription` | user | AI description draft |
| `POST` | `/booking/create-order` | user | validate, price, hold |
| `POST` | `/booking/verify-payment` | user | verify, confirm (idempotent) |
| `GET` | `/booking` | user | my bookings |
| `GET` | `/booking/:bookingId` | owner | one booking |
| `POST` | `/booking/:bookingId/cancel` | owner | cancel, release nights |
| `POST` | `/trip` | — | AI trip plan + matching stays |
| `GET` | `/trip/status` | — | is the AI configured? |
| `GET` | `/api/health` | — | liveness, uptime, modes |

---

## Security notes

- Passwords are bcrypt hashed and never selected by default; the API never
  returns them.
- Sessions are httpOnly cookies; a token made before a password change stops
  working (`changedPasswordAfter`).
- Reset tokens are random, hashed at rest, single-use, and expire in 10
  minutes. `forgotPassword` always answers the same way, so it cannot be
  used to discover which addresses are registered.
- Login answers identically for an unknown email and a wrong password.
- Ownership is checked on the server for every listing and booking write.
  A role sent in a signup request is ignored.
- Rate limits on the API generally, and tighter ones on the auth routes.
- Search input is allow-listed and coerced before it reaches Mongo, so a
  crafted query string cannot inject operators.
- Payment signatures are verified with a timing-safe comparison. A failed
  verification is a hard failure — there is no "skip check" path.
- Logs are structured JSON with the password, token, and payment fields
  redacted.

---

## Licence

ISC.
