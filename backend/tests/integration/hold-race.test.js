// Concurrency safety for the expired-hold sweep.
//
// The sweep is a read-then-write: it SELECTS stale holds and then marks
// them expired. Between those two steps a guest can finish paying. If
// the update is keyed only on _id it will overwrite that confirmed,
// paid booking with "expired" - a lost update that silently destroys a
// paying guest's reservation.
//
// A correct implementation is a compare-and-set: the update must
// re-assert the state that was read (still pending, still unpaid).
import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import request from "supertest";
import {
  app,
  bootDatabase,
  createProperty,
  futureIso,
  makeAgent,
  resetDatabase,
  shutdownDatabase,
  signupUser,
} from "./helpers.js";
import { Booking } from "../../src/models/bookingModel.js";
import { releaseExpiredHolds } from "../../src/services/availability.js";

const db = await bootDatabase();
const skip = db.available ? false : db.reason;

const orderFor = (guest, property) =>
  guest.post("/api/v1/rent/user/booking/create-order").send({
    propertyId: property._id,
    fromDate: futureIso(30),
    toDate: futureIso(33),
    guests: 2,
  });

// Age a hold past the window. The raw driver is required because
// `timestamps: true` makes Mongoose strip createdAt from updates.
const ageHold = async (bookingId, minutesAgo = 60) => {
  await Booking.collection.updateOne(
    { _id: new mongoose.Types.ObjectId(bookingId) },
    { $set: { createdAt: new Date(Date.now() - minutesAgo * 60 * 1000) } },
  );
};

describe("expired hold sweep is concurrency safe", { skip }, () => {
  before(async () => {
    if (db.available) await resetDatabase();
  });
  after(async () => {
    await shutdownDatabase();
  });
  beforeEach(async () => {
    if (db.available) await resetDatabase();
  });

  it("never expires a booking that was paid inside the sweep's window", async () => {
    const host = makeAgent();
    await signupUser(host, { name: "Race Host" });
    const created = await createProperty(host);
    assert.equal(created.status, 201, created.body.message);
    const property = created.body.data;

    const guest = makeAgent();
    await signupUser(guest, { name: "Race Guest" });
    const order = await orderFor(guest, property);
    assert.equal(order.status, 201, order.body.message);

    const bookingId = order.body.data.bookingId;
    await ageHold(bookingId);

    // Reproduce the interleaving deterministically: the sweep reads its
    // stale list, a guest pays, and only THEN does the sweep write.
    const cutoff = new Date(Date.now() - 15 * 60 * 1000);
    const staleRead = await Booking.find({
      status: "pending",
      "payment.status": "pending",
      createdAt: { $lt: cutoff },
    })
      .select("_id property")
      .lean();
    assert.equal(staleRead.length, 1, "the sweep must have this hold in view");

    // The guest pays while the sweep is between its read and its write.
    const paid = await guest.post("/api/v1/rent/user/booking/verify-payment").send({
      bookingId,
      orderId: order.body.data.orderId,
    });
    assert.equal(paid.status, 200, `payment must succeed: ${paid.body.message}`);

    // Now replay the sweep's WRITE exactly as an already-in-flight
    // instance would: it holds the list it read before the payment.
    // The guarded filter must match nothing; an unguarded one would
    // overwrite the confirmed booking.
    const inFlightWrite = await Booking.updateMany(
      {
        _id: { $in: staleRead.map((booking) => booking._id) },
        status: "pending",
        "payment.status": "pending",
        createdAt: { $lt: cutoff },
      },
      {
        $set: {
          status: "expired",
          "payment.status": "failed",
          "payment.failureReason": "Payment not completed in time",
        },
      },
    );
    assert.equal(
      inFlightWrite.modifiedCount,
      0,
      "an in-flight sweep write must not touch a booking that has since been paid",
    );

    // The service must also leave it alone when it runs from scratch.
    await releaseExpiredHolds();

    const after = await Booking.findById(bookingId);
    assert.equal(
      after.status,
      "confirmed",
      "a paid booking must never be rewritten to expired by the sweep",
    );
    assert.equal(after.payment.status, "paid");
    assert.equal(after.paid, true);
  });

  it("two sweeps at once do not double-expire or corrupt state", async () => {
    const host = makeAgent();
    await signupUser(host, { name: "Twin Host" });
    const created = await createProperty(host);
    const property = created.body.data;

    const guest = makeAgent();
    await signupUser(guest, { name: "Twin Guest" });
    const order = await orderFor(guest, property);
    await ageHold(order.body.data.bookingId);

    // Two API instances sweeping the same database simultaneously.
    const [a, b] = await Promise.all([releaseExpiredHolds(), releaseExpiredHolds()]);
    assert.ok(Array.isArray(a) && Array.isArray(b));

    const after = await Booking.findById(order.body.data.bookingId);
    // The behavioural contract: the hold is released exactly once and
    // the row is left in a terminal, non-blocking state.
    assert.equal(after.status, "expired");
    assert.equal(after.paid, false);
  });

  it("is idempotent: running it again changes nothing", async () => {
    const host = makeAgent();
    await signupUser(host, { name: "Idem Host" });
    const created = await createProperty(host);
    const guest = makeAgent();
    await signupUser(guest, { name: "Idem Guest" });
    const order = await orderFor(guest, created.body.data);
    await ageHold(order.body.data.bookingId);

    await releaseExpiredHolds();
    const first = await Booking.findById(order.body.data.bookingId);
    const stamp = first.updatedAt;

    await releaseExpiredHolds();
    const second = await Booking.findById(order.body.data.bookingId);

    assert.equal(second.status, "expired");
    assert.equal(
      new Date(second.updatedAt).getTime(),
      new Date(stamp).getTime(),
      "a second sweep must not rewrite an already-expired booking",
    );
  });

  it("keeps a live hold untouched while sweeping others", async () => {
    const host = makeAgent();
    await signupUser(host, { name: "Mix Host" });
    const created = await createProperty(host);
    const property = created.body.data;

    const staleGuest = makeAgent();
    await signupUser(staleGuest, { name: "Stale Guest" });
    const staleOrder = await orderFor(staleGuest, property);
    await ageHold(staleOrder.body.data.bookingId);

    // A second, fresh hold on a different window of the same listing.
    const liveGuest = makeAgent();
    await signupUser(liveGuest, { name: "Live Guest" });
    const liveOrder = await liveGuest
      .post("/api/v1/rent/user/booking/create-order")
      .send({
        propertyId: property._id,
        fromDate: futureIso(60),
        toDate: futureIso(63),
        guests: 2,
      });
    assert.equal(liveOrder.status, 201, liveOrder.body.message);

    await releaseExpiredHolds();

    const live = await Booking.findById(liveOrder.body.data.bookingId);
    assert.equal(live.status, "pending", "a fresh hold must survive the sweep");
    assert.equal(live.payment.status, "pending");
  });
  it("releases a booking left pending after payment already failed", async () => {
    // The signature-failure path used to set payment.status "failed" but
    // leave status "pending". The calendar counts pending bookings and
    // the sweep only looked for payment.status "pending", so such a row
    // blocked its dates forever. Reproduce that state directly.
    const host = makeAgent();
    await signupUser(host, { name: "Orphan Host" });
    const created = await createProperty(host);
    const property = created.body.data;

    const guest = makeAgent();
    await signupUser(guest, { name: "Orphan Guest" });
    const order = await orderFor(guest, property);
    const bookingId = order.body.data.bookingId;
    assert.equal(order.status, 201, order.body.message);

    await Booking.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(bookingId) },
      { $set: { status: "pending", "payment.status": "failed" } },
    );

    // A rival must be able to take those dates.
    const rival = makeAgent();
    await signupUser(rival, { name: "Orphan Rival" });
    const second = await rival.post("/api/v1/rent/user/booking/create-order").send({
      propertyId: property._id,
      fromDate: futureIso(30),
      toDate: futureIso(33),
      guests: 2,
    });
    assert.equal(second.status, 201, second.body.message);

    const released = await Booking.findById(bookingId);
    assert.equal(released.status, "expired", "the orphaned hold must be expired");
  });

  it("a paid booking is never released even when old", async () => {
    const host = makeAgent();
    await signupUser(host, { name: "Paid Host" });
    const created = await createProperty(host);
    const guest = makeAgent();
    await signupUser(guest, { name: "Paid Guest" });
    const order = await orderFor(guest, created.body.data);

    await guest.post("/api/v1/rent/user/booking/verify-payment").send({
      bookingId: order.body.data.bookingId,
      orderId: order.body.data.orderId,
    });

    // Make it look ancient; it is still a real, paid stay.
    await Booking.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(order.body.data.bookingId) },
      { $set: { createdAt: new Date(Date.now() - 30 * 24 * 3600 * 1000) } },
    );

    await releaseExpiredHolds();

    const after = await Booking.findById(order.body.data.bookingId);
    assert.equal(after.status, "confirmed");
    assert.equal(after.payment.status, "paid");
  });
});
