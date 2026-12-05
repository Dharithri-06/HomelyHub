// Test isolation - regression tests.
//
// Before these guarantees existed, a local backend/.env leaked into
// the suite: the email unit tests built an SMTP transport from the
// developer's Mailtrap credentials and failed with SMTP 550
// rate-limit errors, local rate limits were applied to tests, and a
// production MONGO_URI was reachable from test code.
//
// The rules pinned here:
//   1. NODE_ENV=test => config NEVER reads a .env file
//      (HOMELYHUB_ENV_FILE still points at the file that WOULD be
//      read outside tests, so the mechanism itself stays proven).
//   2. In tests the mail transport is ALWAYS the in-memory JSON
//      transport - even when MAIL_JSON_TRANSPORT=false and SMTP_*
//      are exported by the shell.
//   3. sendMail in a test process never opens a socket: it is given
//      an unroutable SMTP server and still succeeds, into the outbox.
//
// Each check runs in a fresh child process so the config module's
// one-shot cache cannot mask a leak.

import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { writeFileSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const CONFIG_URL = pathToFileURL(
  path.resolve(import.meta.dirname, "../../src/config/env.js"),
).href;
const MAIL_URL = pathToFileURL(
  path.resolve(import.meta.dirname, "../../src/utils/mail.js"),
).href;

const tmp = mkdtempSync(path.join(os.tmpdir(), "homelyhub-isolation-"));
after(() => rmSync(tmp, { recursive: true, force: true }));

const FIXTURE_ENV = path.join(tmp, "fixture.env");
writeFileSync(
  FIXTURE_ENV,
  [
    "SMTP_HOST=smtp.from.envfile.example",
    "SMTP_USER=envfile-user",
    "SMTP_PASS=envfile-pass",
    "MONGO_URI=mongodb://127.0.0.1:1/should-not-load",
    "JWT_SECRET=fixture-jwt-secret-that-is-long-enough",
    "",
  ].join("\n"),
);

// A minimal, deterministic environment: whatever the developer's
// shell exports must not influence these assertions.
const cleanEnv = (overrides = {}) => {
  const env = { ...process.env };
  for (const key of [
    "NODE_ENV",
    "HOMELYHUB_ENV_FILE",
    "MAIL_JSON_TRANSPORT",
    "SMTP_HOST",
    "SMTP_PORT",
    "SMTP_USER",
    "SMTP_PASS",
    "MAILTRAP_SMTP_HOST",
    "MAILTRAP_SMTP_PORT",
    "MAILTRAP_SMTP_USER",
    "MAILTRAP_SMTP_PASS",
    "MONGO_URI",
    "TEST_MONGO_URI",
    "JWT_SECRET",
    "GROQ_API_KEY",
    "RAZORPAY_KEY_ID",
    "RAZORPAY_KEY_SECRET",
  ]) {
    delete env[key];
  }
  return { ...env, ...overrides };
};

const runChild = (args, env) => {
  const result = spawnSync(process.execPath, args, {
    encoding: "utf8",
    env,
    timeout: 30_000,
  });
  assert.equal(
    result.status,
    0,
    `child failed:\nstdout: ${result.stdout}\nstderr: ${result.stderr}`,
  );
  return result.stdout.trim();
};

const configSnapshotScript = `
  const { default: config, describeConfig } = await import(${JSON.stringify(CONFIG_URL)});
  console.log(JSON.stringify({
    isTest: config.isTest,
    smtpHost: config.smtp.host ?? null,
    jsonTransport: config.smtp.jsonTransport,
    email: describeConfig().email,
    mongoUri: config.mongoUri ?? null,
    jwtSecret: config.jwtSecret ?? null,
  }));
`;

// The app logger writes JSON lines to stdout outside production, so
// take the LAST line of output as the payload.
const readSnapshot = (env) =>
  JSON.parse(
    runChild(["--input-type=module", "-e", configSnapshotScript], env)
      .split("\n")
      .pop(),
  );

describe("tests never read a .env file", () => {
  it("NODE_ENV=test ignores HOMELYHUB_ENV_FILE entirely", () => {
    const snap = readSnapshot(
      cleanEnv({ NODE_ENV: "test", HOMELYHUB_ENV_FILE: FIXTURE_ENV }),
    );
    assert.equal(snap.isTest, true);
    assert.equal(snap.smtpHost, null, "SMTP_HOST from the env file leaked into a test");
    assert.equal(snap.mongoUri, null, "MONGO_URI from the env file leaked into a test");
    assert.equal(snap.jwtSecret, null, "JWT_SECRET from the env file leaked into a test");
    assert.equal(snap.jsonTransport, true);
    assert.equal(snap.email, "json transport (no emails sent)");
  });

  it("outside tests the same file IS read (the mechanism stays proven)", () => {
    const snap = readSnapshot(
      cleanEnv({ NODE_ENV: "development", HOMELYHUB_ENV_FILE: FIXTURE_ENV }),
    );
    assert.equal(snap.isTest, false);
    assert.equal(snap.smtpHost, "smtp.from.envfile.example");
    assert.equal(snap.mongoUri, "mongodb://127.0.0.1:1/should-not-load");
    assert.equal(snap.jwtSecret, "fixture-jwt-secret-that-is-long-enough");
    assert.equal(snap.jsonTransport, false);
  });
});

describe("tests can never build a real SMTP transport", () => {
  it("the JSON transport is forced even with MAIL_JSON_TRANSPORT=false and SMTP exported", () => {
    const snap = readSnapshot(
      cleanEnv({
        NODE_ENV: "test",
        MAIL_JSON_TRANSPORT: "false",
        SMTP_HOST: "smtp.from.shell.example",
        SMTP_PORT: "587",
        SMTP_USER: "shell-user",
        SMTP_PASS: "shell-pass",
      }),
    );
    assert.equal(snap.jsonTransport, true, "tests must never opt out of the JSON transport");
    assert.equal(snap.email, "json transport (no emails sent)");
  });

  it("sendMail with a dead SMTP server still succeeds, into the outbox", () => {
    // If any code path tried to open a socket it would connect to
    // 127.0.0.1:1 (nothing listens) and the child would fail.
    const script = `
      const { sendMail, outbox } = await import(${JSON.stringify(MAIL_URL)});
      await sendMail({
        email: "guest@example.com",
        subject: "isolation probe",
        mailGenContent: { body: { name: "Probe", intro: "hi" } },
      });
      console.log(JSON.stringify({ outbox: outbox.length }));
    `;
    const out = runChild(
      ["--input-type=module", "-e", script],
      cleanEnv({
        NODE_ENV: "test",
        SMTP_HOST: "127.0.0.1",
        SMTP_PORT: "1",
        SMTP_USER: "nobody",
        SMTP_PASS: "nothing",
      }),
    );
    const lastLine = out.split("\n").pop();
    assert.deepEqual(JSON.parse(lastLine), { outbox: 1 });
  });
});
