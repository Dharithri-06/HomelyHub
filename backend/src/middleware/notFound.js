import { AppError } from "../utils/AppError.js";

// Runs after every route; anything that did not match a route
// arrives here as a 404 in the normal response envelope.
const notFoundHandler = (req, res, next) => {
  next(new AppError(`Route ${req.method} ${req.originalUrl} not found`, 404));
};

export default notFoundHandler;
