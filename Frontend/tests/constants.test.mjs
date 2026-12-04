// Pure-function tests for the calendar helpers. Node's built-in runner,
// no extra dependency. The timezone is set per test on purpose: the bug
// these guard against only appears west or east of UTC.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { apiDayKey, toIsoDate } from "../src/utils/constants.js";

describe("calendar day helpers", () => {
  it("apiDayKey reads the calendar day out of an API timestamp", () => {
    // Mongo serialises a stored UTC-midnight date this way.
    assert.equal(apiDayKey("2026-12-19T00:00:00.000Z"), "2026-12-19");
    assert.equal(apiDayKey("2026-12-19"), "2026-12-19");
    assert.equal(apiDayKey(new Date("2026-12-19T00:00:00.000Z")), "2026-12-19");
    assert.equal(apiDayKey(""), "");
    assert.equal(apiDayKey(null), "");
    assert.equal(apiDayKey("not a date"), "");
  });

  it("apiDayKey is stable in every timezone", () => {
    // The whole point: a UTC timestamp must name the same calendar day
    // for a guest in New York, London, Kolkata and Auckland.
    const original = process.env.TZ;
    const seen = [];
    for (const zone of [
      "America/Los_Angeles",
      "America/New_York",
      "Europe/London",
      "Asia/Kolkata",
      "Pacific/Auckland",
    ]) {
      process.env.TZ = zone;
      seen.push([zone, apiDayKey("2026-12-19T00:00:00.000Z")]);
    }
    process.env.TZ = original;
    const wrong = seen.filter(([, day]) => day !== "2026-12-19");
    assert.deepEqual(wrong, [], `these zones shifted a day: ${JSON.stringify(wrong)}`);
  });

  it("toIsoDate converts a locally-picked day correctly", () => {
    // antd hands over local midnight; 19 Dec must stay 19 Dec even when
    // the UTC clock has already rolled to the 18th (or the 20th).
    const original = process.env.TZ;
    process.env.TZ = "America/New_York";
    const picked = new Date(2026, 11, 19, 0, 0, 0);
    assert.equal(toIsoDate(picked), "2026-12-19");
    const lateEvening = new Date(2026, 11, 19, 23, 30, 0);
    assert.equal(toIsoDate(lateEvening), "2026-12-19");
    process.env.TZ = original;
  });

  it("a night is covered by [from, to): checkout day stays bookable", () => {
    // Mirrors the API rule: touching dates are fine, so a guest can
    // arrive the morning the previous guest leaves.
    const blocked = { from: apiDayKey("2026-12-19T00:00:00.000Z"), to: apiDayKey("2026-12-22T00:00:00.000Z") };
    const covered = (day) => day >= blocked.from && day < blocked.to;
    assert.equal(covered("2026-12-18"), false);
    assert.equal(covered("2026-12-19"), true);
    assert.equal(covered("2026-12-21"), true);
    assert.equal(covered("2026-12-22"), false, "checkout day must be bookable");
  });
});
