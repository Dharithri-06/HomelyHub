// ------------------------------------------------------------
//  Central error handler
// ------------------------------------------------------------
// Every controller runs through asyncHandler, so all errors end
// up here. This turns Mongoose and JWT errors into the same JSON
// envelope and never leaks stack traces in production.

import multer from "multer";
import config from "../config/env.js";
import logger from "../utils/logger.js";

// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  let statusCode = err.statusCode || 500;
  let message = err.message || "Something went wrong";
  let details = err.details;

  // --- Mongo / Mongoose -------------------------------------
  if (err.name === "CastError") {
    statusCode = 400;
    message = `Invalid value for ${err.path}`;
  } else if (err.name === "ValidationError") {
    statusCode = 400;
    details = Object.values(err.errors || {}).map((e) => e.message);
    message = details[0] || "Validation failed";
  } else if (err.name === "MongoServerError" && err.code === 11000) {
    statusCode = 409;
    const field = Object.keys(err.keyPattern || err.keyValue || {})[0] || "field";
    message =
      field === "email"
        ? "An account with that email already exists"
        : field === "phoneNumber"
          ? "An account with that phone number already exists"
          : `That ${field} is already in use`;
  } else if (err.name === "MongooseError" && /buffering timed out/i.test(err.message)) {
    statusCode = 503;
    message = "Database unavailable, please try again";
  } else if (err.name === "JsonWebTokenError") {
    statusCode = 401;
    message = "Invalid session. Please log in again";
  } else if (err.name === "TokenExpiredError") {
    statusCode = 401;
    message = "Your session has expired. Please log in again";
  } else if (err.type === "entity.too.large") {
    statusCode = 413;
    message = "Request body is too large";
  } else if (err instanceof multer.MulterError) {
    statusCode = 400;
    message =
      err.code === "LIMIT_FILE_SIZE"
        ? "Each image must be 5 MB or smaller"
        : `Upload failed: ${err.message}`;
  } else if (err instanceof SyntaxError && "body" in err) {
    statusCode = 400;
    message = "Request body is not valid JSON";
  }

  const level = statusCode >= 500 ? "error" : "warn";
  logger[level]("request failed", {
    method: req.method,
    path: req.originalUrl,
    statusCode,
    message,
  });

  const body = {
    status: statusCode >= 500 ? "error" : "fail",
    message:
      statusCode >= 500 && config.isProduction
        ? "Something went wrong on our side. Please try again"
        : message,
  };
  if (details) body.details = details;
  if (!config.isProduction && statusCode >= 500) body.stack = err.stack;

  res.status(statusCode).json(body);
};

export default errorHandler;
