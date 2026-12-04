// Minimal structured logger.
//
// Rules:
//  - never log passwords, tokens, cookies or API keys
//  - redact known sensitive keys automatically
//  - in production only warnings and errors are printed

import config from "../config/env.js";

const SENSITIVE = /pass|token|secret|cookie|authorization|api[_-]?key|jwt/i;

const redact = (value, depth = 0) => {
  if (value === null || value === undefined) return value;
  if (depth > 4) return "[deep]";
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => redact(v, depth + 1));
  if (typeof value === "object") {
    const out = {};
    for (const [key, val] of Object.entries(value)) {
      if (SENSITIVE.test(key)) {
        out[key] = "[redacted]";
      } else if (key === "passwordConfirm") {
        out[key] = "[redacted]";
      } else {
        out[key] = redact(val, depth + 1);
      }
    }
    return out;
  }
  return value;
};

const write = (level, message, meta) => {
  const line = {
    level,
    time: new Date().toISOString(),
    message,
    ...(meta ? { meta: redact(meta) } : {}),
  };
  const text = JSON.stringify(line);
  if (level === "error") console.error(text);
  else if (level === "warn") console.warn(text);
  else if (!config.isProduction) console.log(text);
};

export const logger = {
  info: (message, meta) => write("info", message, meta),
  warn: (message, meta) => write("warn", message, meta),
  error: (message, meta) => write("error", message, meta),
  http: (message, meta) => {
    if (config.isTest) return;
    write("info", message, meta);
  },
};

export default logger;
