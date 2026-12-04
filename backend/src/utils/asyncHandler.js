// Wraps an async route handler so a rejected promise reaches
// the central error handler instead of hanging the request.
const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

export default asyncHandler;
