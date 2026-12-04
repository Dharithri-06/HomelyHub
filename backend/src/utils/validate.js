// Small, dependency-free input validation helpers.
//
// The frontend validates too, but the backend never trusts the
// browser: every rule here runs again on the server.

import { AppError } from "./AppError.js";

export const fail = (message, details) => {
  throw new AppError(message, 400, details);
};

// Any character that can open or close a tag / attribute. A listing
// title or description has no legitimate use for them, and these fields
// are later rendered in email HTML, where React's escaping does not apply.
const MARKUP_RE = /[<>]/;
// Control characters (except tab/newline/carriage return) have no place
// in a name or address and can be used to smuggle past naive filters.
const CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

export const requireString = (
  value,
  field,
  { min = 1, max = 5000, allowMarkup = false } = {},
) => {
  if (value === undefined || value === null) fail(`${field} is required`);
  if (typeof value !== "string") fail(`${field} must be text`);
  const trimmed = value.trim();
  if (trimmed.length < min) fail(`${field} is required`);
  if (trimmed.length > max) fail(`${field} must be at most ${max} characters`);
  if (CONTROL_RE.test(trimmed)) fail(`${field} contains invalid characters`);
  if (!allowMarkup && MARKUP_RE.test(trimmed)) {
    fail(`${field} must not contain < or >`);
  }
  return trimmed;
};

export const optionalString = (value, field, { max = 5000 } = {}) => {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string") fail(`${field} must be text`);
  const trimmed = value.trim();
  if (trimmed.length > max) fail(`${field} must be at most ${max} characters`);
  return trimmed || undefined;
};

export const requireNumber = (
  value,
  field,
  { min = -Infinity, max = Infinity, integer = false } = {},
) => {
  if (value === undefined || value === null || value === "") {
    fail(`${field} is required`);
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) fail(`${field} must be a number`);
  if (integer && !Number.isInteger(parsed)) fail(`${field} must be a whole number`);
  if (parsed < min) fail(`${field} must be at least ${min}`);
  if (parsed > max) fail(`${field} must be at most ${max}`);
  return parsed;
};

export const requireEnum = (value, field, allowed) => {
  if (!allowed.includes(value)) {
    fail(`${field} must be one of: ${allowed.join(", ")}`);
  }
  return value;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const requireEmail = (value, field = "email") => {
  const email = requireString(value, field, { max: 254 }).toLowerCase();
  if (!EMAIL_RE.test(email)) fail("Please provide a valid email address");
  return email;
};

export const requirePhone = (value) => {
  const phone = requireString(value, "phoneNumber", { max: 16 });
  if (!/^[0-9+\-\s]{7,16}$/.test(phone)) {
    fail("Please provide a valid phone number (7-15 digits)");
  }
  return phone.replace(/\s+/g, "");
};

export const requireId = (value, field = "id") => {
  const id = requireString(value, field, { min: 6, max: 64 });
  // Mongo ObjectIds are 24 hex characters. Other id shapes are
  // rejected early so malformed ids never reach the database.
  if (!/^[a-f\d]{24}$/i.test(id)) fail(`Invalid ${field}`);
  return id;
};

// Normalised city/state/area key used by search.
// "New Delhi" and "newdelhi" must match, like in the model hook.
export const normalisePlace = (value) =>
  String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

export const toDate = (value, field) => {
  if (!value) fail(`${field} is required`);
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) fail(`${field} must be a valid date`);
  return date;
};

export const startOfDay = (date) => {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
};
