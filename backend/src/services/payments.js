// ------------------------------------------------------------
//  payments.js - one place that knows about money
// ------------------------------------------------------------
//  Two clearly separated modes:
//
//   1. razorpay   - real provider. Order is created here, and
//                   the callback signature is verified with the
//                   key secret on the server. Enabled as soon as
//                   RAZORPAY_KEY_ID + RAZORPAY_KEY_SECRET exist.
//
//   2. simulated  - demo mode. The "gateway" lives on this
//                   server; every payment is stored with
//                   provider: "simulated" and labelled a DEMO
//                   transaction so nobody can mistake it for a
//                   real charge. Default outside production; in
//                   production it requires the explicit
//                   ALLOW_SIMULATED_PAYMENTS=true opt-in (see
//                   assertConfig in config/env.js).
//
//  In both modes the amount used is the one calculated from the
//  database, never one sent by the browser.

import crypto from "node:crypto";
import Razorpay from "razorpay";
import config from "../config/env.js";
import { AppError } from "../utils/AppError.js";
import logger from "../utils/logger.js";

const gatewayAvailable = () => config.paymentsEnabled;

let client = null;
const getClient = () => {
  if (!gatewayAvailable()) {
    throw new AppError("Online payments are not configured on this server", 503);
  }
  if (!client) {
    client = new Razorpay({
      key_id: config.razorpay.keyId,
      key_secret: config.razorpay.keySecret,
    });
  }
  return client;
};

export const paymentMode = () => {
  if (gatewayAvailable()) return "razorpay";
  if (config.allowSimulatedPayments) return "simulated";
  return "unavailable";
};

export const assertPaymentsUsable = () => {
  const mode = paymentMode();
  if (mode === "unavailable") {
    throw new AppError("Online payments are not configured on this server", 503);
  }
  return mode;
};

// amount is in rupees; Razorpay works in paise.
export const createGatewayOrder = async ({ amount, receipt, notes = {} }) => {
  if (!gatewayAvailable()) {
    throw new AppError("Online payments are not configured on this server", 503);
  }
  const razorpay = getClient();
  const order = await razorpay.orders.create({
    amount: Math.round(amount * 100),
    currency: config.razorpay.currency,
    receipt: String(receipt).slice(0, 40),
    notes,
  });
  return {
    orderId: order.id,
    amount: order.amount,
    currency: order.currency,
    provider: "razorpay",
  };
};

// Timing-safe signature check - the only way a payment is
// accepted in razorpay mode.
export const verifyGatewaySignature = ({ orderId, paymentId, signature }) => {
  if (!gatewayAvailable()) {
    throw new AppError("Online payments are not configured on this server", 503);
  }
  if (!orderId || !paymentId || !signature) return false;

  const expected = crypto
    .createHmac("sha256", config.razorpay.keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");

  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(String(signature), "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
};

export const describePaymentConfig = () => ({
  mode: paymentMode(),
  keyId: gatewayAvailable() ? config.razorpay.keyId : null,
  currency: config.razorpay.currency,
});

export const logPaymentIssue = (message, meta) => logger.warn(message, meta);

export default {
  paymentMode,
  assertPaymentsUsable,
  createGatewayOrder,
  verifyGatewaySignature,
  describePaymentConfig,
};
