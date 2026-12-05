// Payment configuration - regression tests.
//
// HomelyHub is a portfolio/demo project: it must be able to boot in
// production (e.g. on Render) WITHOUT Razorpay credentials when demo
// payment mode is explicitly enabled, while still refusing to boot a
// production site that can take neither real nor demo payments.
//
// Rules pinned here:
//   1. production + ALLOW_SIMULATED_PAYMENTS=true + no keys  -> boots,
//      payments mode "demo (explicitly enabled)".
//   2. production + no keys + flag not enabled               -> refuses
//      to boot, message names both ways to fix it.
//   3. production + both Razorpay keys                       -> boots,
//      payments mode "razorpay" (real signature verification path).
//   4. a half-configured key pair (only one of the two)       -> refuses
//      to boot in ANY environment - no silent fallback.
//   5. development default (no keys, flag unset)             -> boots
//      with the simulated (development only) mode.
//
// Each check runs in a fresh child process so the config module's
// one-shot cache cannot mask a scenario.

import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const CONFIG_URL = pathToFileURL(
  path.resolve(import.meta.dirname, "../../src/config/env.js"),
).href;

const tmp = mkdtempSync(path.join(os.tmpdir(), "homelyhub-payment-config-"));
after(() => rmSync(tmp, { recursive: true, force: true }));

// Hermetic: never read a developer's backend/.env from a child.
const MISSING_ENV_FILE = path.join(tmp, "no-such-file.env");

const cleanEnv = (overrides = {}) => {
  const env = { ...process.env };
  for (const key of [
    "NODE_ENV",
    "HOMELYHUB_ENV_FILE",
    "ALLOW_SIMULATED_PAYMENTS",
    "RAZORPAY_KEY_ID",
    "RAZORPAY_KEY_SECRET",
    "MONGO_URI",
    "JWT_SECRET",
    "GROQ_API_KEY",
  ]) {
    delete env[key];
  }
  return {
    ...env,
    HOMELYHUB_ENV_FILE: MISSING_ENV_FILE,
    MONGO_URI: "mongodb://127.0.0.1:27017/config-test",
    JWT_SECRET: "config-test-secret-that-is-long-enough",
    ...overrides,
  };
};

// Run assertConfig + describeConfig in a fresh process and return
// { ok, error?, payments? } as JSON on stdout.
const probe = (overrides) => {
  const script = `
    const { assertConfig, describeConfig } = await import(${JSON.stringify(CONFIG_URL)});
    try {
      assertConfig();
      console.log(JSON.stringify({ ok: true, payments: describeConfig().payments }));
    } catch (error) {
      console.log(JSON.stringify({ ok: false, error: String(error.message) }));
    }
  `;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", script], {
    env: cleanEnv(overrides),
    encoding: "utf8",
  });
  assert.equal(result.status, 0, `child failed: ${result.stderr}`);
  const line = result.stdout.trim().split("\n").filter(Boolean).pop();
  return JSON.parse(line);
};

describe("production payment configuration", () => {
  it("boots in production with demo mode explicitly enabled and no Razorpay keys", () => {
    const out = probe({
      NODE_ENV: "production",
      ALLOW_SIMULATED_PAYMENTS: "true",
      GROQ_API_KEY: "gsk_config_test",
    });
    assert.equal(out.ok, true, out.error);
    assert.equal(out.payments, "demo (explicitly enabled)");
  });

  it("refuses to boot in production with neither Razorpay keys nor demo mode", () => {
    const out = probe({
      NODE_ENV: "production",
      ALLOW_SIMULATED_PAYMENTS: "false",
      GROQ_API_KEY: "gsk_config_test",
    });
    assert.equal(out.ok, false);
    assert.match(out.error, /RAZORPAY_KEY_ID \+ RAZORPAY_KEY_SECRET/);
    assert.match(out.error, /ALLOW_SIMULATED_PAYMENTS=true/);
    assert.match(out.error, /demo mode/);
  });

  it("boots in production with both Razorpay keys (real mode)", () => {
    const out = probe({
      NODE_ENV: "production",
      RAZORPAY_KEY_ID: "rzp_test_config",
      RAZORPAY_KEY_SECRET: "config-test-secret",
      GROQ_API_KEY: "gsk_config_test",
    });
    assert.equal(out.ok, true, out.error);
    assert.equal(out.payments, "razorpay");
  });

  it("refuses a half-configured Razorpay key pair in production", () => {
    const out = probe({
      NODE_ENV: "production",
      RAZORPAY_KEY_ID: "rzp_test_config",
      ALLOW_SIMULATED_PAYMENTS: "true",
      GROQ_API_KEY: "gsk_config_test",
    });
    assert.equal(out.ok, false);
    assert.match(out.error, /BOTH RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET/);
  });

  it("refuses a half-configured Razorpay key pair outside production too", () => {
    const out = probe({
      NODE_ENV: "development",
      RAZORPAY_KEY_SECRET: "secret-without-an-id",
    });
    assert.equal(out.ok, false);
    assert.match(out.error, /BOTH RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET/);
  });
});

describe("development payment configuration", () => {
  it("defaults to the simulated mode outside production", () => {
    const out = probe({ NODE_ENV: "development" });
    assert.equal(out.ok, true, out.error);
    assert.equal(out.payments, "simulated (development only)");
  });
});
