import mongoose from "mongoose";
import config from "../config/env.js";
import logger from "./logger.js";

const MAX_ATTEMPTS = config.isTest ? 1 : 6;
const BASE_DELAY_MS = 1000;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Connect with a small backoff. A container can start before the
// database is reachable; retrying avoids a crash loop. If every
// attempt fails the error is re-thrown so index.js can decide
// whether to exit (production) or keep serving 503s (dev).
const connectDB = async (uri = config.mongoUri) => {
  mongoose.set("strictQuery", true);

  let lastError;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
      logger.info("MongoDB connected");
      return mongoose.connection;
    } catch (error) {
      lastError = error;
      logger.warn(`MongoDB connection attempt ${attempt} failed`, {
        message: error.message,
      });
      if (attempt < MAX_ATTEMPTS) await wait(BASE_DELAY_MS * attempt);
    }
  }

  logger.error("MongoDB connection failed", { message: lastError?.message });
  throw lastError;
};

export const isDatabaseConnected = () => mongoose.connection.readyState === 1;

export default connectDB;
