import test, { describe, before, after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import "../setup/env.js";

// The signature helper reads the key secret from config at call
// time, so the env is set before importing the module under test.
process.env.RAZORPAY_KEY_ID = "rzp_test_dummy";
process.env.RAZORPAY_KEY_SECRET = "test-signing-secret";

const { verifyGatewaySignature, paymentMode } = await import(
  "../../src/services/payments.js"
);

const sign = (orderId, paymentId, secret) =>
  crypto.createHmac("sha256", secret).update(`${orderId}|${paymentId}`).digest("hex");

describe("payment signature verification", () => {
  test("a correctly signed payment is accepted", () => {
    const orderId = "order_ABC123";
    const paymentId = "pay_XYZ789";
    const signature = sign(orderId, paymentId, "test-signing-secret");
    assert.equal(verifyGatewaySignature({ orderId, paymentId, signature }), true);
  });

  test("a signature made with the wrong secret is rejected", () => {
    const signature = sign("order_1", "pay_1", "wrong-secret");
    assert.equal(
      verifyGatewaySignature({ orderId: "order_1", paymentId: "pay_1", signature }),
      false,
    );
  });

  test("a tampered order id is rejected", () => {
    const signature = sign("order_1", "pay_1", "test-signing-secret");
    assert.equal(
      verifyGatewaySignature({ orderId: "order_2", paymentId: "pay_1", signature }),
      false,
    );
  });

  test("a missing signature is rejected", () => {
    assert.equal(
      verifyGatewaySignature({ orderId: "order_1", paymentId: "pay_1" }),
      false,
    );
  });

  test("a forged signature of a different length is rejected without throwing", () => {
    assert.equal(
      verifyGatewaySignature({
        orderId: "order_1",
        paymentId: "pay_1",
        signature: "short",
      }),
      false,
    );
  });

  test("razorpay mode is reported when keys are present", () => {
    assert.equal(paymentMode(), "razorpay");
  });
});
