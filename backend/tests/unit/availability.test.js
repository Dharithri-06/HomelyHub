import test, { describe } from "node:test";
import assert from "node:assert/strict";
import "../setup/env.js";
import {
  calculatePrice,
  nightsBetween,
  rangesOverlap,
  validateStayDates,
} from "../../src/services/availability.js";
import {
  assertGuestCapacity,
} from "../../src/services/availability.js";

const iso = (offsetDays) => {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + offsetDays);
  return date.toISOString();
};

describe("stay date rules", () => {
  test("checkout after checkin is accepted and nights are counted", () => {
    const { nights } = validateStayDates(iso(1), iso(4));
    assert.equal(nights, 3);
  });

  test("a past check-in date is rejected", () => {
    assert.throws(() => validateStayDates(iso(-2), iso(2)), /cannot be in the past/i);
  });

  test("checkout on the same day is rejected", () => {
    assert.throws(() => validateStayDates(iso(2), iso(2)), /must be after/i);
  });

  test("checkout before checkin is rejected", () => {
    assert.throws(() => validateStayDates(iso(5), iso(2)), /must be after/i);
  });

  test("a stay longer than 60 nights is rejected", () => {
    assert.throws(() => validateStayDates(iso(1), iso(90)), /60 nights/i);
  });

  test("an invalid date string is rejected", () => {
    assert.throws(() => validateStayDates("not-a-date", iso(2)), /not valid/i);
  });

  test("nightsBetween ignores the time of day", () => {
    assert.equal(nightsBetween("2026-03-01T23:00:00Z", "2026-03-04T01:00:00Z"), 3);
  });
});

describe("overlap rules", () => {
  const from = "2026-05-10";
  const to = "2026-05-14";

  test("a fully overlapping stay clashes", () => {
    assert.equal(rangesOverlap(from, to, "2026-05-11", "2026-05-12"), true);
  });

  test("a stay that starts inside the range clashes", () => {
    assert.equal(rangesOverlap(from, to, "2026-05-13", "2026-05-18"), true);
  });

  test("a stay that ends inside the range clashes", () => {
    assert.equal(rangesOverlap(from, to, "2026-05-05", "2026-05-11"), true);
  });

  test("a stay that covers the whole range clashes", () => {
    assert.equal(rangesOverlap(from, to, "2026-05-01", "2026-05-30"), true);
  });

  test("touching dates do NOT clash (checkout day is free for the next guest)", () => {
    assert.equal(rangesOverlap(from, to, "2026-05-14", "2026-05-16"), false);
    assert.equal(rangesOverlap(from, to, "2026-05-08", "2026-05-10"), false);
  });

  test("a stay before or after does not clash", () => {
    assert.equal(rangesOverlap(from, to, "2026-04-01", "2026-04-05"), false);
    assert.equal(rangesOverlap(from, to, "2026-06-01", "2026-06-05"), false);
  });
});

describe("pricing", () => {
  test("total is price x nights, in whole rupees", () => {
    assert.equal(calculatePrice(2500, 3), 7500);
    assert.equal(calculatePrice(1999.5, 2), 3999);
  });

  test("a zero or negative total is refused", () => {
    assert.throws(() => calculatePrice(0, 3), /Could not calculate/i);
    assert.throws(() => calculatePrice(100, 0), /Could not calculate/i);
  });
});

describe("guest capacity", () => {
  const property = { maximumGuest: 4 };

  test("a valid number within capacity is accepted", () => {
    assert.equal(assertGuestCapacity(property, 4), 4);
  });

  test("more guests than the property allows is rejected", () => {
    assert.throws(() => assertGuestCapacity(property, 5), /maximum of 4 guests/i);
  });

  test("zero guests is rejected", () => {
    assert.throws(() => assertGuestCapacity(property, 0), /At least one guest/i);
  });
});
