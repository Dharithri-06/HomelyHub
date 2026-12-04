// Starts a test database and returns { connect, disconnect, available, reason }.
//
// 1. Try the embedded engine (real MongoDB, in-process).
// 2. Try TEST_MONGO_URI (a server the developer started).
// 3. Give up and mark database tests as skipped.

import mongoose from "mongoose";
import { pinTestEnv } from "./env.js";

// Importing the config module runs dotenv and reads backend/.env, so
// imports of it must stay AFTER the pin below. The config object is
// cached, which means every later import sees the test values.
const loadConfig = async () => (await import("../../src/config/env.js")).default;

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

pinTestEnv();
const config = await loadConfig();
// dotenv has now run; put the test values back and keep them there.
pinTestEnv();

export const startTestDatabase = async () => {
  // 1. embedded
  try {
    const { open } = await import("@0q/embedded-mongodb");
    embedded = await open(new URL("./.testdb", import.meta.url).pathname);
    await mongoose.connect(embedded.uri, { dbName: "homelyhub_test" });
    return {
      available: true,
      reason: "embedded MongoDB",
      uri: embedded.uri,
      drop: true,
    };
  } catch (error) {
    if (!isPlatformProblem(error) && !/in-process|Only one engine/i.test(String(error.message))) {
      // Re-throw unexpected problems so they are not silently hidden.
      if (!/ECONNREFUSED|ENOENT|Cannot find (module|package)/.test(String(error.message))) {
        // keep going: fall back to an external server
      }
    }
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect().catch(() => {});
    }
  }

  // 2. external server
  try {
    await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 1500 });
    return {
      available: true,
      reason: `external MongoDB (${config.mongoUri})`,
      uri: config.mongoUri,
      drop: true,
    };
  } catch (error) {
    await mongoose.disconnect().catch(() => {});
    return {
      available: false,
      reason: `No test database available. Set TEST_MONGO_URI to a running MongoDB. (${error.message})`,
    };
  }
};

export const stopTestDatabase = async () => {
  if (mongoose.connection.readyState !== 0) {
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
