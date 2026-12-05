// End-to-end proof of the hold-expiry fix against a REAL HTTP server and
// a REAL MongoDB. Boots its own embedded instance on a private port so it
// does not disturb a running dev server, drives the public API, and ages
// the hold through the same connection the app uses.
//
// Hermetic by design: HOMELYHUB_ENV_FILE points at a file that does not
// exist, so the developer's backend/.env (real Razorpay keys, SMTP
// credentials, Atlas URI) is never loaded, and the shell cannot leak
// provider keys in either. os.tmpdir() instead of "/tmp" so this runs
// on Windows too.
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";
import mongoose from "mongoose";
import { openEmbeddedMongo, closeEmbeddedMongo } from "../../tools/embedded-db.mjs";

process.env.HOMELYHUB_ENV_FILE = path.join(os.tmpdir(), "homelyhub-e2e-no-such-env-file");
const engine = await openEmbeddedMongo(path.join(os.tmpdir(), "qa-e2e-db2"));
process.env.MONGO_URI = engine.uri;
process.env.NODE_ENV = "development";
process.env.ALLOW_SIMULATED_PAYMENTS = "true";
process.env.MAIL_JSON_TRANSPORT = "true";
process.env.JWT_SECRET = process.env.JWT_SECRET || "e2e-only-secret-long-enough-for-tests";
process.env.RATE_LIMIT_MAX = "100000";
process.env.AUTH_RATE_LIMIT_MAX = "100000";
// never call a real provider from this suite
delete process.env.GROQ_API_KEY;
delete process.env.RAZORPAY_KEY_ID;
delete process.env.RAZORPAY_KEY_SECRET;

const { default: buildApp } = await import("../../src/app.js");
await mongoose.connect(engine.uri, { dbName: "qa_hold_e2e" });
const app = buildApp();
const server = createServer(app);
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;
const API = `http://127.0.0.1:${port}/api/v1/rent`;
console.log("e2e server on port", port);

const stamp = Date.now();
const day = (n) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

const post = async (path, body, cookie) => {
  const res = await fetch(`${API}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, body: json, cookie: (res.headers.get("set-cookie") || "").split(";")[0] };
};

const signup = async (label, n) => {
  const r = await post("/user/signup", {
    name: label,
    email: `qa.e2e.${stamp}.${n}@example.com`,
    phoneNumber: `9${String(stamp).slice(-8)}${n}`,
    password: "secret123",
    passwordConfirm: "secret123",
  });
  if (r.status !== 201) throw new Error(`signup ${n}: ${r.status} ${JSON.stringify(r.body).slice(0, 300)}`);
  return r.cookie;
};

const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}  ${detail}`);
};

const hostCookie = await signup("E2E Host", 1);
const guestA = await signup("E2E Guest A", 2);
const guestB = await signup("E2E Guest B", 3);

const listing = await post(
  "/listing",
  {
    propertyName: `E2E Hold ${stamp}`,
    description:
      "A listing published by the end to end hold expiry check so that the booking dates have a real property to live on.",
    propertyType: "House",
    roomType: "Entire Home",
    maximumGuest: 3,
    price: 1500,
    address: { area: "Anjuna", city: "Goa", state: "Goa", pincode: 403509 },
    images: [{ url: "https://example.com/room.jpg" }],
    amenities: [{ name: "Wifi", icon: "wifi" }],
  },
  hostCookie,
);
check("host publishes a listing", listing.status === 201, `status=${listing.status}`);
const propertyId = listing.body?.data?._id;
const from = day(150);
const to = day(153);

// Guest A starts a checkout and walks away.
const a = await post("/user/booking/create-order", { propertyId, fromDate: from, toDate: to, guests: 2 }, guestA);
check("guest A opens a checkout", a.status === 201, `status=${a.status}`);

// A live hold MUST still block a second guest.
const live = await post("/user/booking/create-order", { propertyId, fromDate: from, toDate: to, guests: 2 }, guestB);
check("a live hold still blocks another guest", live.status === 409, `status=${live.status}`);

// Age guest A's hold past the window, as an abandoned checkout does.
const aged = await mongoose.connection.collection("bookings").updateOne(
  { _id: new mongoose.Types.ObjectId(a.body.data.bookingId) },
  { $set: { createdAt: new Date(Date.now() - 60 * 60 * 1000) } },
);
check("hold aged past the payment window", aged.modifiedCount === 1, `modified=${aged.modifiedCount}`);

// Guest B asks for the same dates again.
const after = await post("/user/booking/create-order", { propertyId, fromDate: from, toDate: to, guests: 2 }, guestB);
check("expired hold no longer blocks the dates", after.status === 201, `status=${after.status} ${after.body?.message || ""}`);

// The abandoned booking must be marked expired, not left pending.
const stale = await mongoose.connection
  .collection("bookings")
  .findOne({ _id: new mongoose.Types.ObjectId(a.body.data.bookingId) });
check(
  "the abandoned hold is marked expired",
  stale.status === "expired" && stale.payment?.status === "failed",
  `status=${stale.status} payment=${stale.payment?.status}`,
);

// And the calendar the guest sees must agree: exactly one live block.
const availability = await fetch(`${API}/listing/${propertyId}/availability`).then((r) => r.json());
const blocked = availability?.data?.blockedRanges || [];
// The block must exist AND belong to guest B's booking. Counting alone is
// not enough: a stale hold is also "one block", so the old code passed
// this assertion while showing the wrong guest's dates.
const liveBooking = await mongoose.connection
  .collection("bookings")
  .findOne({ _id: new mongoose.Types.ObjectId(after.body.data.bookingId) });
const bFrom = new Date(liveBooking.fromDate).toISOString().slice(0, 10);
const bTo = new Date(liveBooking.toDate).toISOString().slice(0, 10);
const matches = blocked.filter(
  (b) =>
    new Date(b.fromDate).toISOString().slice(0, 10) === bFrom &&
    new Date(b.toDate).toISOString().slice(0, 10) === bTo,
);
check(
  "the calendar blocks guest B's live dates, not the abandoned hold",
  blocked.length === 1 && matches.length === 1,
  `blocked=${JSON.stringify(blocked.map((b) => `${String(b.fromDate).slice(0, 10)}→${String(b.toDate).slice(0, 10)}`))} expected=${bFrom}→${bTo}`,
);

// Cross-property: a stale hold must not depend on which listing is browsed.
const other = await post(
  "/listing",
  {
    propertyName: `E2E Other ${stamp}`,
    description:
      "A second listing used to confirm that expired holds are released globally rather than only for the property being booked.",
    propertyType: "House",
    roomType: "Entire Home",
    maximumGuest: 2,
    price: 1100,
    address: { area: "Baga", city: "Goa", state: "Goa", pincode: 403516 },
    images: [{ url: "https://example.com/room2.jpg" }],
    amenities: [{ name: "Wifi", icon: "wifi" }],
  },
  hostCookie,
);
const otherId = other.body?.data?._id;

// Guest A abandons a hold on the OTHER listing...
const stuck = await post(
  "/user/booking/create-order",
  { propertyId: otherId, fromDate: day(200), toDate: day(203), guests: 2 },
  guestA,
);
await mongoose.connection.collection("bookings").updateOne(
  { _id: new mongoose.Types.ObjectId(stuck.body.data.bookingId) },
  { $set: { createdAt: new Date(Date.now() - 60 * 60 * 1000) } },
);
// ...and guest B browsing the FIRST listing's calendar must release it.
await fetch(`${API}/listing/${propertyId}/availability`);
const crossStale = await mongoose.connection
  .collection("bookings")
  .findOne({ _id: new mongoose.Types.ObjectId(stuck.body.data.bookingId) });
check(
  "a stale hold on another listing is released globally",
  crossStale.status === "expired",
  `status=${crossStale.status}`,
);

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);

server.close();
await mongoose.disconnect();
await closeEmbeddedMongo();
process.exit(failed.length === 0 ? 0 : 1);
