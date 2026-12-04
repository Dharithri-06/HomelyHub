// ------------------------------------------------------------
//  availability.js - all date / price / overlap rules live here
// ------------------------------------------------------------
// Controllers stay thin and the same rules are used by the
// listing search, the booking order and the final confirmation.
//
// A stay occupies the nights [checkIn, checkOut). Two stays
// clash when checkout of one is after check-in of the other and
// check-in of one is before checkout of the other - i.e. touching
// dates (one guest leaves the morning the next arrives) is fine.

import { AppError } from "../utils/AppError.js";
import { Booking } from "../models/bookingModel.js";
import { Property } from "../models/propertyModel.js";

export const MAX_NIGHTS = 60;

export const startOfDay = (date) => {
  const d = new Date(date);
  d.setUTCHours(0, 0, 0, 0);
  return d;
};

export const todayStart = () => {
  const now = new Date();
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d;
};

export const nightsBetween = (from, to) => {
  const ms = startOfDay(to).getTime() - startOfDay(from).getTime();
  return Math.round(ms / (24 * 60 * 60 * 1000));
};

export const validateStayDates = (fromDate, toDate, { allowToday = true } = {}) => {
  const from = startOfDay(fromDate);
  const to = startOfDay(toDate);

  if (Number.isNaN(from.getTime())) {
    throw new AppError("Check-in date is not valid", 400);
  }
  if (Number.isNaN(to.getTime())) {
    throw new AppError("Check-out date is not valid", 400);
  }

  const today = todayStart();
  if (from < today) {
    throw new AppError("Check-in date cannot be in the past", 400);
  }
  if (from < today && !allowToday) {
    throw new AppError("Check-in date cannot be in the past", 400);
  }
  if (to <= from) {
    throw new AppError("Check-out date must be after the check-in date", 400);
  }

  const nights = nightsBetween(from, to);
  if (nights > MAX_NIGHTS) {
    throw new AppError(`A single stay cannot be longer than ${MAX_NIGHTS} nights`, 400);
  }

  return { from, to, nights };
};

// Pure function - also used by unit tests.
export const rangesOverlap = (aFrom, aTo, bFrom, bTo) =>
  new Date(aFrom) < new Date(bTo) && new Date(bFrom) < new Date(aTo);

export const findOverlappingBookings = async (propertyId, from, to, { ignoreStatuses = [] } = {}) => {
  const query = {
    property: propertyId,
    status: { $in: ["pending", "confirmed"].filter((s) => !ignoreStatuses.includes(s)) },
    fromDate: { $lt: to },
    toDate: { $gt: from },
  };
  return Booking.find(query).select("fromDate toDate status user").lean();
};

// How long a guest has to pay before their hold is released.
export const HOLD_MINUTES = 15;

// ------------------------------------------------------------
// Expired holds must be released before ANY availability
// decision, otherwise an abandoned checkout keeps the nights
// blocked forever: the calendar reads `pending` bookings, and
// nothing ever moves them to `expired`.
//
// This sweep is global on purpose. A hold belongs to a guest,
// not to the property the next guest happens to query, so
// scoping it by property leaves stale holds on other listings
// (and on this listing when a different user queries it).
//
// Returns the ids of the properties whose calendar changed so
// the caller can re-sync their embedded currentBookings.
export const releaseExpiredHolds = async () => {
  const cutoff = new Date(Date.now() - HOLD_MINUTES * 60 * 1000);

  // Two ways a hold can be dead, both must be released:
  //   1. the guest never paid (payment still pending) - the common case;
  //   2. payment already failed but the booking was left "pending".
  //      The calendar counts pending bookings, so such a row blocks its
  //      dates forever while case 1 alone would never select it.
  const stale = await Booking.find({
    status: "pending",
    $or: [
      { "payment.status": "pending", createdAt: { $lt: cutoff } },
      { "payment.status": "failed" },
    ],
  })
    .select("_id property")
    .lean();

  if (stale.length === 0) return [];

  // Compare-and-set, not a blind write. The update re-asserts the state
  // that was READ (still pending, still unpaid, still older than the
  // cutoff). Between the read and this write a guest can finish paying,
  // and a second instance can sweep at the same time; a filter keyed
  // only on _id would overwrite a confirmed, paid booking with
  // "expired" - destroying a paying guest's reservation.
  const result = await Booking.updateMany(
    {
      _id: { $in: stale.map((booking) => booking._id) },
      status: "pending",
      $or: [
        { "payment.status": "pending", createdAt: { $lt: cutoff } },
        { "payment.status": "failed" },
      ],
    },
    {
      // Only the booking status changes here. A payment that already
      // failed keeps its own reason (e.g. "Signature verification
      // failed"); a still-pending payment is settled in the second step
      // below, so we never overwrite a more specific explanation.
      $set: { status: "expired" },
    },
  );

  // Settle payments that were still pending: an unpaid hold that timed
  // out did fail to complete its payment.
  await Booking.updateMany(
    {
      _id: { $in: stale.map((booking) => booking._id) },
      status: "expired",
      "payment.status": "pending",
    },
    {
      $set: {
        "payment.status": "failed",
        "payment.failureReason": "Payment not completed in time",
      },
    },
  );

  if (result.modifiedCount === 0) return [];

  const changed = await Booking.find({
    _id: { $in: stale.map((booking) => booking._id) },
    status: "expired",
  })
    .select("_id property")
    .lean();

  const propertyIds = [...new Set(changed.map((booking) => String(booking.property)))];
  for (const propertyId of propertyIds) {
    await syncPropertyAvailability(propertyId);
  }
  return propertyIds;
};

export const assertPropertyAvailable = async (propertyId, from, to) => {
  const clashes = await findOverlappingBookings(propertyId, from, to);
  if (clashes.length > 0) {
    throw new AppError(
      "This property is already booked for the dates you selected. Please pick different dates",
      409,
      clashes.map((c) => ({
        fromDate: c.fromDate,
        toDate: c.toDate,
        status: c.status,
      })),
    );
  }
  return true;
};

export const assertGuestCapacity = (property, guests) => {
  const requested = Number(guests);
  if (!Number.isFinite(requested) || requested < 1) {
    throw new AppError("At least one guest is required", 400);
  }
  if (requested > property.maximumGuest) {
    throw new AppError(
      `This property allows a maximum of ${property.maximumGuest} guests`,
      400,
    );
  }
  return requested;
};

// Prices are ALWAYS computed here from the database value.
export const calculatePrice = (pricePerNight, nights) => {
  const total = Math.round(Number(pricePerNight) * Number(nights));
  if (!Number.isFinite(total) || total <= 0) {
    throw new AppError("Could not calculate the booking amount", 400);
  }
  return total;
};

export const assertBookableProperty = async (propertyId) => {
  const property = await Property.findById(propertyId);
  if (!property || property.isActive === false) {
    throw new AppError("This property does not exist or is no longer listed", 404);
  }
  return property;
};

// Days a property is unavailable, used by the detail page so the
// date picker can grey them out without exposing guest details.
export const getBlockedRanges = (property) =>
  (property.currentBookings || [])
    .filter((entry) => entry.fromDate && entry.toDate)
    .map((entry) => ({
      fromDate: entry.fromDate,
      toDate: entry.toDate,
    }));

// Re-sync the embedded availability list from the booking
// collection. Runs after a confirm/cancel so the two can never
// silently disagree.
export const syncPropertyAvailability = async (propertyId) => {
  const active = await Booking.find({
    property: propertyId,
    status: { $in: ["pending", "confirmed"] },
  })
    .select("_id user fromDate toDate")
    .lean();

  await Property.updateOne(
    { _id: propertyId },
    {
      $set: {
        currentBookings: active.map((booking) => ({
          bookingId: booking._id,
          fromDate: booking.fromDate,
          toDate: booking.toDate,
          userId: booking.user,
        })),
      },
    },
  );
};

export default {
  releaseExpiredHolds,
  validateStayDates,
  nightsBetween,
  rangesOverlap,
  assertPropertyAvailable,
  assertGuestCapacity,
  calculatePrice,
  assertBookableProperty,
  getBlockedRanges,
  syncPropertyAvailability,
};
