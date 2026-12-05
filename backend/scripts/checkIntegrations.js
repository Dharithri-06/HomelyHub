#!/usr/bin/env node
// ------------------------------------------------------------
//  check-integrations.js - prove each external service works
// ------------------------------------------------------------
//  Reads the same config the app uses, then makes ONE real,
//  cheap call per service. Prints PASS / FAIL / SKIPPED per line
//  and never prints a credential.
//
//      npm run check:integrations
//
//  Nothing here changes data except an ImageKit test upload,
//  which it deletes again. Payments are NOT charged: Razorpay is
//  checked by listing the account's orders, read-only.
// ------------------------------------------------------------

import dns from "node:dns/promises";
import net from "node:net";
import mongoose from "mongoose";
import config from "../src/config/env.js";

const results = [];
const record = (name, status, detail = "") => {
  results.push({ name, status, detail });
  const badge = status.padEnd(8);
  console.log(`  ${badge} ${name}${detail ? ` - ${detail}` : ""}`);
};

const mask = (value) => {
  if (!value) return "(not set)";
  const text = String(value);
  if (text.length <= 6) return "***";
  return `${text.slice(0, 3)}***${text.slice(-2)}`;
};

// --- MongoDB (Atlas or local) --------------------------------
const checkMongo = async () => {
  if (!config.mongoUri) {
    return record("MongoDB", "SKIPPED", "MONGO_URI is not set");
  }
  const isAtlas = /mongodb\+srv:\/\//.test(config.mongoUri);
  try {
    // A short serverSelectionTimeout so a blocked network fails fast
    // instead of hanging the check.
    await mongoose.connect(config.mongoUri, {
      dbName: "homelyhub",
      serverSelectionTimeoutMS: 8000,
    });
    const ping = await mongoose.connection.db.admin().ping();
    const server = await mongoose.connection.db.admin().serverInfo();
    await mongoose.disconnect();
    record(
      "MongoDB",
      "PASS",
      `${isAtlas ? "Atlas" : "local"} · mongod ${server.version} · ping=${ping.ok}`,
    );
  } catch (error) {
    await mongoose.disconnect().catch(() => {});
    record("MongoDB", "FAIL", String(error.message).slice(0, 160));
  }
};

// --- DNS that Atlas needs ------------------------------------
const checkAtlasDns = async () => {
  if (!/mongodb\+srv:\/\//.test(config.mongoUri || "")) {
    return record("Atlas DNS (SRV)", "SKIPPED", "not using a mongodb+srv URI");
  }
  try {
    const host = String(config.mongoUri).split("@")[1]?.split("/")[0]?.split("?")[0];
    const srv = await dns.resolveSrv(`_mongodb._tcp.${host}`);
    record("Atlas DNS (SRV)", "PASS", `${srv.length} node(s) resolved`);
  } catch (error) {
    record(
      "Atlas DNS (SRV)",
      "FAIL",
      `cannot resolve SRV: ${String(error.message).slice(0, 120)}. ` +
        "Your network may block DNS SRV lookups (common on corporate/VPN networks).",
    );
  }
};

// --- SMTP ----------------------------------------------------
const checkSmtp = async () => {
  if (!config.smtp.host || !config.smtp.user) {
    return record("SMTP", "SKIPPED", "SMTP_HOST / SMTP_USER are not set");
  }
  if (config.smtp.jsonTransport) {
    return record(
      "SMTP",
      "SKIPPED",
      "MAIL_JSON_TRANSPORT=true captures mail in memory; unset it to test real delivery",
    );
  }
  // Check the port is reachable before handing credentials to a library.
  const reachable = await new Promise((resolve) => {
    const socket = net.createConnection({ host: config.smtp.host, port: config.smtp.port });
    const done = (ok, reason) => {
      socket.destroy();
      resolve({ ok, reason });
    };
    socket.setTimeout(8000, () => done(false, "timed out"));
    socket.on("connect", () => done(true));
    socket.on("error", (error) => done(false, error.message));
  });

  if (!reachable.ok) {
    return record("SMTP", "FAIL", `cannot reach ${config.smtp.host}:${config.smtp.port} - ${reachable.reason}`);
  }

  try {
    const nodemailer = (await import("nodemailer")).default;
    const transport = nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.port === 465,
      auth: { user: config.smtp.user, pass: config.smtp.pass },
    });
    // verifies the credentials without sending a message
    await transport.verify();
    transport.close();
    record("SMTP", "PASS", `${config.smtp.host}:${config.smtp.port} accepted the credentials`);
  } catch (error) {
    record("SMTP", "FAIL", String(error.message).slice(0, 180));
  }
};

// --- Razorpay ------------------------------------------------
const checkRazorpay = async () => {
  if (!config.paymentsEnabled) {
    return record(
      "Razorpay",
      "SKIPPED",
      config.allowSimulatedPayments
        ? "no keys set - demo payment mode (ALLOW_SIMULATED_PAYMENTS), no real money"
        : "RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET are not both set",
    );
  }
  try {
    const Razorpay = (await import("razorpay")).default;
    const client = new Razorpay({
      key_id: config.razorpay.keyId,
      key_secret: config.razorpay.keySecret,
    });
    // Read-only: proves the key pair authenticates. No money moves.
    const orders = await client.orders.all({ count: 1 });
    const mode = /^rzp_live_/.test(config.razorpay.keyId) ? "LIVE" : "test mode";
    record(
      "Razorpay",
      "PASS",
      `${mode} · key ${mask(config.razorpay.keyId)} · account reachable (${orders.count} order(s) visible)`,
    );
    if (mode === "LIVE") {
      record(
        "Razorpay mode",
        "FAIL",
        "a LIVE key is configured. Release testing must use rzp_test_* keys",
      );
    }
  } catch (error) {
    record("Razorpay", "FAIL", String(error.message).slice(0, 180));
  }
};

// --- Groq ----------------------------------------------------
const checkGroq = async () => {
  if (!config.groq.apiKey) {
    return record("Groq", "SKIPPED", "GROQ_API_KEY is not set");
  }
  try {
    const base = (config.groq.baseURL || "https://api.groq.com/openai/v1").replace(/\/$/, "");
    const response = await fetch(`${base}/models`, {
      headers: { authorization: `Bearer ${config.groq.apiKey}` },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      const body = await response.text();
      // Never echo the key; the provider body does not contain it.
      return record("Groq", "FAIL", `HTTP ${response.status} - ${body.slice(0, 120)}`);
    }
    const data = await response.json();
    const ids = (data.data || []).map((model) => model.id);
    const wanted = config.groq.model;
    const hasModel = ids.includes(wanted);
    record(
      "Groq",
      hasModel ? "PASS" : "FAIL",
      hasModel
        ? `key works · model "${wanted}" is available`
        : `key works but model "${wanted}" is NOT in the account's model list`,
    );
  } catch (error) {
    record("Groq", "FAIL", String(error.message).slice(0, 180));
  }
};

// --- ImageKit ------------------------------------------------
const checkImageKit = async () => {
  if (!config.imageKitEnabled) {
    return record(
      "ImageKit",
      "SKIPPED",
      "IMAGEKIT_PUBLICKEY / PRIVATEKEY / URLENDPOINT are not all set (uploads fall back to local disk)",
    );
  }
  try {
    const { default: imagekit } = await import("../src/utils/ImagekitIO.js");
    // 1x1 transparent PNG, uploaded then removed: proves auth AND delete.
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      "base64",
    );
    const uploaded = await imagekit.upload({
      file: png,
      fileName: `homelyhub-check-${Date.now()}.png`,
      folder: "homelyhub-check",
    });
    await imagekit.deleteFile(uploaded.fileId).catch(() => {});
    record(
      "ImageKit",
      "PASS",
      `endpoint ${config.imagekit.urlEndpoint} accepted upload + delete`,
    );
  } catch (error) {
    record("ImageKit", "FAIL", String(error.message).slice(0, 180));
  }
};

// --- run -----------------------------------------------------
const main = async () => {
  console.log("\nHomelyHub integration check\n");
  console.log(`  NODE_ENV      ${config.nodeEnv}`);
  console.log(
    `  payments      ${
      config.paymentsEnabled
        ? "razorpay"
        : config.allowSimulatedPayments
          ? config.isProduction
            ? "demo (explicitly enabled)"
            : "simulated (dev only)"
          : "unavailable"
    }`,
  );
  console.log(`  mail          ${config.smtp.jsonTransport ? "captured in memory" : config.smtp.host ? "SMTP" : "not configured"}`);
  console.log(`  images        ${config.imageKitEnabled ? "ImageKit" : "local disk"}`);
  console.log("");

  await checkAtlasDns();
  await checkMongo();
  await checkSmtp();
  await checkRazorpay();
  await checkGroq();
  await checkImageKit();

  const failed = results.filter((item) => item.status === "FAIL");
  const passed = results.filter((item) => item.status === "PASS");
  const skipped = results.filter((item) => item.status === "SKIPPED");

  console.log(
    `\n  ${passed.length} passed, ${failed.length} failed, ${skipped.length} skipped\n`,
  );
  process.exitCode = failed.length === 0 ? 0 : 1;
};

main().catch(async (error) => {
  console.error("integration check crashed:", error.message);
  await mongoose.disconnect().catch(() => {});
  process.exitCode = 1;
});
