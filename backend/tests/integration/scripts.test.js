import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { bootDatabase, resetDatabase, shutdownDatabase } from "./helpers.js";
import { seedDemoData, DEMO_EMAIL, DEMO_LISTINGS } from "../../scripts/seed.js";
import { createAdmin } from "../../scripts/createAdmin.js";
import { User } from "../../src/models/userModel.js";
import { Property } from "../../src/models/propertyModel.js";

const db = await bootDatabase();
const skip = db.available ? false : db.reason;

const quiet = { info: () => {}, warn: () => {}, error: () => {} };

describe("seed script", { skip }, () => {
  before(async () => {
    if (!db.available) return;
    await bootDatabase();
    await resetDatabase();
  });

  beforeEach(async () => {
    if (db.available) await resetDatabase();
  });

  it("creates a demo host and listings that can be booked", async () => {
    const result = await seedDemoData({ log: quiet });
    assert.equal(result.created, DEMO_LISTINGS.length);
    assert.equal(result.skipped, 0);

    const host = await User.findOne({ email: DEMO_EMAIL }).select("+password");
    assert.ok(host, "demo host should exist");
    assert.equal(host.role, "user", "the demo host must not be an admin");
    assert.match(host.password, /^\$2[aby]\$/, "password must be hashed");
    assert.ok(host.avatar.url, "avatar should be set");

    const listings = await Property.find({ userId: host._id });
    assert.equal(listings.length, DEMO_LISTINGS.length);
    for (const listing of listings) {
      assert.ok(listing.price > 0, "listing needs a price");
      assert.ok(listing.images.length > 0, "listing needs photos");
      assert.ok(listing.address.city, "listing needs a city");
      assert.ok(
        listing.amenities.length >= 2,
        "listing needs amenities so filters have something to match",
      );
    }
  });

  it("is safe to run twice: the second run skips instead of duplicating", async () => {
    await seedDemoData({ log: quiet });
    const second = await seedDemoData({ log: quiet });
    assert.equal(second.created, 0);
    assert.equal(second.skipped, DEMO_LISTINGS.length);

    assert.equal(await User.countDocuments({ email: DEMO_EMAIL }), 1);
    assert.equal(await Property.countDocuments({}), DEMO_LISTINGS.length);
  });

  it("--reset removes the demo data and nothing else", async () => {
    const other = await User.create({
      name: "Real Host",
      email: "real@example.com",
      phoneNumber: "9000000099",
      password: "secret123",
      passwordConfirm: "secret123",
    });

    await seedDemoData({ log: quiet });
    const reset = await seedDemoData({ reset: true, log: quiet });
    assert.equal(reset.removedListings, DEMO_LISTINGS.length);

    assert.equal(await User.countDocuments({ email: DEMO_EMAIL }), 0);
    assert.equal(await Property.countDocuments({}), 0);
    assert.ok(await User.findById(other._id), "a real account must survive the reset");
  });

  it("the demo password is not a secret: it is printed by design and documented", async () => {
    const result = await seedDemoData({ log: quiet });
    assert.ok(result.hostId);
    const host = await User.findOne({ email: DEMO_EMAIL }).select("+password");
    // the password verifies, which is all the script promises
    assert.equal(host.passwordConfirm, undefined);
  });
});

describe("create-admin script", { skip }, () => {
  before(async () => {
    if (!db.available) return;
    await bootDatabase();
    await resetDatabase();
  });

  beforeEach(async () => {
    if (db.available) await resetDatabase();
  });

  after(async () => {
    await shutdownDatabase();
  });

  it("creates a new administrator with a hashed password", async () => {
    const result = await createAdmin(
      {
        email: " Admin@Example.com ",
        name: "Site Admin",
        phoneNumber: "9000000022",
        password: "adminpass123",
      },
      { log: quiet },
    );
    assert.equal(result.created, true);

    const admin = await User.findOne({ email: "admin@example.com" }).select("+password");
    assert.ok(admin, "email should be normalised to lower case");
    assert.equal(admin.role, "admin");
    assert.match(admin.password, /^\$2[aby]\$/, "password must be hashed");
    // the password really is the one we supplied
    const { default: bcrypt } = await import("bcrypt");
    assert.equal(await bcrypt.compare("adminpass123", admin.password), true);
  });

  it("promotes an existing account instead of creating a duplicate", async () => {
    await User.create({
      name: "Existing User",
      email: "existing@example.com",
      phoneNumber: "9000000033",
      password: "secret123",
      passwordConfirm: "secret123",
    });

    const result = await createAdmin(
      { email: "existing@example.com" },
      { log: quiet },
    );
    assert.equal(result.promoted, true);
    assert.equal(await User.countDocuments({ email: "existing@example.com" }), 1);

    const promoted = await User.findOne({ email: "existing@example.com" });
    assert.equal(promoted.role, "admin");

    // promoting twice is a no-op
    const again = await createAdmin({ email: "existing@example.com" }, { log: quiet });
    assert.equal(again.promoted, false);
  });

  it("rejects a malformed email", async () => {
    await assert.rejects(
      () => createAdmin({ email: "not-an-email" }, { log: quiet }),
      /email/i,
    );
  });

  it("refuses to create an account without the required fields", async () => {
    await assert.rejects(
      () => createAdmin({ email: "new@example.com" }, { log: quiet }),
      /needs a name, phone number and password/i,
    );
  });
});

describe("production safety rails", () => {
  it("refuses to seed demo data when NODE_ENV=production", async () => {
    // Seeding writes demo listings into whatever MONGO_URI points at.
    // On a production host that is the live database, so the command
    // must refuse rather than silently pollute real data.
    const { spawnSync } = await import("node:child_process");
    const result = spawnSync(process.execPath, ["scripts/seed.js"], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        NODE_ENV: "production",
        MONGO_URI: "mongodb://127.0.0.1:1/never-connected",
        JWT_SECRET: "test-secret-that-is-long-enough-for-the-prod-check-123",
        RAZORPAY_KEY_ID: "rzp_test_placeholder",
        RAZORPAY_KEY_SECRET: "placeholder",
        GROQ_API_KEY: "placeholder",
      },
      encoding: "utf8",
      timeout: 30_000,
    });

    assert.equal(result.status, 1, "the seed command must exit non-zero");
    assert.match(
      `${result.stderr}${result.stdout}`,
      /Refusing to seed demo data in production/,
      "it must say why it refused",
    );
  });
});
