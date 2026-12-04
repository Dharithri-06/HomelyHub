# Credentials requiring rotation before launch

This release is preparing for a **first public launch**. Nothing in this list
was found in the Git history of the tracked source (verified with
`npm run check:secrets`), but the items below are values that either appeared
during development, are predictable, or must be assumed exposed for any
environment that was ever shared, recorded or screenshotted.

No values are reproduced here. This document tells you **what to rotate and
how**, which is what actually protects the deployment.

---

## Must rotate before any real user touches the system

| # | Credential | Why | Where it is used |
|---|---|---|---|
| 1 | `JWT_SECRET` | If it was ever the `.env.example` placeholder, or was shared during development, anyone with it can mint a valid session for any user. | Signs every session cookie |
| 2 | `MONGO_URI` password | Any database password that appeared in a screenshot, screen share or chat log. | Database access |
| 3 | `RAZORPAY_KEY_SECRET` | A leaked secret lets an attacker forge a payment signature. | Payment verification |
| 4 | `GROQ_API_KEY` | A leaked key is billed to your account. | Trip Genie, description writer |
| 5 | `IMAGEKIT_PRIVATEKEY` | A leaked key lets anyone upload to, or delete from, your media library. | Listing photos |
| 6 | `SMTP_PASS` | A leaked app password can send mail as your domain. | Password reset, confirmations |

## Also check

| # | Item | Note |
|---|---|---|
| 7 | **Demo host credentials** (`host@homelyhub.demo` / `HomelyHub@123`) | Seeded for local development only. If demo data was ever seeded into a shared database, that account exists there — delete it or change its password. Production must never be seeded. |
| 8 | **First administrator account** | Created with `npm run create-admin` during setup. If the password was shared, reset it. |
| 9 | **Any account created while testing** | The QA cycle created throwaway accounts. Audit the user collection before launch and remove test accounts. |

---

## How to rotate

### `JWT_SECRET`

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Set the new value in the host's environment and restart the API. **Every user
is logged out** — the secret signs all sessions. Do it before launch, not after.

Verify: the old session cookie now returns `401` and `Invalid session. Please
log in again`; a fresh login works.

### MongoDB

1. Atlas → **Database Access** → edit the user → **Edit Password** → rotate.
2. Update `MONGO_URI` on the host, including percent-encoding if the new
   password has special characters.
3. Restart, then `npm run check:integrations` must show `PASS MongoDB`.

Deleting the old user and creating a new one is cleaner than editing it, if you
can update the connection string at the same time.

### Razorpay

1. Dashboard → **Account & Settings → API Keys → Regenerate**.
2. Update `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` together — they are paired.
3. The old key stops working immediately.

Do this **before** switching to live mode, so no test credential is ever paired
with live traffic.

### Groq

<https://console.groq.com/keys> → revoke the old key, create a new one, update
`GROQ_API_KEY`, restart.

### ImageKit

ImageKit's private key cannot be viewed after creation. Create a new key pair
under **Developer options → API keys**, update all three `IMAGEKIT_*`
variables, then revoke the old pair.

### SMTP

Revoke the app password at the provider (Google Account → Security → App
passwords → remove), create a replacement, update `SMTP_PASS`, restart.

---

## After rotating

Run these and confirm the output:

```bash
npm run check:secrets          # no credentials in tracked files
npm run check:integrations     # every configured service PASS on the host
npm run verify                 # lint + tests + build
```

Then complete one end-to-end pass on the deployment: sign up, book a stay with
**test-mode** payment, reset a password, and publish a listing with a photo.

---

## What this document deliberately does not contain

No credential values, no partial values, no hints that would shorten a brute
force. If you need to know whether a specific value is still in use, check the
host's environment panel — not this file, and not Git history.
