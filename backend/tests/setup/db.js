// Starts a test database and returns { connect, disconnect, available, reason }.
//
// Order of preference:
//   1. the embedded engine (real MongoDB, in-process)
//   2. TEST_MONGO_URI - a server the developer explicitly pointed
//      the suite at (local mongod, Docker, an Atlas *test* cluster)
//
// Isolation rules (do not weaken these):
//   - The database name is ALWAYS overridden to TEST_DB_NAME
//     (homelyhub_test), even when TEST_MONGO_URI carries another
//     name. A test run therefore can never read or write the
//     development or production database, and teardown only ever
//     drops homelyhub_test.
//   - MONGO_URI (the application's dev/prod setting) is NEVER used
//     here. Falling back to it is how tests previously ended up
//     dialling an Atlas cluster - and failing with querySrv
//     ENOTFOUND on machines that cannot resolve SRV records.
//   - With neither source available the integration suites report
//     themselves as SKIPPED with the reason. Skipped is not passed.

import mongoose from "mongoose";
import { fileURLToPath } from "node:url";
import { pinTestEnv } from "./env.js";

export const TEST_DB_NAME = "homelyhub_test";

// Re-pin in case a module imported before this one reset anything.
pinTestEnv();

let embedded = null;

const isPlatformProblem = (error) => {
  const message = String(error?.message || "");
  return (
    /GLIBC/.test(message) ||
    /native binding/i.test(message) ||
    /wasm32/i.test(message) ||
    error?.code === "ERR_MODULE_NOT_FOUND" ||
    error?.code === "ERR_DLOPEN_FAILED"
  );
};

const reasonFrom = (error) => {
  if (isPlatformProblem(error)) {
    return (
      `embedded MongoDB cannot start on this machine (${error.message}). ` +
      `Run "npm run test:db:setup" or set TEST_MONGO_URI.`
    );
  }
  return String(error?.message || error);
};

export const startTestDatabase = async () => {
  let embeddedFailure = null;

  // 1. embedded engine
  try {
    const { open } = await import("@0q/embedded-mongodb");
    // fileURLToPath: correct on Windows (no duplicated drive letter)
    // and decodes %20 in paths with spaces.
    const dir = fileURLToPath(new URL("./.testdb", import.meta.url));
    embedded = await open(dir);
    await mongoose.connect(embedded.uri, { dbName: TEST_DB_NAME });
    return {
      available: true,
      reason: `embedded MongoDB (database "${TEST_DB_NAME}")`,
      uri: embedded.uri,
      drop: true,
    };
  } catch (error) {
    if (embedded) {
      await embedded.close().catch(() => {});
      embedded = null;
    }
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect().catch(() => {});
    }
    embeddedFailure = error;
  }

  // 2. explicit TEST_MONGO_URI only - never the app's MONGO_URI
  const testUri = process.env.TEST_MONGO_URI;
  if (!testUri) {
    return {
      available: false,
      reason:
        `No test database available. The embedded engine failed ` +
        `(${reasonFrom(embeddedFailure)}) and TEST_MONGO_URI is not set. ` +
        `Integration suites are SKIPPED, not passed.`,
    };
  }
  try {
    await mongoose.connect(testUri, {
      dbName: TEST_DB_NAME,
      serverSelectionTimeoutMS: 2000,
    });
    return {
      available: true,
      reason: `TEST_MONGO_URI (database "${TEST_DB_NAME}" - dev/prod data is never touched)`,
      uri: testUri,
      drop: true,
    };
  } catch (error) {
    await mongoose.disconnect().catch(() => {});
    return {
      available: false,
      reason: `TEST_MONGO_URI is set but unreachable (${error.message}). Integration suites are SKIPPED, not passed.`,
    };
  }
};

export const stopTestDatabase = async () => {
  if (mongoose.connection.readyState !== 0) {
    // Drops only the database we are connected to (TEST_DB_NAME).
    await mongoose.connection.dropDatabase().catch(() => {});
    await mongoose.disconnect().catch(() => {});
  }
  if (embedded) {
    await embedded.close().catch(() => {});
    embedded = null;
  }
};

export const cleanDatabase = async () => {
  const { collections } = mongoose.connection;
  const names = Object.keys(collections);
  for (const name of names) {
    await collections[name].deleteMany({});
  }
};
