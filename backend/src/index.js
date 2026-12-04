// ------------------------------------------------------------
//  index.js - process entry point
// ------------------------------------------------------------
//  1. validate configuration (fail loudly, not silently)
//  2. connect to MongoDB (retry with backoff)
//  3. start listening
//  4. shut down cleanly on SIGTERM / SIGINT
//
//  In production a database failure is fatal (the platform will
//  restart the container). In development the API still starts so
//  the frontend and /api/health are usable while the database is
//  being set up; database-backed routes answer 503 instead of
//  hanging.

import buildApp from "./app.js";
import config, { assertConfig, describeConfig } from "./config/env.js";
import connectDB from "./utils/db.js";
import logger from "./utils/logger.js";

const start = async () => {
  try {
    assertConfig();
  } catch (error) {
    logger.error(error.message);
    process.exit(1);
  }

  logger.info("configuration loaded", describeConfig());

  try {
    await connectDB();
  } catch (error) {
    if (config.isProduction) {
      logger.error("cannot start without a database in production");
      process.exit(1);
    }
    logger.warn(
      "starting WITHOUT a database - only /api/health will work until it is reachable",
      { message: error.message },
    );
  }

  const app = buildApp();
  const server = app.listen(config.port, "0.0.0.0", () => {
    logger.info(`HomelyHub API listening on http://0.0.0.0:${config.port}`);
  });

  const shutdown = async (signal) => {
    logger.info(`${signal} received, shutting down`);
    server.close(async () => {
      const mongoose = (await import("mongoose")).default;
      await mongoose.connection.close().catch(() => {});
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
};

start().catch((error) => {
  logger.error("failed to start server", { message: error.message });
  process.exit(1);
});
