// ------------------------------------------------------------
//  token.js - cookie handling shared by signup / login / reset
// ------------------------------------------------------------
//  The JWT itself is httpOnly: JavaScript on the page cannot read
//  it, so an XSS bug cannot steal the session. A readable copy is
//  NOT placed in localStorage.

import jwt from "jsonwebtoken";
import config from "../config/env.js";

export const COOKIE_NAME = "jwt";

const cookieOptions = () => ({
  expires: new Date(
    Date.now() + config.jwtCookieExpiresIn * 24 * 60 * 60 * 1000,
  ),
  httpOnly: true,
  sameSite: config.isProduction ? "none" : "lax",
  secure: config.isProduction,
  path: "/",
});

export const signinToken = (id) =>
  jwt.sign({ id }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });

export const createSendToken = (user, statusCode, res, extras = {}) => {
  const token = signinToken(user._id);

  res.cookie(COOKIE_NAME, token, cookieOptions());

  user.password = undefined;
  user.passwordConfirm = undefined;

  return res.status(statusCode).json({
    status: "success",
    token,
    user,
    ...extras,
  });
};

export const clearTokenCookie = (res) => {
  res.clearCookie(COOKIE_NAME, {
    ...cookieOptions(),
    expires: new Date(0),
  });
};

export const defaultAvatarUrl = (name) =>
  "https://ui-avatars.com/api/?name=" +
  encodeURIComponent(name || "User") +
  "&background=0e8b53&color=fff&size=256&bold=true";

// Keep only the fields the caller is allowed to change.
export const filterObj = (obj, ...allowedFields) => {
  const clean = {};
  Object.keys(obj || {}).forEach((key) => {
    if (allowedFields.includes(key)) clean[key] = obj[key];
  });
  return clean;
};

export { cookieOptions };
