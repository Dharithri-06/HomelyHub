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
import path from "node:path";
import mongoose from "mongoose";
import { openEmbeddedMongo } from "./embedded-db.mjs";

const port = Number(process.env.PORT) || 8080;
const dir = process.env.EMBEDDED_DB_DIR || path.resolve(import.meta.dirname, "../.embedded-db");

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
