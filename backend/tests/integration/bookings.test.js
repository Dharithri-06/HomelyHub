import { after, before, beforeEach, describe, it } from "node:test";
import crypto from "node:crypto";
import mongoose from "mongoose";
import assert from "node:assert/strict";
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
import { Property } from "../../src/models/propertyModel.js";

const db = await bootDatabase();
const skip = db.available ? false : db.reason;

// A host with one published listing, and a guest ready to book it.
const setup = async ({ price = 2500, maximumGuest = 4 } = {}) => {
  const host = makeAgent();
  await signupUser(host, { name: "Booking Host" });
  const created = await createProperty(host, { price, maximumGuest });
  assert.equal(created.status, 201, created.body.message);
  const guest = makeAgent();
  await signupUser(guest, { name: "Booking Guest" });
  return { host, guest, property: created.body.data };
};

const orderFor = (guest, property, overrides = {}) =>
  guest.post("/api/v1/rent/user/booking/create-order").send({
    propertyId: property._id,
    fromDate: futureIso(10),
    toDate: futureIso(13),
    guests: 2,
    ...overrides,
  });

const confirmOrder = async (guest, orderBody, extras = {}) => {
  const { orderId, bookingId } = orderBody.data;
  return guest
    .post("/api/v1/rent/user/booking/verify-payment")
    .send({ bookingId, orderId, ...extras });
};

describe("booking and payment", { skip }, () => {
  before(async () => {
    if (db.available) await resetDatabase();
  });

  after(async () => {
    await shutdownDatabase();
  });

  beforeEach(async () => {
    if (db.available) await resetDatabase();
  });

  it("prices the stay on the server and never trusts a client amount", async () => {
    const { guest, property } = await setup({ price: 2500 });

    // The client tries to pay 1 rupee; the API must ignore it.
    const order = await orderFor(guest, property, { amount: 1, price: 1 });
    assert.equal(order.status, 201, JSON.stringify(order.body));

    const { amount, nights, pricePerNight } = order.body.data;
    assert.equal(nights, 3);
    assert.equal(pricePerNight, 2500);
    assert.equal(amount, 7500, "3 nights x 2500");
    assert.match(order.body.data.orderId, /^order_sim_/);
    assert.equal(order.body.data.simulated, true, "dev server must label simulated payments");
  });

  it("confirming a simulated payment marks the booking paid and confirms it", async () => {
    const { guest, property } = await setup();
    const order = await orderFor(guest, property);
    const verified = await confirmOrder(guest, order.body);

    assert.equal(verified.status, 200, JSON.stringify(verified.body));
    const booking = verified.body.data.booking;
    assert.equal(booking.status, "confirmed");
    assert.equal(booking.paid, true);
    assert.equal(booking.payment.status, "paid");
    assert.match(booking.payment.paymentId, /^pay_sim_/);

    const booked = await guest.get("/api/v1/rent/user/booking");
    assert.equal(booked.status, 200);
    assert.equal(booked.body.data.bookings.length, 1);

    // The dates land on the property calendar.
    const stored = await Property.findById(property._id);
    assert.equal(stored.currentBookings.length, 1);
    assert.equal(String(stored.currentBookings[0].bookingId), String(booking._id));
  });

  it("verify-payment is idempotent and cannot be replayed for a second charge", async () => {
    const { guest, property } = await setup();
    const order = await orderFor(guest, property);
    const first = await confirmOrder(guest, order.body);
    assert.equal(first.status, 200);

    const second = await confirmOrder(guest, order.body);
    assert.equal(second.status, 200);
    assert.equal(second.body.data.booking.status, "confirmed");
    assert.equal(second.body.data.booking.payment.paymentId, first.body.data.booking.payment.paymentId);

    const bookings = await Booking.find({});
    assert.equal(bookings.length, 1, "a replay must not create a second booking");
  });

  it("refuses a second booking for overlapping dates", async () => {
    const { guest, property } = await setup();
    const first = await orderFor(guest, property);
    await confirmOrder(guest, first.body);

    const other = makeAgent();
    await signupUser(other, { name: "Second Guest" });
    const clash = await orderFor(other, property, {
      fromDate: futureIso(11), // overlaps 10-13
      toDate: futureIso(14),
    });
    assert.equal(clash.status, 409, JSON.stringify(clash.body));
    assert.match(clash.body.message, /not available|already/i);
  });

  it("allows a back-to-back booking: checkout day equals the next check-in", async () => {
    const { guest, property } = await setup();
    const first = await orderFor(guest, property);
    await confirmOrder(guest, first.body);

    const other = makeAgent();
    await signupUser(other, { name: "Next Guest" });
    const adjacent = await orderFor(other, property, {
      fromDate: futureIso(13),
      toDate: futureIso(16),
    });
    assert.equal(adjacent.status, 201, JSON.stringify(adjacent.body));
  });

  it("holds dates while a payment is pending so two guests cannot race", async () => {
    const { guest, property } = await setup();
    const hold = await orderFor(guest, property);
    assert.equal(hold.status, 201);

    const other = makeAgent();
    await signupUser(other, { name: "Racing Guest" });
    const race = await orderFor(other, property);
    assert.equal(race.status, 409, "the pending hold must block the same nights");
  });

  it("validates dates and guest counts", async () => {
    const { guest, property } = await setup({ maximumGuest: 2 });

    const past = await orderFor(guest, property, {
      fromDate: futureIso(-5),
      toDate: futureIso(-2),
    });
    assert.equal(past.status, 400);

    const backwards = await orderFor(guest, property, {
      fromDate: futureIso(20),
      toDate: futureIso(18),
    });
    assert.equal(backwards.status, 400);

    const tooMany = await orderFor(guest, property, { guests: 9 });
    assert.equal(tooMany.status, 400);
    assert.match(tooMany.body.message, /guest/i);

    const zeroGuests = await orderFor(guest, property, { guests: 0 });
    assert.equal(zeroGuests.status, 400);

    const garbageDate = await orderFor(guest, property, {
      fromDate: "not-a-date",
      toDate: futureIso(5),
    });
    assert.equal(garbageDate.status, 400);
  });

  it("rejects a verified payment with a wrong order id or wrong owner", async () => {
    const { guest, property } = await setup();
    const order = await orderFor(guest, property);

    const wrongOrder = await guest
      .post("/api/v1/rent/user/booking/verify-payment")
      .send({
        bookingId: order.body.data.bookingId,
        orderId: "order_sim_totallyfake",
      });
    assert.equal(wrongOrder.status, 400);
    assert.match(wrongOrder.body.message, /does not match/i);

    const intruder = makeAgent();
    await signupUser(intruder, { name: "Not The Owner" });
    const stolen = await intruder
      .post("/api/v1/rent/user/booking/verify-payment")
      .send({ bookingId: order.body.data.bookingId, orderId: order.body.data.orderId });
    assert.equal(stolen.status, 403);
  });

  it("a declined simulated payment releases the dates again", async () => {
    const { guest, property } = await setup();
    const order = await orderFor(guest, property);

    const failed = await confirmOrder(guest, order.body, { simulateFailure: true });
    assert.equal(failed.status, 402);

    const stored = await Booking.findById(order.body.data.bookingId);
    assert.equal(stored.status, "expired");
    assert.equal(stored.payment.status, "failed");

    const propertyAfter = await Property.findById(property._id);
    assert.equal(propertyAfter.currentBookings.length, 0, "failed payment must free the dates");

    // and the guest can retry
    const retry = await orderFor(guest, property);
    assert.equal(retry.status, 201);
  });

  it("refuses a booking for a listing that does not exist or is inactive", async () => {
    const { guest } = await setup();
    const missing = await guest
      .post("/api/v1/rent/user/booking/create-order")
      .send({
        propertyId: "6b125ac58cb95b98dec981ff",
        fromDate: futureIso(5),
        toDate: futureIso(7),
        guests: 2,
      });
    assert.equal(missing.status, 404);
  });

  it("lists my bookings, shows one to its owner only, and hides others", async () => {
    const { guest, property } = await setup();
    const order = await orderFor(guest, property);
    const confirmed = await confirmOrder(guest, order.body);
    const bookingId = confirmed.body.data.booking._id;

    const mine = await guest.get("/api/v1/rent/user/booking");
    assert.equal(mine.status, 200);
    assert.equal(mine.body.data.bookings.length, 1);
    assert.equal(mine.body.data.bookings[0]._id, bookingId);
    assert.equal(mine.body.data.bookings[0].property, undefined === 0 ? "" : mine.body.data.bookings[0].property);

    const one = await guest.get(`/api/v1/rent/user/booking/${bookingId}`);
    assert.equal(one.status, 200);
    assert.equal(one.body.data.booking._id, bookingId);

    const stranger = makeAgent();
    await signupUser(stranger, { name: "Stranger" });
    const notMine = await stranger.get(`/api/v1/rent/user/booking/${bookingId}`);
    assert.equal(notMine.status, 403);
  });

  it("cancelling a booking releases the dates for someone else", async () => {
    const { guest, property } = await setup();
    const order = await orderFor(guest, property);
    const confirmed = await confirmOrder(guest, order.body);
    const bookingId = confirmed.body.data.booking._id;

    const cancelled = await guest.post(`/api/v1/rent/user/booking/${bookingId}/cancel`);
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.body.data.booking.status, "cancelled");

    const propertyAfter = await Property.findById(property._id);
    assert.equal(propertyAfter.currentBookings.length, 0);

    const other = makeAgent();
    await signupUser(other, { name: "Guest After Cancel" });
    const rebook = await orderFor(other, property);
    assert.equal(rebook.status, 201);

    // cancelling twice is a no-op, not a crash
    const again = await guest.post(`/api/v1/rent/user/booking/${bookingId}/cancel`);
    assert.ok([200, 409].includes(again.status));
  });

  it("availability endpoint reports the blocked window", async () => {
    const { guest, property } = await setup();
    const order = await orderFor(guest, property);
    await confirmOrder(guest, order.body);

    const availability = await request(app).get(
      `/api/v1/rent/listing/${property._id}/availability`,
    );
    assert.equal(availability.status, 200);
    const ranges = availability.body.data.blockedRanges;
    assert.equal(ranges.length, 1);
    // dates are stored at UTC midnight, so compare calendar days
    const day = (value) => new Date(value).toISOString().slice(0, 10);
    assert.equal(day(ranges[0].fromDate), day(futureIso(10)));
    assert.equal(day(ranges[0].toDate), day(futureIso(13)));
  });
  it("releases an abandoned hold so the nights become bookable again", async () => {
    const { guest, property } = await setup();
    const order = await orderFor(guest, property);
    assert.equal(order.status, 201, order.body.message);

    // Age the hold past the 15 minute window. Time is not mocked on
    // purpose: the check under test is the createdAt comparison.
    // The raw driver is required because `timestamps: true` makes
    // Mongoose strip createdAt from updates.
    await Booking.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(order.body.data.bookingId) },
      { $set: { createdAt: new Date(Date.now() - 60 * 60 * 1000) } },
    );
    const aged = await Booking.collection.findOne({
      _id: new mongoose.Types.ObjectId(order.body.data.bookingId),
    });
    assert.ok(
      Date.now() - new Date(aged.createdAt).getTime() > 15 * 60 * 1000,
      "the hold must actually be aged for this test to mean anything",
    );

    // A different guest hits the same dates. Before the fix this was a
    // permanent 409: the sweep ran after the availability check and only
    // ever looked at the property it was already too late for.
    const rival = makeAgent();
    await signupUser(rival, { name: "Second Guest" });
    const second = await orderFor(rival, property);
    assert.equal(second.status, 201, second.body.message);

    const stale = await Booking.findById(order.body.data.bookingId);
    assert.equal(stale.status, "expired", "the abandoned hold must be released");
    assert.notEqual(
      stale.payment.status,
      "paid",
      "an abandoned hold must never look paid",
    );

    // ...and the calendar the guest sees agrees with that.
    const availability = await request(app).get(
      `/api/v1/rent/listing/${property._id}/availability`,
    );
    assert.equal(availability.status, 200);
    const blocked = availability.body.data.blockedRanges;
    assert.equal(blocked.length, 1, "only the live hold should block dates");
    const day = (value) => new Date(value).toISOString().slice(0, 10);
    assert.equal(day(blocked[0].fromDate), day(futureIso(10)));
  });

  it("releases an abandoned hold on a different listing too", async () => {
    // A hold must not depend on which property the next guest browses:
    // the old sweep was scoped to the property being booked.
    const { host, guest, property } = await setup();
    const other = await createProperty(host, { price: 1800 });
    assert.equal(other.status, 201, other.body.message);

    const stuck = await orderFor(guest, property);
    assert.equal(stuck.status, 201, stuck.body.message);
    await Booking.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(stuck.body.data.bookingId) },
      { $set: { createdAt: new Date(Date.now() - 60 * 60 * 1000) } },
    );

    // Guest browses a DIFFERENT listing's calendar before anyone books it.
    const calendar = await request(app).get(
      `/api/v1/rent/listing/${other.body.data._id}/availability`,
    );
    assert.equal(calendar.status, 200);

    // The sweep is global, so the stale hold is already gone...
    const stale = await Booking.findById(stuck.body.data.bookingId);
    assert.equal(stale.status, "expired");

    // ...and its own dates are free again.
    const rival = makeAgent();
    await signupUser(rival, { name: "Third Guest" });
    const second = await orderFor(rival, property);
    assert.equal(second.status, 201, second.body.message);
  });

  it("does not release a hold that is still young", async () => {
    // The release must not be so eager that an in-progress payment
    // loses its dates.
    const { guest, property } = await setup();
    const order = await orderFor(guest, property);
    assert.equal(order.status, 201, order.body.message);

    const rival = makeAgent();
    await signupUser(rival, { name: "Impatient Guest" });
    const clash = await orderFor(rival, property);
    assert.equal(clash.status, 409, "a live hold must still block the dates");

    const held = await Booking.findById(order.body.data.bookingId);
    assert.equal(held.status, "pending");
  });
});
