// ------------------------------------------------------------
//  Tests are run with `npm test`.
//
//  They use the REAL Express app and the REAL Mongoose models.
//  A real MongoDB server is needed for the API tests unless the
//  optional embedded engine can start:
//
//    - if @0q/embedded-mongodb can start on this machine, it is
//      used automatically and nothing else is required
//    - otherwise point TEST_MONGO_URI at any MongoDB you can run
//      (a local mongod, a Docker container, an Atlas test db).
//      API tests are then executed against it and the database
//      is dropped when the suite finishes.
//    - with neither available those tests report themselves as
//      skipped instead of pretending to pass.
//
//  Unit tests (pure functions, AI parsing, signature checking)
//  never need a database and always run.
// ------------------------------------------------------------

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
process.env.UPLOADS_DIR = new URL("./tmp-uploads", import.meta.url).pathname;

// Values the suite depends on. src/config/env.js loads backend/.env
// with dotenv, so the developer's local rate limits (or keys) would
// otherwise leak into a test run. setup/db.js re-pins these after it
// has imported the config module, which is cached from then on.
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

