# External integrations — configuration and verification

Every setting below lives in `backend/.env`. Copy `backend/.env.example` and
fill in only the services you need; the app detects what is configured and
degrades honestly for the rest (no fake AI, no fake payments).

After configuring anything, prove it works with:

```powershell
npm run check:integrations
```

That command reads the same config the app uses, makes **one cheap real call**
per service, and prints `PASS` / `FAIL` / `SKIPPED`. It never prints a
credential, and it never charges money.

> **Status of these integrations in this environment: BLOCKED.** No MongoDB
> Atlas cluster, Groq key, ImageKit account, SMTP account or Razorpay account
> was available, and outbound network access to those providers is restricted.
> The configuration, variable names and verification procedure below are
> verified against the code; the live calls are not.

---

## MongoDB Atlas

### Variables

| Variable | Example |
|---|---|
| `MONGO_URI` | `mongodb+srv://<user>:<password>@<cluster>.mongodb.net/homelyhub?retryWrites=true&w=majority` |

### Setup

1. Create a free cluster at <https://cloud.mongodb.com>.
2. **Database Access** → add a user with **Read and write to any database**
   (or scope it to the `homelyhub` database).
3. **Network Access** → add your IP. For a cloud host use its static/egress IP,
   not `0.0.0.0/0`, unless that is a deliberate trade-off.
4. **Connect → Drivers** → copy the SRV connection string.
5. Replace `<password>`. **Percent-encode** any of `@ : / ? # [ ] %` in the
   password (for example `pa$$w@rd` becomes `pa%24%24w%40rd`).
6. Ensure the database name is present before the `?` (`/homelyhub`).

### Verify

```powershell
npm run check:integrations
```

Expect:

```
PASS     Atlas DNS (SRV) - 3 node(s) resolved
PASS     MongoDB - Atlas · mongod 7.0.x · ping=1
```

### Gotchas

- **SRV lookup failures** are almost always DNS: corporate VPNs, some ISPs and
  Docker's default resolver block SRV records. Test with
  `nslookup -type=SRV _mongodb._tcp.<your-cluster-host>`. If only SRV is
  blocked, use the non-SRV `mongodb://` multi-host string from Atlas.
- **`ECONNREFUSED` on a `mongodb+srv` host** means the network, not the
  password. The app logs the real reason rather than retrying forever.
- Atlas pauses idle free clusters; the first connection after a pause is slow.

---

## Groq (Trip Genie + listing description)

### Variables

| Variable | Example |
|---|---|
| `GROQ_API_KEY` | `gsk_...` (from <https://console.groq.com/keys>) |
| `GROQ_MODEL` | `openai/gpt-oss-120b` (default; must exist in your account) |
| `AI_TIMEOUT_MS` | `25000` |
| `GROQ_BASE_URL` | optional — leave unset for the real API |

### Setup

1. Create a key at <https://console.groq.com/keys>.
2. Paste it into `GROQ_API_KEY`.
3. If you want a different model, confirm the exact id exists in your account's
   model list (see the verification below) — a wrong id fails every AI call.

### Verify

```powershell
npm run check:integrations
```

Expect `PASS  Groq - key works · model "openai/gpt-oss-120b" is available`.

In the app: **Trip Genie** should produce a day-by-day plan, and the listing
form's *Write with AI* button should fill a description. If the key is absent,
both say *not configured* rather than inventing content.

### Gotchas

- `GROQ_API_KEY` is **required in production** (the API refuses to boot
  without it) so a released deployment cannot silently ship a dead AI feature.
- The AI returns JSON that is normalised server-side: day counts are enforced,
  and a malformed response is reported as an error instead of half-rendering.
- Costs: a plan is one completion. `AI_TIMEOUT_MS` stops a hung request.

---

## ImageKit (property photos)

### Variables

| Variable | Example |
|---|---|
| `IMAGEKIT_PUBLICKEY` | `public_...` |
| `IMAGEKIT_PRIVATEKEY` | `private_...` |
| `IMAGEKIT_URLENDPOINT` | `https://ik.imagekit.io/your_imagekit_id` |

All three must be set; if any is missing, uploads fall back to local disk.

### Setup

1. Sign up at <https://imagekit.io>.
2. **Developer options → API keys** → copy the public and private keys and the
   URL endpoint.
3. Set all three variables.

### Verify

```powershell
npm run check:integrations
```

Expect `PASS  ImageKit - endpoint ... accepted upload + delete`. The check
uploads a 1×1 PNG and deletes it again.

In the app: publish a listing with a photo and confirm the stored image URL
points at `ik.imagekit.io`, not `/uploads/`.

### Gotchas

- **Local disk is not durable** on Render/Railway/Fly/Vercel-style hosts. Any
  ephemeral host must configure ImageKit (or a mounted volume) or uploaded
  photos disappear on redeploy.
- A private key in the frontend would be a serious leak; it is read only by the
  backend.

---

## SMTP (password reset + booking confirmation)

### Variables

| Variable | Example |
|---|---|
| `SMTP_HOST` | `smtp.gmail.com` |
| `SMTP_PORT` | `587` (STARTTLS) or `465` (implicit TLS) |
| `SMTP_USER` | `you@gmail.com` |
| `SMTP_PASS` | an **App Password**, not your account password |
| `MAIL_FROM` | `HomelyHub <no-reply@your-domain.com>` |

`MAILTRAP_SMTP_*` are accepted as fallbacks for the same fields.

### Setup (Gmail)

1. Enable 2-Step Verification on the Google account.
2. <https://myaccount.google.com/apppasswords> → create an app password.
3. Use that 16-character value as `SMTP_PASS`.
4. Send from the same address; Gmail rejects a mismatched `MAIL_FROM` by default.

For a real domain, Resend, SendGrid, Mailgun and Postmark all provide SMTP
credentials that drop into the same five variables.

### Verify

```powershell
npm run check:integrations
```

Expect `PASS  SMTP - smtp.gmail.com:587 accepted the credentials`. This uses
the provider's own `verify()` call and sends nothing.

In the app: use **Forgot password** and confirm the email arrives. Also place a
booking and confirm the confirmation email renders.

### Gotchas

- The nodemailer `secure` flag is derived from the port: `465` → true.
- `MAIL_JSON_TRANSPORT=true` captures mail **in memory** and never delivers it.
  It is on automatically in tests. Make sure it is unset in production.
- If SMTP is unconfigured, *Forgot password* reports that mail is unavailable
  rather than claiming an email was sent.
- Without SPF/DKIM on your domain, Gmail and Outlook will spam-folder the mail.

---

## Razorpay (payments) — optional

Razorpay is **optional**. HomelyHub is a portfolio/demo project: without
any Razorpay configuration the API runs in **demo mode**, bookings are
confirmed by the internal gateway and labelled as demo transactions
(`simulated: true`, `payment.provider: "simulated"`, explicit demo
wording in the UI) — never as real financial transactions. Booking
validation, availability, pricing, cancellation and double-booking
prevention behave identically in both modes.

### Variables

| Variable | Example |
|---|---|
| `RAZORPAY_KEY_ID` | `rzp_test_...` for testing, `rzp_live_...` for real money; leave empty for demo mode |
| `RAZORPAY_KEY_SECRET` | the paired secret; leave empty for demo mode |
| `RAZORPAY_CURRENCY` | `INR` |
| `ALLOW_SIMULATED_PAYMENTS` | demo mode: `true` to allow it. Defaults to `true` outside production; in production it is the **explicit opt-in** that lets the API boot without Razorpay keys |

Production requires **either** both Razorpay keys **or**
`ALLOW_SIMULATED_PAYMENTS=true` — booting with neither is refused, so a
live site can never silently lose checkout. When both keys exist they
always take precedence over demo mode.

### Setup (test mode)

1. Sign up at <https://dashboard.razorpay.com> and switch to **Test Mode**.
2. **Account & Settings → API Keys → Generate Key**. Copy the key id and secret.
3. Set both variables (and leave `ALLOW_SIMULATED_PAYMENTS` alone — the app
   prefers the gateway whenever both keys exist).
4. Set `NODE_ENV=production` only on the real deployment.

### Verify

```powershell
npm run check:integrations
```

Expect `PASS  Razorpay - test mode · key rzp***aa · account reachable`.
The check lists one order; it creates and charges nothing. In demo mode
Razorpay reports `SKIPPED` with a message naming demo mode — that is
expected.

Then, in the app, run one booking end to end: in demo mode confirm it
and check the demo labels; with keys configured use a Razorpay test card
(`4111 1111 1111 1111`, any future expiry, any CVV).

### Gotchas

- **A live key in a test run is a real-money risk.** The check reports
  `FAIL  Razorpay mode - a LIVE key is configured` as a warning.
- Demo mode in production requires the **explicit**
  `ALLOW_SIMULATED_PAYMENTS=true`; with keys absent and the flag absent
  the API refuses to boot.
- The amount is always recomputed server-side from the database; a client-sent
  amount is ignored.
- Signature verification is a timing-safe HMAC over `order_id|payment_id`
  (real mode only — demo mode never claims a real charge).
- A failed signature now expires the hold and releases the dates (it used to
  leave them blocked forever).
- Webhooks are **not implemented** — the confirmation is driven by the client
  returning from checkout. If you later want server-to-server callbacks for
  dropped clients, that is a feature, not configuration.

---

## Production environment checklist

```ini
NODE_ENV=production
PORT=8080
MONGO_URI=mongodb+srv://...                 # Atlas, IP allowlisted
JWT_SECRET=<48 random bytes, hex>
CORS_ORIGINS=https://your-frontend-domain   # exact origin, no trailing slash
ORIGIN_ACCESS_URL=https://your-frontend-domain
GROQ_API_KEY=gsk_...                        # required in production
IMAGEKIT_PUBLICKEY=...
IMAGEKIT_PRIVATEKEY=...
IMAGEKIT_URLENDPOINT=https://ik.imagekit.io/...
SMTP_HOST=...
SMTP_PORT=587
SMTP_USER=...
SMTP_PASS=...
MAIL_FROM=HomelyHub <no-reply@your-domain.com>
# Payments - choose ONE:
ALLOW_SIMULATED_PAYMENTS=true        # demo mode: no real money, no keys
# RAZORPAY_KEY_ID=rzp_live_...       # real gateway (keys take precedence)
# RAZORPAY_KEY_SECRET=...
# RAZORPAY_CURRENCY=INR
# MAIL_JSON_TRANSPORT must NOT be set in production
```

Run `npm run check:integrations` on the deployment host after setting these.
Every line must read `PASS` (or `SKIPPED` for a service you deliberately do not
use) before you take real bookings.
