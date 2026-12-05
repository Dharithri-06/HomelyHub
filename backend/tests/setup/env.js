// ------------------------------------------------------------
//  Tests are run with `npm test`.
//
//  The npm scripts preload this module (--import ./tests/setup/env.js)
//  so the test environment is pinned BEFORE any application module
//  loads - in every test process, regardless of import order.
//
//  Isolation guarantees:
//    - NODE_ENV=test makes src/config/env.js skip backend/.env
//      entirely, so local SMTP keys, rate limits or a production
//      MONGO_URI can never leak into a test run
//    - MAIL_JSON_TRANSPORT is forced on: mail is captured in memory,
//      no test ever talks to a real SMTP server
//    - GROQ / Razorpay keys are removed: no test can call a real AI
//      or payment provider
//    - UPLOADS_DIR is derived with fileURLToPath (not url.pathname),
//      which is the only conversion that is correct on Windows and
//      on paths containing spaces
//
//  Database access (see setup/db.js): an embedded MongoDB when this
//  machine can start one, otherwise TEST_MONGO_URI. Integration
//  tests that cannot get a database report themselves as SKIPPED -
//  they never pretend to pass, and they never touch a development
//  or production database.
//
//  Unit tests (pure functions, AI parsing, signature checking)
//  never need a database and always run.
// ------------------------------------------------------------

import { fileURLToPath } from "node:url";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret-value-that-is-long-enough";
process.env.JWT_EXPIRES_IN = "1h";
process.env.JWT_COOKIE_EXPIRES_IN = "1";
process.env.PORT = "0";
process.env.ORIGIN_ACCESS_URL = "http://localhost:5173";
process.env.MAIL_JSON_TRANSPORT = "true";
process.env.ALLOW_SIMULATED_PAYMENTS = "true";
process.env.MONGO_URI = process.env.TEST_MONGO_URI || "mongodb://127.0.0.1:27017/homelyhub_test";
process.env.RATE_LIMIT_MAX = "100000";
process.env.AUTH_RATE_LIMIT_MAX = "100000";
// never let a test talk to a real AI or payment provider
delete process.env.GROQ_API_KEY;
delete process.env.RAZORPAY_KEY_ID;
delete process.env.RAZORPAY_KEY_SECRET;
// fileURLToPath decodes %20 and produces a real filesystem path on
// every platform. `new URL(...).pathname` does NOT: on Windows it
// yields "/E:/Placement%20Section/...", which path.resolve turns
// into "E:\E:\Placement%20Section\..." - the ENOENT that broke the
// integration suite on Windows.
process.env.UPLOADS_DIR = fileURLToPath(new URL("./tmp-uploads", import.meta.url));

// Values the suite depends on. Even with backend/.env skipped in
// test mode, pin these so a stray shell export cannot change suite
// behaviour. setup/db.js re-pins after the config module has been
// imported, which is cached from then on.
export const TEST_ENV = {
  NODE_ENV: "test",
  RATE_LIMIT_MAX: "100000",
  AUTH_RATE_LIMIT_MAX: "100000",
  ALLOW_SIMULATED_PAYMENTS: "true",
  MAIL_JSON_TRANSPORT: "true",
  GROQ_API_KEY: "",
  RAZORPAY_KEY_ID: "",
  RAZORPAY_KEY_SECRET: "",
};

export const pinTestEnv = () => {
  for (const [key, value] of Object.entries(TEST_ENV)) {
    Object.defineProperty(process.env, key, {
      value,
      writable: true,
      configurable: true,
      enumerable: true,
    });
  }
};

pinTestEnv();
