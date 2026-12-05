// ------------------------------------------------------------
//  app.js - builds the Express app (no listening here)
// ------------------------------------------------------------
// Kept separate from index.js so tests can import the app and
// drive it with supertest without opening a port.

import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import path from "node:path";
import fs from "node:fs";
import config from "./config/env.js";
import errorHandler from "./middleware/errorHandler.js";
import notFoundHandler from "./middleware/notFound.js";
import { apiLimiter } from "./middleware/rateLimit.js";
import requireDatabase from "./middleware/requireDatabase.js";
import { router as userRouter } from "./routes/userRoutes.js";
import { propertyRouter } from "./routes/propertyRouter.js";
import { bookingRouter } from "./routes/bookingRouter.js";
import { tripRouter } from "./routes/tripRouter.js";
import { describePaymentConfig } from "./services/payments.js";
import { isAiConfigured } from "./ai/aiClient.js";
import { AppError } from "./utils/AppError.js";

const buildApp = () => {
  const app = express();

  // TRUST_PROXY (default 1): honour X-Forwarded-For from that many
  // proxies so rate limiting sees the real client IP. See docs/DEPLOYMENT.md.
  app.set("trust proxy", config.trustProxy);
  app.disable("x-powered-by");

  // ---- security headers ---------------------------------
  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    next();
  });

  // ---- CORS --------------------------------------------
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true); // curl / tests / same-origin
        if (config.corsOrigins.includes(origin)) return callback(null, true);
        // A refused origin is a client error, not a server crash:
        // a plain Error surfaced as a 500 and, outside production,
        // echoed an internal stack trace back to the caller.
        return callback(new AppError("This origin is not allowed to call the API", 403));
      },
      credentials: true,
      methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    }),
  );

  // ---- body parsing ------------------------------------
  // 12mb is enough for a base64 avatar; property photos use
  // multipart upload instead of huge JSON blobs.
  app.use(express.json({ limit: "12mb" }));
  app.use(express.urlencoded({ extended: true, limit: "12mb" }));
  app.use(cookieParser());

  const uploadsDir = path.resolve(config.uploadsDir);
  fs.mkdirSync(uploadsDir, { recursive: true });
  app.use("/uploads", express.static(fs.realpathSync(uploadsDir), { maxAge: "7d" }));

  // ---- health ------------------------------------------
  app.get("/", (req, res) => {
    res.json({ status: "success", message: "HomelyHub API is running" });
  });
  app.get("/api/health", (req, res) => {
    res.json({
      status: "success",
      data: {
        uptime: Math.round(process.uptime()),
        ai: isAiConfigured() ? "enabled" : "disabled",
        payments: describePaymentConfig().mode,
        time: new Date().toISOString(),
      },
    });
  });

  // ---- API ---------------------------------------------
  app.use("/api", apiLimiter);

  // Every route below reads or writes MongoDB, so each mount gets
  // the "database unreachable" guard. /api/health is registered above
  // it and keeps answering. Attaching the guard per mount rather than
  // to /api as a whole means an unknown path is still a 404 even while
  // the database is down.
  app.use("/api/v1/rent/user/booking", requireDatabase, bookingRouter);
  app.use("/api/v1/rent/user", requireDatabase, userRouter);
  app.use("/api/v1/rent/listing", requireDatabase, propertyRouter);
  app.use("/api/v1/rent/trip", requireDatabase, tripRouter);

  // ---- 404 + errors ------------------------------------
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
};

export default buildApp;
