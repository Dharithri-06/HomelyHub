# HomelyHub v1.0.0-rc.1 — Release candidate

A homestay booking site: guests browse and book stays with real date and price
rules, hosts publish listings, and an AI assistant drafts trip plans and
listing descriptions. React + Vite frontend, Node/Express + MongoDB API.

This is a **release candidate**. It is functionally complete and passes every
test that can run in this environment; the items under *Not verified* must be
checked on infrastructure with real credentials and a real browser before it is
called production-ready.

---

## What is in this release

- Booking lifecycle with date holds, server-computed pricing and overlap rules.
- Host listing management with photo uploads (ImageKit or local disk).
- Authentication with httpOnly cookies, password reset, and role separation.
- Trip Genie (AI trip planning) and AI listing descriptions, both server-side.
- Razorpay payments with timing-safe signature verification, plus a clearly
  labelled simulated gateway for development.
- Rate limiting, security headers, input validation, and an exact-match CORS
  allowlist.
- 111 backend tests, 8 end-to-end HTTP checks, 4 frontend unit tests, a
  Playwright browser suite (20 tests across desktop and mobile), and a jsdom
  render harness for pages.

## Fixes since the previous report

| ID | Severity | Fix |
|---|---|---|
| D-13 | Medium | Markup rejected in listing text **and** escaped at the email boundary. The `<script>` payload the audit found un-rejected was a real stored-XSS vector through confirmation email, not harmless. |
| D-14 | Medium | Expired-hold sweep is now a compare-and-set; it can no longer overwrite a booking that was paid mid-sweep. |
| D-15 | Medium | A failed Razorpay signature now expires the hold instead of blocking the dates forever. |
| D-16 | Medium | `npm run seed` refuses to run in production. |

Earlier critical fixes, still covered by regression tests: expired holds are
released globally before any availability decision; the dev proxy no longer
breaks every API call on a preview host; CORS refusals return a clean 403 with
no stack trace; failed listing saves roll back their uploaded files; booked
dates compare by calendar day so the picker is correct in every timezone.

## Known limitations

- **No payment webhooks.** Confirmation depends on the browser returning from
  checkout. Abandoned holds expire and release automatically, so nothing is
  double-booked, but a dropped client leaves the guest unconfirmed until they
  retry.
- **Rate limiting is per process.** Fine for one instance; behind several,
  move it to Redis before treating it as a security control.
- **AI prose is not fact-checked.** Day counts and property references are
  enforced; the activities themselves are suggestions and are disclaimed in
  the UI.

## Not verified in this release

Real Razorpay charge, real Groq completion, real SMTP delivery, real ImageKit
upload, MongoDB Atlas connection, and every Playwright browser test — all
**blocked** by missing credentials or a blocked browser download. See
[QA_VERIFICATION_REPORT.md](QA_VERIFICATION_REPORT.md) for the exact status of
each.

## Upgrade / first run

```bash
npm run setup
npm run dev
```

Then <http://localhost:5173>. Windows: [docs/WINDOWS_SETUP.md](docs/WINDOWS_SETUP.md).
Integrations: [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md).
Deployment: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).
Rotate before launch: [docs/CREDENTIAL_ROTATION.md](docs/CREDENTIAL_ROTATION.md).
