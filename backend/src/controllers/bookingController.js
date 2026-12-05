// ------------------------------------------------------------
//  bookingController.js - the money path
// ------------------------------------------------------------
//  POST /booking/create-order   validate stay, price it, hold dates
//  POST /booking/verify-payment verify the payment, confirm booking
//  POST /booking/:id/cancel     guest cancels, dates are released
//  GET  /booking                my bookings
//  GET  /booking/:bookingId     one booking (owner only)
//
//  Flow:
//   1. create-order
//      - property exists and is active
//      - dates valid, in the future, checkout after check-in
//      - guests within capacity
//      - dates not already taken (overlap check)
//      - price = pricePerNight (from DB) * nights   <-- server
//      - a `pending` booking is written which itself reserves
//        the dates for 15 minutes, so two people cannot order the
//        same nights at the same time
//   2. verify-payment
//      - exact amount + order id checked against the booking
//      - razorpay: HMAC signature verified
//      - simulated: internal DEMO confirmation (no money moves;
//        only reachable when demo mode is on - see config/env.js)
//      - status -> confirmed, property calendar re-synced
//      - idempotent: repeating the same call returns the same
//        booking instead of charging/booking twice

import crypto from "node:crypto";
import config from "../config/env.js";
import { Booking } from "../models/bookingModel.js";
import { Property } from "../models/propertyModel.js";
import { AppError } from "../utils/AppError.js";
import asyncHandler from "../utils/asyncHandler.js";
import {
  assertBookableProperty,
  assertGuestCapacity,
  assertPropertyAvailable,
  calculatePrice,
  nightsBetween,
  HOLD_MINUTES,
  releaseExpiredHolds,
  syncPropertyAvailability,
  validateStayDates,
} from "../services/availability.js";
import {
  assertPaymentsUsable,
  createGatewayOrder,
  paymentMode,
  verifyGatewaySignature,
} from "../services/payments.js";
import { requireId, requireNumber } from "../utils/validate.js";
import { bookingConfirmationMailGenContent, sendMailSafely } from "../utils/mail.js";
import { User } from "../models/userModel.js";
import logger from "../utils/logger.js";

// Confirmed bookings that clash with these dates, excluding mine.
const conflictingBooking = async (propertyId, from, to, exceptId) => {
  const query = {
    property: propertyId,
    status: "confirmed",
    fromDate: { $lt: to },
    toDate: { $gt: from },
  };
  if (exceptId) query._id = { $ne: exceptId };
  return Booking.findOne(query).select("_id");
};

// 1. CREATE ORDER
export const createOrder = asyncHandler(async (req, res) => {
  const mode = assertPaymentsUsable();
  const propertyId = requireId(req.body.propertyId, "property");

  const { from, to, nights } = validateStayDates(req.body.fromDate, req.body.toDate);

  const property = await assertBookableProperty(propertyId);
  const guests = assertGuestCapacity(property, req.body.guests);

  // Abandoned checkouts must stop blocking the calendar. This runs
  // BEFORE the availability check: releasing holds afterwards let a
  // stale hold reject the next guest, and the sweep only touched this
  // property so holds on other listings were never released at all.
  await releaseExpiredHolds();

  // Another guest already owns these nights?
  await assertPropertyAvailable(property._id, from, to);

  // The price always comes from the database.
  const amount = calculatePrice(property.price, nights);

  const booking = await Booking.create({
    property: property._id,
    user: req.user._id,
    price: amount,
    pricePerNight: property.price,
    nights,
    numberOfnights: nights,
    fromDate: from,
    toDate: to,
    guests,
    status: "pending",
    paid: false,
    payment: {
      status: "pending",
      amount,
      currency: config.razorpay.currency,
      provider: mode === "razorpay" ? "razorpay" : "simulated",
    },
  });

  // Reserve the dates while the guest pays.
  await syncPropertyAvailability(property._id);

  const summary = {
    bookingId: booking._id,
    propertyId: property._id,
    propertyName: property.propertyName,
    pricePerNight: property.price,
    nights,
    guests,
    fromDate: from,
    toDate: to,
    amount,
    currency: config.razorpay.currency,
    paymentMode: mode,
    holdExpiresAt: new Date(booking.createdAt.getTime() + HOLD_MINUTES * 60 * 1000),
  };

  if (mode === "simulated") {
    // Demo mode (the default outside production; explicit
    // ALLOW_SIMULATED_PAYMENTS=true in production). The API says
    // so explicitly so the UI can label the screen as a demo
    // payment that never charges real money.
    const orderId = `order_sim_${crypto.randomBytes(8).toString("hex")}`;
    booking.payment.orderId = orderId;
    await booking.save();

    return res.status(201).json({
      status: "success",
      message:
        "Demo order created. No real money will be charged - this is a demo booking, not a financial transaction.",
      data: {
        ...summary,
        orderId,
        keyId: null,
        simulated: true,
      },
    });
  }

  let order;
  try {
    order = await createGatewayOrder({
      amount,
      receipt: `booking_${booking._id}`,
      notes: { bookingId: String(booking._id), propertyId: String(property._id) },
    });
  } catch (error) {
    // The hold is not useful without an order.
    booking.status = "expired";
    booking.payment.status = "failed";
    booking.payment.failureReason = "Could not create payment order";
    await booking.save();
    await syncPropertyAvailability(property._id);
    throw new AppError(
      error instanceof AppError
        ? error.message
        : "Payment gateway is unavailable right now. Please try again",
      502,
    );
  }

  booking.payment.orderId = order.orderId;
  await booking.save();

  return res.status(201).json({
    status: "success",
    message: "Order created",
    data: {
      ...summary,
      orderId: order.orderId,
      amountInPaise: order.amount,
      keyId: config.razorpay.keyId,
      simulated: false,
    },
  });
});

// 2. VERIFY PAYMENT
export const verifyPayment = asyncHandler(async (req, res) => {
  const bookingId = requireId(req.body.bookingId, "booking");
  const booking = await Booking.findById(bookingId);

  if (!booking) throw new AppError("Booking not found", 404);
  if (String(booking.user) !== String(req.user._id)) {
    throw new AppError("This booking does not belong to you", 403);
  }

  // Idempotent: a repeated verify returns the confirmed booking.
  if (booking.status === "confirmed" && booking.payment.status === "paid") {
    return res.status(200).json({
      status: "success",
      message: "Payment already verified",
      data: { booking },
    });
  }

  if (booking.status === "cancelled" || booking.status === "expired") {
    throw new AppError(
      "This booking hold has expired or been cancelled. Please start a new booking",
      409,
    );
  }

  const orderId = String(req.body.orderId || "");
  if (!orderId || orderId !== booking.payment.orderId) {
    throw new AppError("Payment does not match this booking", 400);
  }

  // Re-check the calendar: somebody else may have taken the dates
  // while this guest was in the payment screen.
  const conflict = await conflictingBooking(
    booking.property,
    booking.fromDate,
    booking.toDate,
    booking._id,
  );
  if (conflict) {
    booking.status = "expired";
    booking.payment.status = "failed";
    booking.payment.failureReason = "Dates were taken by another booking";
    await booking.save();
    await syncPropertyAvailability(booking.property);
    throw new AppError(
      "Those dates were just booked by someone else. You have not been charged. Please pick new dates",
      409,
    );
  }

  const mode = paymentMode();
  let paymentId;
  let provider = "razorpay";

  if (mode === "razorpay") {
    const ok = verifyGatewaySignature({
      orderId,
      paymentId: req.body.razorpayPaymentId || req.body.paymentId,
      signature: req.body.razorpaySignature || req.body.signature,
    });
    if (!ok) {
      // A failed signature means this checkout cannot succeed. Expire the
      // hold as well: leaving status "pending" keeps the dates blocked
      // (the calendar counts pending bookings) while the sweep looks only
      // for payment.status "pending", so nobody would ever release them.
      booking.payment.status = "failed";
      booking.payment.failureReason = "Signature verification failed";
      booking.status = "expired";
      await booking.save();
      await syncPropertyAvailability(booking.property);
      throw new AppError("Payment verification failed", 400);
    }
    paymentId = req.body.razorpayPaymentId || req.body.paymentId;
  } else if (mode === "simulated") {
    // Demo mode - never a real charge. In production this branch
    // is only reachable when ALLOW_SIMULATED_PAYMENTS=true was
    // explicitly set (assertConfig enforces that at boot).
    if (req.body.simulateFailure === true) {
      booking.payment.status = "failed";
      booking.payment.failureReason = "Payment was declined (demo simulation)";
      booking.status = "expired";
      await booking.save();
      await syncPropertyAvailability(booking.property);
      throw new AppError("Payment failed", 402);
    }
    paymentId = `pay_sim_${crypto.randomBytes(8).toString("hex")}`;
    provider = "simulated";
  } else {
    throw new AppError("Online payments are not configured on this server", 503);
  }

  booking.status = "confirmed";
  booking.paid = true;
  booking.payment.status = "paid";
  booking.payment.provider = provider;
  booking.payment.paymentId = paymentId;
  booking.payment.paidAt = new Date();
  booking.payment.amount = booking.price;
  await booking.save();

  await syncPropertyAvailability(booking.property);

  // Confirmation email is best-effort; a mail failure must never
  // undo a successful booking.
  const user = await User.findById(booking.user).select("name email");
  const property = await Property.findById(booking.property).select("propertyName");
  if (user && property) {
    await sendMailSafely({
      email: user.email,
      subject: "Your HomelyHub booking is confirmed",
      mailGenContent: bookingConfirmationMailGenContent(user.name, {
        bookingId: booking._id,
        propertyName: property.propertyName,
        fromDate: booking.fromDate.toDateString(),
        toDate: booking.toDate.toDateString(),
        guests: booking.guests,
        nights: booking.nights,
        price: booking.price,
      }),
    });
  }

  logger.info("booking confirmed", {
    bookingId: String(booking._id),
    provider,
    amount: booking.price,
  });

  return res.status(200).json({
    status: "success",
    message:
      provider === "simulated"
        ? "Demo payment accepted and booking confirmed - no real money was charged (demo mode)"
        : "Payment verified and booking confirmed",
    data: {
      booking,
      simulated: provider === "simulated",
    },
  });
});

// 3. CANCEL
export const cancelBooking = asyncHandler(async (req, res) => {
  const bookingId = requireId(req.params.bookingId, "booking");
  const booking = await Booking.findById(bookingId);
  if (!booking) throw new AppError("Booking not found", 404);
  if (String(booking.user) !== String(req.user._id)) {
    throw new AppError("This booking does not belong to you", 403);
  }
  if (booking.status === "cancelled") {
    throw new AppError("This booking is already cancelled", 409);
  }
  if (booking.status === "expired") {
    throw new AppError("This booking hold already expired", 409);
  }
  if (booking.fromDate <= new Date()) {
    throw new AppError("A stay that has already started cannot be cancelled online", 409);
  }

  booking.status = "cancelled";
  booking.payment.status = booking.payment.status === "paid" ? "refunded" : "failed";
  await booking.save();
  await syncPropertyAvailability(booking.property);

  res.status(200).json({
    status: "success",
    message:
      booking.payment.status === "refunded"
        ? "Booking cancelled. Any payment made will be refunded as per policy"
        : "Booking cancelled",
    data: { booking },
  });
});

// 4. MY BOOKINGS
export const getUserBookings = asyncHandler(async (req, res) => {
  const bookings = await Booking.find({ user: req.user._id })
    .sort({ createdAt: -1 })
    .populate({
      path: "property",
      select: "propertyName images address price maximumGuest checkInTime checkOutTime slug",
    })
    .lean();

  res.status(200).json({
    status: "success",
    total: bookings.length,
    data: { bookings },
  });
});

// 5. ONE BOOKING
export const getBookingDetails = asyncHandler(async (req, res) => {
  const bookingId = requireId(req.params.bookingId, "booking");
  const booking = await Booking.findById(bookingId)
    .populate({
      path: "property",
      select: "propertyName images address price maximumGuest checkInTime checkOutTime slug",
    })
    .lean();

  if (!booking) throw new AppError("Booking not found", 404);
  if (String(booking.user) !== String(req.user._id) && req.user.role !== "admin") {
    throw new AppError("You can only view your own bookings", 403);
  }

  res.status(200).json({
    status: "success",
    data: { booking },
  });
});

// Utility used by the tests and by the admin tools.
export const bookingNights = (booking) =>
  booking.nights || nightsBetween(booking.fromDate, booking.toDate);

export { requireNumber };
