// A tiny in-memory, fixed-window rate limiter.
//
// It needs no extra dependency and is enough to stop brute-force
// login attempts and casual API abuse on a single instance. Set
// RATE_LIMIT_MAX / AUTH_RATE_LIMIT_MAX in .env to tune it.

import config from "../config/env.js";

const buckets = new Map();

const hit = (key, windowMs) => {
  const now = Date.now();
  const bucket = buckets.get(key);

  if (!bucket || bucket.resetAt <= now) {
    const fresh = { count: 1, resetAt: now + windowMs };
    buckets.set(key, fresh);
    return fresh;
  }

  bucket.count += 1;
  return bucket;
};

// keeps the map from growing forever
const sweep = () => {
  const now = Date.now();
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
};
const sweepTimer = setInterval(sweep, 60_000);
sweepTimer.unref?.();

export const resetRateLimits = () => buckets.clear();

const makeLimiter = ({ windowMs, max, message }) => (req, res, next) => {
  if (config.isTest) return next();

  const key = `${req.ip}:${req.baseUrl}${req.route?.path || req.path}`;
  const bucket = hit(key, windowMs);
  const remaining = Math.max(0, max - bucket.count);

  res.setHeader("RateLimit-Limit", String(max));
  res.setHeader("RateLimit-Remaining", String(remaining));
  res.setHeader("RateLimit-Reset", String(Math.ceil(bucket.resetAt / 1000)));

  if (bucket.count > max) {
    res.setHeader("Retry-After", String(Math.ceil((bucket.resetAt - Date.now()) / 1000)));
    return res.status(429).json({ status: "fail", message });
  }
  return next();
};

export const apiLimiter = makeLimiter({
  windowMs: config.rateLimit.windowMs,
  max: config.rateLimit.max,
  message: "Too many requests. Please slow down and try again shortly",
});

export const authLimiter = makeLimiter({
  windowMs: config.rateLimit.windowMs,
  max: config.rateLimit.authMax,
  message: "Too many attempts. Please wait a few minutes and try again",
});

export default apiLimiter;
