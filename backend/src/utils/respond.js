// One consistent response envelope for every endpoint:
//
//   success: { status: "success", data: {...}, ...extras }
//   failure: { status: "fail" | "error", message: "...", details? }
//
// The frontend reads `data` for every successful call, so the
// shape stays stable no matter which controller answered.

export const sendSuccess = (res, statusCode = 200, data = {}, extras = {}) =>
  res.status(statusCode).json({
    status: "success",
    data,
    ...extras,
  });

export const sendMessage = (res, statusCode, message, extras = {}) =>
  res.status(statusCode).json({
    status: statusCode < 400 ? "success" : "fail",
    message,
    ...extras,
  });

export default { sendSuccess, sendMessage };
