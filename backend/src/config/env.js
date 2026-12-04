// ------------------------------------------------------------
//  env.js - load and validate configuration ONCE, at startup
// ------------------------------------------------------------
//
// dotenv reads backend/.env (see .env.example) and puts the
// values on process.env. Every other file then imports `env`
// from here instead of touching process.env directly, so a
// missing setting is reported one time, clearly, at boot.
//
// Nothing in this file ever prints a secret value.

import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

// backend/.env regardless of the directory node was started from
dotenv.config({ path: path.resolve(here, "../../.env") });

const read = (key, fallback = undefined) => {
  const raw = process.env[key];
  if (raw === undefined || raw === "") return fallback;
  return raw;
};

const readNumber = (key, fallback) => {
  const raw = read(key);
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const readBool = (key, fallback = false) => {
  const raw = read(key);
  if (raw === undefined) return fallback;
  return ["1", "true", "yes", "on"].includes(String(raw).toLowerCase());
};

const nodeEnv = read("NODE_ENV", "development");
const isProduction = nodeEnv === "production";
const isTest = nodeEnv === "test";

// Frontend origins allowed to call this API with cookies.
// ORIGIN_ACCESS_URL is the original variable name this project
// already used, so existing .env files keep working.
const originCandidates = (
  read("CORS_ORIGINS") ||
  read("ORIGIN_ACCESS_URL") ||
  "http://localhost:5173"
)
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const config = {
  nodeEnv,
  isProduction,
  isTest,
  port: readNumber("PORT", 8080),

  mongoUri: read("MONGO_URI"),

  jwtSecret: read("JWT_SECRET"),
  jwtExpiresIn: read("JWT_EXPIRES_IN", "7d"),
  jwtCookieExpiresIn: readNumber("JWT_COOKIE_EXPIRES_IN", 7),

  originAccessUrl: originCandidates[0],
  corsOrigins: originCandidates,

  groq: {
    apiKey: read("GROQ_API_KEY"),
    baseURL: read("GROQ_BASE_URL"),
    model: read("GROQ_MODEL", "openai/gpt-oss-120b"),
    timeoutMs: readNumber("AI_TIMEOUT_MS", 25000),
  },

  imagekit: {
    publicKey: read("IMAGEKIT_PUBLICKEY"),
    privateKey: read("IMAGEKIT_PRIVATEKEY"),
    urlEndpoint: read("IMAGEKIT_URLENDPOINT"),
  },

  smtp: {
    host: read("SMTP_HOST") || read("MAILTRAP_SMTP_HOST"),
    port: readNumber("SMTP_PORT", readNumber("MAILTRAP_SMTP_PORT", 587)),
    user: read("SMTP_USER") || read("MAILTRAP_SMTP_USER"),
    pass: read("SMTP_PASS") || read("MAILTRAP_SMTP_PASS"),
    from: read("MAIL_FROM", "HomelyHub <no-reply@homelyhub.in>"),
    // JSON transport writes the message instead of sending it.
    // Used by tests so no real email ever leaves the process.
    jsonTransport: readBool("MAIL_JSON_TRANSPORT", isTest),
  },

  razorpay: {
    keyId: read("RAZORPAY_KEY_ID"),
    keySecret: read("RAZORPAY_KEY_SECRET"),
    currency: read("RAZORPAY_CURRENCY", "INR"),
  },

  // When true, bookings can be confirmed with the internal
  // payment simulator. It is REFUSED in production (see below)
  // and the API labels every such payment `mode: "simulated"`.
  allowSimulatedPayments: readBool("ALLOW_SIMULATED_PAYMENTS", !isProduction),

  rateLimit: {
    windowMs: readNumber("RATE_LIMIT_WINDOW_MS", 15 * 60 * 1000),
    max: readNumber("RATE_LIMIT_MAX", 600),
    authMax: readNumber("AUTH_RATE_LIMIT_MAX", 30),
  },

  uploadsDir: read("UPLOADS_DIR", path.resolve(here, "../../uploads")),
  publicBaseUrl: read("PUBLIC_BASE_URL", ""),
};

config.paymentsEnabled = Boolean(
  config.razorpay.keyId && config.razorpay.keySecret,
);
config.aiEnabled = Boolean(config.groq.apiKey);
config.imageKitEnabled = Boolean(
  config.imagekit.publicKey &&
    config.imagekit.privateKey &&
    config.imagekit.urlEndpoint,
);

export const assertConfig = () => {
  const problems = [];

  if (!config.mongoUri) problems.push("MONGO_URI is not set");
  if (!config.jwtSecret) problems.push("JWT_SECRET is not set");
  if (config.jwtSecret && config.jwtSecret.length < 24) {
    problems.push("JWT_SECRET should be at least 24 characters long");
  }
  if (config.isProduction) {
    if (config.allowSimulatedPayments) {
      problems.push(
        "ALLOW_SIMULATED_PAYMENTS must not be enabled when NODE_ENV=production",
      );
    }
    if (!config.paymentsEnabled) {
      problems.push(
        "RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET are required in production",
      );
    }
    if (!config.groq.apiKey) problems.push("GROQ_API_KEY is required in production");
  }

  if (problems.length > 0) {
    throw new Error(`Invalid configuration:\n  - ${problems.join("\n  - ")}`);
  }
};

// Startup summary - names only, never values.
export const describeConfig = () => ({
  env: config.nodeEnv,
  port: config.port,
  corsOrigins: config.corsOrigins,
  payments: config.paymentsEnabled
    ? "razorpay"
    : config.allowSimulatedPayments
      ? "simulated (development only)"
      : "disabled",
  ai: config.aiEnabled ? `groq (${config.groq.model})` : "disabled",
  imageStorage: config.imageKitEnabled ? "imagekit" : "local disk (development)",
  email: config.smtp.jsonTransport
    ? "json transport (no emails sent)"
    : config.smtp.host
      ? "smtp"
      : "disabled",
});

export default config;
