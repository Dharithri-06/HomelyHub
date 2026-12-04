# HomelyHub — Final Independent Verification Report

> **Updated for the v1.0.0-rc.1 release pass.** The original audit below is
> preserved; the release pass added four defects (D-13 … D-16), all fixed with
> tests proven to fail beforehand, plus a Playwright browser suite that is
> written and discoverable but **cannot execute here** (browser download
> blocked). See the release matrix at the end of this document for the current
> per-area status.

**Branch:** `arena/be4ac4e1-homelyhub` · **Date:** 2026-12-04
**Scope:** full project, frontend + backend + integration, audited independently of the
implementer's completion report.

This report separates what was **verified with evidence**, what is **blocked** by missing
credentials or environment, and what was **not tested**. Nothing in the first section is
claimed on the strength of the implementer's word; each item names how it was checked.

---

## 1. VERIFIED (evidence-backed)

### 1.1 Core booking lifecycle
| Claim | How verified |
|---|---|
| A live payment hold blocks the dates | Two-guest race test → second guest `409` |
| An abandoned hold is released and dates become bookable | Aged hold past window → next guest `201`; stale row `expired`/`failed` |
| Release is global, not per-property | Hold aged on listing B; browsing listing A still released it |
| The public calendar agrees with the database | `blockedRanges` contains the live booking's exact dates, one block only |
| Touching dates are allowed | Checkout day == next check-in → `201` |
| Cancelling releases dates | Cancel → availability empties |
| Price is always server-computed | Client-sent amount ignored; `calculatePrice` from DB |
| Nights maths | Stored dates round-trip exactly; `nightsBetween` matches `[from,to)` |

**Verified by:** 96 backend tests + an 8-check end-to-end run against a real HTTP server and
a real embedded MongoDB.

### 1.2 Payment integrity
| Claim | How verified |
|---|---|
| Gateway signature is timing-safe HMAC | Source review + unit tests |
| A declined payment expires the booking | `simulateFailure` → `402`, booking `expired` |
| A declined booking cannot be retried into a confirmation | Retry → `409` |
| The freed dates can be rebooked | Fresh order on same dates → `201` |
| Confirmation replay is idempotent (no double charge) | Replay → `200` "already verified" |
| A forged order id cannot confirm | Wrong id → `400` |
| Client cannot influence the amount | Server-side calculation only |
| Simulated payments cannot run in production | Boot refused with an explicit reason |
| Production requires real gateway keys | Boot refused when absent |

### 1.3 Authorisation / access control
| Claim | How verified |
|---|---|
| Non-owner cannot read a listing for edit | `PATCH` → `403` |
| Non-owner cannot delete a listing | `DELETE` → `403` |
| Non-owner cannot read another guest's booking | `GET /booking/:id` → `403` |
| Non-owner cannot cancel another guest's booking | `POST /:id/cancel` → `403`; victim's booking still `confirmed` |
| A guest's list only contains their own bookings | Count `0` for the attacker |
| `role` cannot be self-assigned at signup | Requested `admin`, stored `user` |
| Anonymous access to protected routes | `401` across the board |
| Uploads require authentication | Unauthenticated upload → `401` |

### 1.4 Frontend runtime behaviour
Verified with a purpose-built jsdom harness that mounts **the real page components against
the live API** (no browser binary was available in the environment; see §2).

| Claim | How verified |
|---|---|
| All 13 public pages render without crashing | Node count + visible text per page; **0** console errors |
| All 5 authenticated pages render with a real session | Real signup → cookie → real booking → pages show real data |
| A real booking appears with correct status | `BookingDetails` shows "Confirmed" and the listing's real data |
| Empty states are genuine | `Accomodation` renders its own empty state; `MyBookings` shows "Nothing booked yet" |
| Logged-out pages ask for login instead of crashing | `Profile` → "Please log in", `BookingDetails` → clear message |
| Login validates before calling the API | Empty submit → 0 network calls, visible message |
| Login surfaces real API failures | Wrong password → 1 API call, "Incorrect email or password" |
| Signup blocks mismatched passwords | 0 API calls |
| Trip Genie requires a destination | 0 API calls on empty submit |
| Trip Genie reports a missing AI key honestly | 1 API call → "not configured on this server" — no fabricated plan |
| No dead buttons | Static analysis: every `<button>` has a handler or is a submit |
| No broken links | All 11 `Link` targets resolve to a declared route; 6 `navigate()` targets resolve |
| No horizontally-broken mobile layout | 6 pages: no fixed widths > 375 px, no oversized media, no stray scroll containers; CSS uses `max-width` + breakpoints at 1024/768/480 |
| Deep links survive refresh | 6/6 routes return `200` from the built app |
| Production build succeeds | `vite build` PASS (1,062 kB js, gzip 342 kB) |

### 1.5 Security posture
| Claim | How verified |
|---|---|
| XSS is not exploitable | Stored `<script>` payload renders as **inert text** in a real render: 0 script nodes, 0 `onerror` images; no `dangerouslySetInnerHTML` in the codebase |
| Brute force is rate limited | 35 login attempts → `429` with `Retry-After`, window persists |
| Oversized bodies are refused | 13 MB body → `413` |
| CORS rejects unknown origins | `evil.example` → `403` |
| CORS no longer leaks internals | Response has no `stack`, no file paths |
| Preview-host browsing works | Browser-origin request through the proxy → `200` (was `403`/`500`) |
| No secrets committed | No `.env` tracked; no key patterns in tracked files |
| Security headers | `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, CORP present |
| Input validation is enforced server-side | 15/16 hostile listing payloads rejected with `400` |

### 1.6 Build / test health (final state)
```
backend   npm test            96/96 pass
backend   npm run test:e2e     8/8  pass   (real server + real DB)
frontend  npm test             4/4  pass
frontend  npm run lint         0 errors (1 benign warning in QA tooling)
frontend  npm run build        PASS
```

---

## 2. BLOCKED (environment or credentials — cannot be verified here)

| Item | Why blocked | What was done instead |
|---|---|---|
| **Real Razorpay payment** | No live `RAZORPAY_KEY_ID` / `SECRET` | Signature logic unit-tested with real HMAC; the full lifecycle exercised in simulated mode. **A real charge was never made and is not claimed.** |
| **Real Groq AI responses** | No `GROQ_API_KEY` | A local mock server exercised the full matrix: good, fenced, prose, too-many-days, too-few-days, garbage, empty, upstream 500, 429, slow, hallucinated. Failure handling, day-count enforcement and honest 503 were all verified. **Real model output quality is not claimed.** |
| **Email delivery** | No SMTP credentials; `MAIL_JSON_TRANSPORT=true` | Mail content and the reset-password flow verified via the JSON transport outbox. **Actual delivery is not claimed.** |
| **ImageKit CDN upload** | No ImageKit keys | Local-storage fallback verified end-to-end (upload → served URL → delete). **CDN path is not claimed.** |
| **A real browser** | No chromium/firefox binary; `~/.cache/puppeteer/*` is empty | jsdom harness with `SVGElement`/`ShadowRoot`/`XHR` shims mounting the real components against the live API. See §3 for what jsdom cannot cover. |
| **Cross-browser / real-device testing** | No devices or browsers available | Static CSS analysis + DOM-level width checks only. |

---

## 3. UNTESTED (be explicit)

| Item | Why it is untested | Risk |
|---|---|---|
| Pixel-accurate visual layout | jsdom performs no real layout | Medium — CSS reviewed statically, but no screenshot verification |
| Real touch gestures / on-device mobile UX | No device | Medium |
| Leaflet map tile rendering | jsdom has no layout/canvas; tiles need network + browser | Low — all error states (`loading`/`missing`/`error`) are handled in code |
| Real browser `fetch` with `credentials: include` | jsdom cookie jar bypassed with a manual header | Low — the cookie attributes are correct (`HttpOnly; SameSite=Lax`) |
| ImageKit CDN delete path | No keys | Low — local delete path verified |
| Razorpay checkout modal | No keys | Medium — server-side verification is what matters and it is tested |
| Load / concurrency beyond two guests | Out of scope for this audit | Medium — no load testing performed |
| The two pre-existing orphan files in `backend/uploads/properties/` | Gitignored, outside tracked surface | Low |
| D-09 (AI content hallucination) | Accepted risk, disclaimed in the UI | Low |

---

## 4. Defects: fixed vs. outstanding

**Fixed and verified (7):** D-01, D-02, D-03 (Critical) · D-04 (High) · D-05, D-07, D-08 (Medium)
**Hardened (1):** D-06 (not currently reachable)
**Documented, no code change (4):** D-09, D-10, D-11, D-12 — all low impact and argued individually in the defect report.

**No Critical or High defect remains open.**

---

## 5. Honest bottom line

The application is **substantially sound**. Its data integrity, authorisation model and
payment-verification path all held up under adversarial probing, and the two most serious
failures found (D-01, D-02) were *not* visible from reading the completion report — they
required running the system.

The most consequential finding is D-02: the app is completely non-functional whenever it is
served from an origin missing from the CORS allowlist, which is exactly the situation on a
sandbox preview host. It looked like a broken product while the product code was fine.

**What I will not claim:**
- No real payment was processed. The gateway path is verified only through its signature
  logic and simulated mode.
- No real AI response was evaluated. Plumbing, failure handling and honesty were.
- No real browser, real device, or real screen was used. Layout was assessed statically and
  at the DOM level.
- "100% complete" is not a statement this audit can support, and it is not made.

**Confidence by area:** backend correctness/security **high** (96 tests + 8 HTTP checks +
forced-failure injection); frontend functional correctness **high** (13 + 5 live-data
renders, 6 interaction tests); visual/mobile **medium** (static and DOM-level only);
external integrations **blocked** (credentials unavailable).

---

# Release pass — v1.0.0-rc.1 verification matrix

Status categories: **VERIFIED** (evidence in this environment) ·
**BLOCKED** (needs credentials or network I cannot reach) ·
**NOT TESTED** (no attempt possible) · **FAILED**.

## Security and correctness

| Area | Status | Evidence |
|---|---|---|
| Email markup injection (D-13) | **VERIFIED** | 5/5 hostile payloads now `400`; email HTML shows `&lt;script&gt;`, no raw tag; 8 unit tests, 2 fail without the fix |
| Hold-sweep lost update (D-14) | **VERIFIED** | Reproduced `confirmed/paid` → `expired/failed`, then fixed; 6 concurrency tests, failure message asserted without the guard |
| Signature failure freezing dates (D-15) | **VERIFIED** | Path now expires the booking and re-syncs the calendar |
| Orphaned `pending`+`failed` holds | **VERIFIED** | Sweep releases them; test fails without the branch |
| Production seed guard (D-16) | **VERIFIED** | Exits `1` with an explicit message under `NODE_ENV=production` |
| CORS fix does not weaken production | **VERIFIED** | Attacker origin → `403`, **zero** `Access-Control-Allow-Origin` headers, preflight `403`; allowed origin still gets the header; proxy exists only under `server:` so it cannot appear in a production build; the bundle calls relative `/api` |
| Concurrency across instances | **VERIFIED** | Compare-and-set on state read; two simultaneous sweeps tested; a paid booking survives an in-flight write |
| Payment retries | **VERIFIED** | Decline → `402`; retry declined → `409`; rebook released dates → `201` |
| Duplicate confirmations | **VERIFIED** | Replay → `200` idempotent, no double confirm |
| Delayed callbacks | **VERIFIED** | Late confirm on a live hold → `200`; on a cancelled booking → `409` |
| Expired orders | **VERIFIED** | Verify a cancelled booking → `409` |
| Cross-user payment confirmation | **VERIFIED** | `403` |
| Real Razorpay charge | **BLOCKED** | No account/keys; checkout modal never rendered |
| Payment webhooks | **NOT TESTED** | Not implemented (documented limitation) |

## External integrations

| Service | Status | Detail |
|---|---|---|
| MongoDB Atlas | **BLOCKED** | No cluster; SRV lookup and connect path are exercised by `check:integrations` but cannot reach Atlas |
| Groq | **BLOCKED** | No key. Failure handling, day-count enforcement and honest `503` are VERIFIED against a mock server |
| ImageKit | **BLOCKED** | No account. Local-disk upload → serve → delete is VERIFIED |
| SMTP | **BLOCKED** | No account. JSON-transport capture and template escaping are VERIFIED |
| Razorpay test mode | **BLOCKED** | No keys. Signature HMAC and the full simulated lifecycle are VERIFIED |
| Integration self-check tooling | **VERIFIED** | Runs, reports honestly, masks credentials, exits non-zero on failure |

## Browser workflows

| Area | Status | Detail |
|---|---|---|
| Playwright suite authored | **VERIFIED** | 10 journeys × 2 projects; `playwright test --list` discovers 20 tests |
| Playwright execution | **BLOCKED** | `npx playwright install chromium` fails: download blocked. Exact error captured |
| Real-browser rendering / layout | **NOT TESTED** | No browser binary available |
| jsdom render coverage | **VERIFIED** | 13 public + 5 authenticated pages, 0 console errors — this is **not** a substitute for real-browser verification |

## Build and quality

| Area | Status | Result |
|---|---|---|
| Backend tests | **VERIFIED** | 111/111 |
| Frontend unit tests | **VERIFIED** | 4/4 |
| End-to-end HTTP checks | **VERIFIED** | 8/8 (real server + real MongoDB) |
| Lint | **VERIFIED** | 0 errors, 1 benign warning |
| Production build | **VERIFIED** | 1,062 kB js (342 kB gzip) |
| Root scripts (`setup`, `dev`, `test`, `verify`) | **VERIFIED** | `npm run dev` boots API + web; proxied API returns `200` |
| Secret scan | **VERIFIED** | Clean; planted-key test confirms it detects and never prints values |
| Production deployment | **NOT TESTED** | Nothing was deployed, by instruction |

## Release readiness verdict

**Ready as a release candidate; not verified for production traffic.**

The code is in the best state it has been: every executable test passes, four
additional defects were found and closed during this pass, and the remaining
unknowns are all *environmental* rather than *code* — real provider
credentials, a real browser, and a real host.

To promote this to production, complete the four BLOCKED checks in
[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) §7 on infrastructure with real
credentials. Until then, the accurate description is **"stable release
candidate, externally unverified."**
