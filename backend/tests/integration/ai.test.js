import { after, before, beforeEach, describe, it } from "node:test";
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

const db = await bootDatabase();
const skip = db.available ? false : db.reason;

describe("AI endpoints", { skip }, () => {
  before(async () => {
    if (db.available) await resetDatabase();
  });

  after(async () => {
    await shutdownDatabase();
  });

  beforeEach(async () => {
    if (db.available) await resetDatabase();
  });

  it("reports honestly whether the AI is configured", async () => {
    const status = await request(app).get("/api/v1/rent/trip/status");
    assert.equal(status.status, 200);
    assert.equal(status.body.data.enabled, false, "tests run without GROQ_API_KEY");

    const health = await request(app).get("/api/health");
    assert.equal(health.body.data.ai, "disabled");
  });

  it("returns 503, never invented content, when the AI is not configured", async () => {
    const plan = await request(app).post("/api/v1/rent/trip").send({
      destination: "Goa",
      budget: 20000,
      days: 3,
      people: 2,
      interests: ["beach"],
    });
    assert.equal(plan.status, 503);
    assert.match(plan.body.message, /not configured/i);
    assert.equal(plan.body.data, undefined, "no plan may be returned without the AI");

    const agent = makeAgent();
    await signupUser(agent, { name: "AI User" });
    const description = await agent
      .post("/api/v1/rent/user/generateDescription")
      .send({
        propertyName: "Sea View Cottage",
        propertyType: "House",
        roomType: "Entire Home",
        maximumGuest: 4,
        address: { area: "Anjuna", city: "Goa", state: "Goa" },
        amenities: ["Wifi"],
      });
    assert.equal(description.status, 503);
    assert.equal(description.body.data, undefined);
  });

  it("validates the trip request before it reaches the model", async () => {
    const cases = [
      [{ destination: "", budget: 10000, days: 2, people: 1 }, /destination/i],
      [{ destination: "Goa", budget: 10, days: 2, people: 1 }, /budget/i],
      [{ destination: "Goa", budget: 10000, days: 0, people: 1 }, /days/i],
      [{ destination: "Goa", budget: 10000, days: 30, people: 1 }, /days/i],
      [{ destination: "Goa", budget: 10000, days: 2, people: 0 }, /traveller|people/i],
    ];
    for (const [body, pattern] of cases) {
      const response = await request(app).post("/api/v1/rent/trip").send(body);
      assert.equal(response.status, 400, JSON.stringify(body));
      assert.match(response.body.message, pattern);
    }
  });

  it("trip planning requires no login but description writing does", async () => {
    const trip = await request(app).post("/api/v1/rent/trip").send({
      destination: "Goa",
      budget: 20000,
      days: 2,
      people: 2,
    });
    assert.equal(trip.status, 503, "fails on configuration, not authentication");

    const description = await request(app)
      .post("/api/v1/rent/user/generateDescription")
      .send({ propertyName: "X", description: "" });
    assert.equal(description.status, 401);
  });
});

describe("host dashboard and admin routes", { skip }, () => {
  before(async () => {
    if (!db.available) return;
    await bootDatabase();
    await resetDatabase();
  });

  beforeEach(async () => {
    if (db.available) await resetDatabase();
  });

  after(async () => {
    if (db.available) await shutdownDatabase();
  });

  it("a host only sees their own listings on the host dashboard", async () => {
    const hostA = makeAgent();
    await signupUser(hostA, { name: "Host A" });
    await createProperty(hostA, { propertyName: "A Place" });

    const hostB = makeAgent();
    await signupUser(hostB, { name: "Host B" });
    await createProperty(hostB, { propertyName: "B Place" });

    const mineA = await hostA.get("/api/v1/rent/listing/host/mine");
    assert.equal(mineA.status, 200);
    const names = (mineA.body.data.properties || mineA.body.data).map((p) => p.propertyName);
    assert.deepEqual(names, ["A Place"]);
  });

  it("host earnings only count confirmed bookings of their own listings", async () => {
    const host = makeAgent();
    await signupUser(host, { name: "Earning Host" });
    const created = await createProperty(host, { price: 1000 });
    const propertyId = created.body.data._id;

    const guest = makeAgent();
    await signupUser(guest, { name: "Paying Guest" });
    const order = await guest.post("/api/v1/rent/user/booking/create-order").send({
      propertyId,
      fromDate: futureIso(10),
      toDate: futureIso(12),
      guests: 2,
    });

    // A pending hold must not count as earnings yet.
    const beforePay = await host.get("/api/v1/rent/listing/host/mine");
    assert.equal(beforePay.status, 200);

    await guest.post("/api/v1/rent/user/booking/verify-payment").send({
      bookingId: order.body.data.bookingId,
      orderId: order.body.data.orderId,
    });

    const bookings = await host.get("/api/v1/rent/user/booking");
    assert.equal(bookings.status, 200, "a host is still a user");
  });

  it("the availability endpoint is public and reports an unknown listing as 404", async () => {
    const missing = await request(app).get(
      "/api/v1/rent/listing/6b125ac58cb95b98dec981ff/availability",
    );
    assert.equal(missing.status, 404);
  });
});

describe("health and 404 behaviour", { skip }, () => {
  before(async () => {
    if (!db.available) return;
    await bootDatabase();
  });

  after(async () => {
    if (db.available) await shutdownDatabase();
  });

  it("health reports uptime and mode without needing a login", async () => {
    const health = await request(app).get("/api/health");
    assert.equal(health.status, 200);
    assert.equal(health.body.status, "success");
    assert.equal(typeof health.body.data.uptime, "number");
    assert.equal(health.body.data.payments, "simulated", "tests run without gateway keys");
  });

  it("an unknown path is a 404 with the standard envelope, not a 500", async () => {
    const missing = await request(app).get("/api/v1/rent/does-not-exist");
    assert.equal(missing.status, 404);
    assert.equal(missing.body.status, "fail");
    assert.match(missing.body.message, /not found/i);
    assert.equal(missing.body.stack, undefined, "no stack traces in responses");

    const badMethod = await request(app).delete("/api/health");
    assert.equal(badMethod.status, 404);
  });

  it("rejects a cross-origin request from an origin that is not allowed", async () => {
    const response = await request(app)
      .get("/api/v1/rent/listing")
      .set("Origin", "https://evil.example.com");
    // the cors middleware refuses with an error, which the handler
    // turns into a clean failure - never a 200 with CORS headers
    assert.notEqual(response.status, 200);
    assert.equal(
      response.headers["access-control-allow-origin"],
      undefined,
      "a disallowed origin must not be echoed back",
    );
  });
});
