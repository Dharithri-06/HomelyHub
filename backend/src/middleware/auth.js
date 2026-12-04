// ------------------------------------------------------------
//  Authentication and authorisation middleware
// ------------------------------------------------------------
//  protect        -> who is calling? (sets req.user)
//  restrictTo     -> may this role do it?
//  optionalAuth   -> public routes that behave better when logged in

import jwt from "jsonwebtoken";
import config from "../config/env.js";
import { User } from "../models/userModel.js";
import { AppError } from "../utils/AppError.js";
import asyncHandler from "../utils/asyncHandler.js";

const readToken = (req) => {
  const header = req.headers.authorization;
  if (header && header.startsWith("Bearer ")) {
    const token = header.split(" ")[1];
    if (token && token !== "loggedout") return token;
  }
  const cookie = req.cookies?.jwt;
  if (cookie && cookie !== "loggedout") return cookie;
  return null;
};

const resolveUser = async (req) => {
  const token = readToken(req);
  if (!token) return null;

  const decoded = jwt.verify(token, config.jwtSecret);
  const user = await User.findById(decoded.id);
  if (!user) return null;

  // A token made before the last password change must stop working.
  if (user.changedPasswordAfter(decoded.iat)) return null;
  return user;
};

export const protect = asyncHandler(async (req, res, next) => {
  const token = readToken(req);
  if (!token) {
    throw new AppError("You are not logged in. Please log in to continue", 401);
  }

  let user;
  try {
    user = await resolveUser(req);
  } catch (error) {
    if (error.name === "JsonWebTokenError" || error.name === "TokenExpiredError") {
      throw new AppError("Your session is invalid or has expired. Please log in again", 401);
    }
    throw error;
  }

  if (!user) {
    throw new AppError("Your session is no longer valid. Please log in again", 401);
  }

  req.user = user;
  next();
});

// For public endpoints that personalise the answer when a token
// happens to be present (e.g. showing "your listing" badges).
export const optionalAuth = asyncHandler(async (req, res, next) => {
  try {
    const user = await resolveUser(req);
    if (user) req.user = user;
  } catch {
    // a bad token on a public route simply means "anonymous"
  }
  next();
});

export const restrictTo =
  (...roles) =>
  (req, res, next) => {
    if (!req.user) {
      return next(new AppError("You are not logged in", 401));
    }
    if (!roles.includes(req.user.role)) {
      return next(new AppError("You do not have permission to perform this action", 403));
    }
    return next();
  };

export default protect;
