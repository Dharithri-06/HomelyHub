# HomelyHub — Windows setup (VS Code)

Everything here is run from **PowerShell** in the project folder. Commands are
written for Windows; the only differences from macOS/Linux are `copy` instead
of `cp` and backslash paths.

---

## 0. What you need

| Requirement | Version | How to check |
|---|---|---|
| Node.js | **20 LTS or newer** (22 recommended) | `node -v` |
| npm | ships with Node | `npm -v` |
| Git | any recent | `git --version` |
| MongoDB | **not required for a first look** | see below |

Install Node from <https://nodejs.org> (choose LTS). Then close and reopen
VS Code so it picks up the new `PATH`.

You do **not** need to install MongoDB to run the app: the backend has an
embedded-MongoDB dev mode (`npm run dev:api`) that runs a real MongoDB inside
the API process. You only need a database of your own for persistent local
data, or MongoDB Atlas for a deployment.

---

## 1. Get the code

```powershell
cd C:\
mkdir projects
cd projects
git clone <your-repo-url> HomelyHub
cd HomelyHub
```

---

## 2. Install everything (one command)

From the **repository root**:

```powershell
npm run setup
```

That installs the backend and the frontend from their lockfiles (`npm ci`),
so you get exactly the versions this release was tested with.

> `npm ci` deletes and reinstalls `node_modules`. If you want an incremental
> install instead, use `npm run setup:backend` then `npm run setup:frontend`,
> or plain `npm install` in each folder.

---

## 3. Configure the environment

The backend reads `backend\.env`. Copy the template:

```powershell
copy backend\.env.example backend\.env
notepad backend\.env
```

Minimum for local development — the app runs with just these:

```ini
NODE_ENV=development
PORT=8080
MONGO_URI=mongodb://127.0.0.1:27017/homelyhub
JWT_SECRET=<paste a long random string>
CORS_ORIGINS=http://localhost:5173
ALLOW_SIMULATED_PAYMENTS=true
```

Generate a `JWT_SECRET`:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Leave the Groq, SMTP, ImageKit and Razorpay values empty unless you are
testing those services — the app degrades honestly (Trip Genie says it is not
configured instead of inventing a plan). See
[INTEGRATIONS.md](INTEGRATIONS.md) for those keys.

> `.env` is gitignored. Never commit it, and never paste its contents into a
> chat, issue or screenshot.

---

## 4. Start it

**One command (opens both):**

```powershell
npm run dev
```

This runs the API with its own bundled MongoDB *and* the frontend together.
Open <http://localhost:5173>.

**Or two terminals**, which is easier to read:

```powershell
# terminal 1
npm run dev:api       # API + embedded MongoDB + demo data on :8080

# terminal 2
npm run dev:web       # Vite dev server on :5173
```

If you already run your own MongoDB (local service or Atlas) and set
`MONGO_URI`, use this instead of `dev:api`:

```powershell
npm run dev:prod-db
```

### Demo login

`npm run dev:api` seeds demo data and prints:

```
host login : host@homelyhub.demo
password   : HomelyHub@123
```

These are demo credentials for local data only.

---

## 5. Database setup and seeding

### Option A — embedded (zero install)

```powershell
npm run dev:api
```

Seeds automatically on first start. Data lives in `backend\.embedded-db\`.

### Option B — your own MongoDB

1. Create the database in MongoDB Compass, `mongosh`, or Atlas.
2. Put the connection string in `backend\.env` as `MONGO_URI`.
3. Ensure the folder exists by starting the API once, then seed:

```powershell
npm run seed            # creates the demo host + three listings
npm run seed:reset      # removes demo data first
```

Seeding **refuses to run** when `NODE_ENV=production` unless you add
`-- --allow-production`, so demo listings cannot be written into a live
database by accident.

### Create an administrator

```powershell
npm run create-admin
# or
npm run create-admin -- --email you@example.com --name "Your Name"
```

---

## 6. Run the tests

```powershell
npm test                # backend (111 tests) + frontend unit tests
npm run test:backend    # backend only
npm run test:frontend   # frontend only
npm run test:e2e        # end-to-end HTTP checks against a real server + DB
npm run lint            # ESLint
npm run build           # production build of the frontend
npm run verify          # lint + tests + build, in the order CI uses
```

### Browser tests (Playwright)

These need a browser binary and are the only tests that drive a real browser.

```powershell
# one time, downloads Chromium (~150 MB)
npx --prefix Frontend playwright install chromium

# terminal 1: the API must be up
npm run dev:api

# terminal 2
npm run test:ui                 # both desktop and mobile viewports
npm run test:ui -- --project=desktop-chromium
npm run test:ui -- --project=mobile-chromium
npm run test:ui:report          # open the HTML report after a run
```

The Playwright config starts Vite automatically; it does not start the API, so
keep `npm run dev:api` running.

> If `playwright install` is blocked by a proxy or firewall, set
> `HTTPS_PROXY` and retry, or install the drivers with
> `npx playwright install --with-deps chromium` in an elevated shell.

---

## 7. Production build locally

```powershell
npm run build
```

Output is in `Frontend\dist\`. To preview exactly what will be served:

```powershell
cd Frontend
npm run preview
```

---

## 8. Common problems

| Symptom | Cause | Fix |
|---|---|---|
| `EADDRINUSE :8080` | another process holds the port | `netstat -ano \| findstr :8080` then `taskkill /PID <pid> /F`, or change `PORT` |
| `EADDRINUSE :5173` | Vite already running or port taken | it moves to 5174 automatically; add that origin to `CORS_ORIGINS` |
| `Origin ... is not allowed by CORS` in the console | the page is served from an origin missing from `CORS_ORIGINS` | add the exact origin (scheme + host + port), restart the API |
| API says *Email delivery is not configured* | SMTP not set | expected in dev; mail is captured in memory when `MAIL_JSON_TRANSPORT=true` |
| Trip Genie says *not configured* | no `GROQ_API_KEY` | expected; add the key to enable it |
| `Payments are not configured: set RAZORPAY_KEY_ID + RAZORPAY_KEY_SECRET, or set ALLOW_SIMULATED_PAYMENTS=true …` | production boot with neither real keys nor demo mode | set `ALLOW_SIMULATED_PAYMENTS=true` for a demo deployment, or configure both Razorpay keys |
| `Set BOTH RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET, or leave both empty` | half-configured gateway | fill in the missing key or empty both |
| Embedded MongoDB fails to start | leftover lock or antivirus | delete `backend\.embedded-db\`, retry; exclude the folder from real-time scanning |
| `npm ci` fails after editing a lockfile | lockfile out of sync | `npm install` in that folder to regenerate, then commit the lockfile |

---

## 9. VS Code extras (optional)

Recommended extensions: **ESLint**, **Prettier**, **Tailwind CSS IntelliSense**
is not needed here, and **Playwright Test for VSCode** if you plan to run the
browser suite from the editor.

A `.editorconfig`-free repo: formatting is enforced by ESLint
(`npm run lint`), so run it before committing.
