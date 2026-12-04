// A single error class used across the API.
// `statusCode` is what the client will see, `details` carries
// extra field-level information that is safe to show.

export class AppError extends Error {
  constructor(message, statusCode = 500, details = undefined) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.details = details;
    this.isOperational = true;
    Error.captureStackTrace?.(this, this.constructor);
  }
}

export const badRequest = (message, details) =>
  new AppError(message, 400, details);
export const unauthorized = (message = "You are not logged in") =>
  new AppError(message, 401);
export const forbidden = (message = "You are not allowed to do this") =>
  new AppError(message, 403);
export const notFound = (message = "Resource not found") =>
  new AppError(message, 404);
export const conflict = (message, details) => new AppError(message, 409, details);
export const serviceUnavailable = (message) => new AppError(message, 503);

export default AppError;
