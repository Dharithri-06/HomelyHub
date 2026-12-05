#!/usr/bin/env node
// ------------------------------------------------------------
//  dev-embedded-server.mjs - run the API with no database install
// ------------------------------------------------------------
//  Starts a real MongoDB inside this process, seeds three demo
//  listings, then serves the normal API on PORT (8080 by default).
//
//      npm run dev:embedded
//
//  This is a developer convenience only. Production uses a real
//  MongoDB through MONGO_URI and `npm start`.
// ------------------------------------------------------------

import { createServer } from "node:http";
import crypto from "node:crypto";
import path from "node:path";
import mongoose from "mongoose";
import { openEmbeddedMongo } from "./embedded-db.mjs";

const port = Number(process.env.PORT) || 8080;
const dir = process.env.EMBEDDED_DB_DIR || path.resolve(import.meta.dirname, "../.embedded-db");

// Zero-config demo: without backend/.env there is no JWT_SECRET, and
// signup/login would 500 ("secretOrPrivateKey must have a value").
// Generate an ephemeral one for this process - sessions reset when
// the server restarts, which is fine for a demo. Production still
// requires a real JWT_SECRET (assertConfig refuses to boot without it).
if (!process.env.JWT_SECRET) {
  process.env.JWT_SECRET = crypto.randomBytes(48).toString("hex");
  console.log(
    "JWT_SECRET not set - using an ephemeral development secret (sessions reset on restart)",
  );
}

// Repeated local Playwright runs trip the shipped auth rate limit
// (30 actions / 15 min per IP) halfway through a suite. This is a
// local demo server, so raise the defaults unless the operator set
// their own values. Production keeps the shipped limits.
if (!process.env.AUTH_RATE_LIMIT_MAX) process.env.AUTH_RATE_LIMIT_MAX = "300";
if (!process.env.RATE_LIMIT_MAX) process.env.RATE_LIMIT_MAX = "5000";

let engine;
try {
  engine = await openEmbeddedMongo(dir);
} catch (error) {
  console.error(`\nCould not start the embedded MongoDB: ${error.message}`);
  console.error("Set MONGO_URI to a real MongoDB and run `npm run dev` instead.\n");
  process.exit(1);
}

// Point the app at the socket. Set before the app modules load.
process.env.MONGO_URI = engine.uri;
process.env.NODE_ENV = process.env.NODE_ENV || "development";

const { default: buildApp } = await import("../src/app.js");
const { seedDemoData, DEMO_EMAIL, DEMO_PASSWORD } = await import("../scripts/seed.js");
const { default: logger } = await import("../src/utils/logger.js");

await mongoose.connect(engine.uri, { dbName: "homelyhub_demo" });
const seeded = await seedDemoData();

const app = buildApp();
const server = createServer(app);

server.listen(port, "0.0.0.0", () => {
  logger.info(`demo API listening on http://0.0.0.0:${port}`, {
    listingsCreated: seeded.created,
    listingsSkipped: seeded.skipped,
  });
  console.log(
    [
      "",
      "  Embedded MongoDB + demo data",
      "  -----------------------------",
      `  host login : ${DEMO_EMAIL}`,
      `  password   : ${DEMO_PASSWORD}`,
      "  (demo data only - nothing here touches a real database)",
      "",
    ].join("\n"),
  );
});

const shutdown = async () => {
  server.close();
  await mongoose.disconnect().catch(() => {});
  if (engine) await engine.close().catch(() => {});
  process.exit(0);
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
