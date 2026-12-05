import { after, before, beforeEach, describe, it } from "node:test";
import path from "node:path";
import { existsSync, readdirSync } from "node:fs";
import request from "supertest";
import assert from "node:assert/strict";
// helpers MUST be imported before any src/ module: it evaluates
// tests/setup/env.js first, which pins NODE_ENV=test and the test
// values that src/config/env.js caches at import time. (The npm
// test scripts also preload the setup module, so the suite is
// covered even if this order is ever changed.)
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
import { Property } from "../../src/models/propertyModel.js";
import config from "../../src/config/env.js";

const db = await bootDatabase();
const skip = db.available ? false : db.reason;

describe("properties and search", { skip }, () => {
  before(async () => {
    if (db.available) await resetDatabase();
  });

  after(async () => {
    await shutdownDatabase();
  });

  beforeEach(async () => {
    if (db.available) await resetDatabase();
  });

  it("a host can publish a listing and it shows up in search with its amenities", async () => {
    const host = makeAgent();
    await signupUser(host, { name: "Host One" });

    const created = await createProperty(host);
    assert.equal(created.status, 201);
    assert.ok(created.body.data._id, "listing id should be returned");
    assert.equal(created.body.data.propertyName, "Test Sea View Cottage");
    assert.equal(created.body.data.price, 2500);
    assert.deepEqual(
      created.body.data.amenities.map((a) => a.name),
      ["Wifi", "Kitchen"],
    );

    const list = await request(app).get("/api/v1/rent/listing");
    assert.equal(list.status, 200);
    const ids = list.body.data.map((p) => p._id);
    assert.ok(ids.includes(created.body.data._id), "listing should be visible to guests");
  });

  it("only the owner can update or delete a listing", async () => {
    const host = makeAgent();
    await signupUser(host, { name: "Host Two" });
    const created = await createProperty(host);
    const id = created.body.data._id;

    const intruder = makeAgent();
    await signupUser(intruder, { name: "Intruder" });

    const editAttempt = await intruder
      .patch(`/api/v1/rent/listing/${id}`)
      .send({ price: 1 });
    assert.equal(editAttempt.status, 403);

    const deleteAttempt = await intruder.delete(`/api/v1/rent/listing/${id}`);
    assert.equal(deleteAttempt.status, 403);

    const ownerEdit = await host.patch(`/api/v1/rent/listing/${id}`).send({ price: 3100 });
    assert.equal(ownerEdit.status, 200);
    assert.equal(ownerEdit.body.data.price, 3100);

    const ownerDelete = await host.delete(`/api/v1/rent/listing/${id}`);
    assert.equal(ownerDelete.status, 200);
    assert.equal((await request(app).get(`/api/v1/rent/listing/${id}`)).status, 404);
  });

  it("rejects a listing without a name, price, address or images", async () => {
    const host = makeAgent();
    await signupUser(host, { name: "Host Three" });

    const noName = await createProperty(host, { propertyName: "" });
    assert.equal(noName.status, 400);

    const noPrice = await createProperty(host, { price: 0 });
    assert.equal(noPrice.status, 400);

    const noImages = await createProperty(host, { images: [] });
    assert.equal(noImages.status, 400);

    const noCity = await createProperty(host, { address: { area: "X", state: "Y" } });
    assert.equal(noCity.status, 400);
  });

  it("filters by city, guest count, price range and paginates", async () => {
    const host = makeAgent();
    await signupUser(host, { name: "Host Four" });

    await createProperty(host, {
      propertyName: "Cheap Goa Studio",
      price: 1200,
      maximumGuest: 2,
      address: { area: "Anjuna", city: "Goa", state: "Goa", pincode: 403509 },
    });
    await createProperty(host, {
      propertyName: "Pricey Goa Villa",
      price: 9000,
      maximumGuest: 8,
      address: { area: "Candolim", city: "Goa", state: "Goa", pincode: 403515 },
    });
    await createProperty(host, {
      propertyName: "Pune Flat",
      price: 2000,
      maximumGuest: 3,
      address: { area: "Koregaon Park", city: "Pune", state: "Maharashtra", pincode: 411001 },
    });

    const goa = await request(app).get("/api/v1/rent/listing").query({ city: "Goa" });
    assert.equal(goa.status, 200);
    const goaNames = goa.body.data.map((p) => p.propertyName).sort();
    assert.deepEqual(goaNames, ["Cheap Goa Studio", "Pricey Goa Villa"]);
    assert.equal(goa.body.total, 2);

    const cheap = await request(app)
      .get("/api/v1/rent/listing")
      .query({ maxPrice: 2500 });
    assert.deepEqual(
      cheap.body.data.map((p) => p.propertyName).sort(),
      ["Cheap Goa Studio", "Pune Flat"],
    );

    const large = await request(app)
      .get("/api/v1/rent/listing")
      .query({ guests: 6 });
    assert.deepEqual(large.body.data.map((p) => p.propertyName), ["Pricey Goa Villa"]);

    const page1 = await request(app)
      .get("/api/v1/rent/listing")
      .query({ page: 1, limit: 2, sort: "price_asc" });
    assert.equal(page1.body.data.length, 2);
    assert.equal(page1.body.totalPages, 2);
    assert.equal(page1.body.data[0].propertyName, "Cheap Goa Studio");

    const page2 = await request(app)
      .get("/api/v1/rent/listing")
      .query({ page: 2, limit: 2, sort: "price_asc" });
    assert.equal(page2.body.data.length, 1);
    assert.equal(page2.body.data[0].propertyName, "Pricey Goa Villa");
  });

  it("exposes the filter vocabulary the UI builds its dropdowns from", async () => {
    const filters = await request(app).get("/api/v1/rent/listing/filters");
    assert.equal(filters.status, 200);
    assert.ok(filters.body.data.propertyTypes.includes("House"));
    assert.ok(filters.body.data.roomTypes.includes("Entire Home"));
    assert.ok(filters.body.data.amenities.some((a) => a.name === "Wifi"));
    assert.equal(typeof filters.body.data.priceRange.min, "number");
    assert.equal(typeof filters.body.data.priceRange.max, "number");
  });

  it("creates a listing with an uploaded image file instead of a URL", async () => {
    const host = makeAgent();
    await signupUser(host, { name: "Host Six" });

    const payload = {
      propertyName: "Uploaded Photo Cottage",
      description:
        "A small cottage with a wide verandah, a reading nook and a kitchen garden that guests are welcome to pick from.",
      propertyType: "House",
      roomType: "Entire Home",
      maximumGuest: 2,
      price: 1800,
      address: { area: "Anjuna", city: "Goa", state: "Goa", pincode: 403509 },
      amenities: [{ name: "Wifi", icon: "wifi" }],
      checkInTime: "13:00",
      checkOutTime: "10:00",
    };

    const response = await host
      .post("/api/v1/rent/listing")
      .field("propertyName", payload.propertyName)
      .field("description", payload.description)
      .field("propertyType", payload.propertyType)
      .field("roomType", payload.roomType)
      .field("maximumGuest", String(payload.maximumGuest))
      .field("price", String(payload.price))
      .field("address", JSON.stringify(payload.address))
      .field("amenities", JSON.stringify(payload.amenities))
      .field("checkInTime", payload.checkInTime)
      .field("checkOutTime", payload.checkOutTime)
      .attach("images", Buffer.from("fake-image-bytes"), "photo.jpg");

    assert.equal(response.status, 201, JSON.stringify(response.body));
    assert.equal(response.body.data.images.length, 1);
    assert.match(response.body.data.images[0].url, /\/uploads\//);
  });

  it("returns 400 rather than 500 for a malformed id", async () => {
    const bad = await request(app).get("/api/v1/rent/listing/not-an-id");
    assert.ok([400, 404].includes(bad.status), `got ${bad.status}`);
    assert.equal(bad.body.status, "fail");
  });
  it("does not leak uploaded files when the database write fails", async () => {
    const host = makeAgent();
    await signupUser(host, { name: "Host Leakproof" });

    // the suite redirects uploads to tests/setup/tmp-uploads
    const uploadDir = path.join(config.uploadsDir, "properties");
    const before = new Set(existsSync(uploadDir) ? readdirSync(uploadDir) : []);

    // Fail the save on purpose. Photos are written before the document
    // is created, so without a rollback this leaves orphan files in
    // storage on every failure (validation race, DB hiccup, outage).
    const originalCreate = Property.create;
    Property.create = async () => {
      throw new Error("simulated database failure");
    };

    let response;
    try {
      response = await host
        .post("/api/v1/rent/listing")
        .field("propertyName", "Photos Without A Home")
        .field(
          "description",
          "A perfectly normal description that passes every text rule but is paired with a database that refuses to save.",
        )
        .field("propertyType", "House")
        .field("roomType", "Entire Home")
        .field("maximumGuest", "2")
        .field("price", "1200")
        .field(
          "address",
          JSON.stringify({ area: "Anjuna", city: "Goa", state: "Goa", pincode: 403509 }),
        )
        .attach("images", Buffer.from("fake-image-bytes"), "photo.jpg")
        .attach("images", Buffer.from("fake-image-bytes"), "photo-2.jpg");
    } finally {
      Property.create = originalCreate;
    }

    assert.ok(response.status >= 500, `expected a server error, got ${response.status}`);

    const after = new Set(existsSync(uploadDir) ? readdirSync(uploadDir) : []);
    const leaked = [...after].filter((name) => !before.has(name));
    assert.deepEqual(leaked, [], `failed save left files behind: ${leaked.join(", ")}`);
  });

});
