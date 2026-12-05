// ------------------------------------------------------------
//  Booking model
// ------------------------------------------------------------
//  A booking is only ever created by the payment controller
//  after the amount has been verified on the server. The front-
//  end can never write a price, a night count or a "paid" flag.
//
//  status:
//    pending    - order created, payment not verified yet
//    confirmed  - payment verified, stay is blocked on the calendar
//    cancelled  - cancelled by the guest or the host
//    expired    - pending order abandoned, dates released

import mongoose from "mongoose";

export const BOOKING_STATUS = ["pending", "confirmed", "cancelled", "expired"];
export const PAYMENT_STATUS = ["pending", "paid", "failed", "refunded"];

const bookingSchema = new mongoose.Schema(
  {
    property: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Property",
      required: [true, "Booking must belong to a property"],
      index: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Booking must belong to a user"],
      index: true,
    },
    price: {
      type: Number,
      required: [true, "Booking must have a price"],
      min: [0, "Price cannot be negative"],
    },
    // Price of one night at the time of booking. Kept so the
    // receipt stays correct even if the host edits the listing.
    pricePerNight: {
      type: Number,
      min: [0, "Price cannot be negative"],
    },
    nights: {
      type: Number,
      min: 1,
    },
    // legacy field name kept for existing records
    numberOfnights: { type: Number },
    fromDate: {
      type: Date,
      required: [true, "Check-in date is required"],
    },
    toDate: {
      type: Date,
      required: [true, "Check-out date is required"],
    },
    guests: {
      type: Number,
      required: [true, "Number of guests is required"],
      min: [1, "At least one guest is required"],
    },
    status: {
      type: String,
      enum: BOOKING_STATUS,
      default: "pending",
      index: true,
    },
    payment: {
      status: {
        type: String,
        enum: PAYMENT_STATUS,
        default: "pending",
      },
      provider: {
        // "simulated" = DEMO transaction: confirmed without any
        // real charge and labelled as such in the UI. Only used
        // when demo mode is on; real payments are "razorpay" and
        // always pass server-side signature verification.
        type: String,
        enum: ["razorpay", "simulated"],
        default: "simulated",
      },
      orderId: { type: String, index: true },
      paymentId: { type: String },
      signature: { type: String, select: false },
      amount: { type: Number },
      currency: { type: String, default: "INR" },
      paidAt: { type: Date },
      failureReason: { type: String },
    },
    // legacy boolean kept for older records
    paid: { type: Boolean, default: false },
  },
  { timestamps: true },
);

// Availability checks run on exactly these fields.
bookingSchema.index({ property: 1, fromDate: 1, toDate: 1 });
bookingSchema.index({ user: 1, createdAt: -1 });

bookingSchema.virtual("startAt").get(function () {
  return this.fromDate;
});

const Booking = mongoose.models.Booking || mongoose.model("Booking", bookingSchema);

export { Booking };
export default Booking;
