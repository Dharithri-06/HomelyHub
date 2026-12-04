import mongoose from "mongoose";

// Answers 503 (not a hang, not a 500) when the database is not
// reachable, so the frontend can show an honest error state.
const requireDatabase = (req, res, next) => {
  if (mongoose.connection.readyState === 1) return next();
  return res.status(503).json({
    status: "fail",
    message:
      "The database is not reachable right now. Please try again in a moment",
  });
};

export default requireDatabase;
