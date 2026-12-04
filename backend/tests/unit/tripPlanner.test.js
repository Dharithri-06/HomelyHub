import test, { describe } from "node:test";
import assert from "node:assert/strict";
import "../setup/env.js";
import {
  normalisePlan,
  parseModelJson,
} from "../../src/ai/tripPlanner.js";
import { validateDescription } from "../../src/ai/generateDescription.js";

describe("AI JSON parsing", () => {
  test("plain JSON is parsed", () => {
    const parsed = parseModelJson('{"summary":"ok"}');
    assert.equal(parsed.summary, "ok");
  });

  test("JSON wrapped in a markdown fence is recovered", () => {
    const parsed = parseModelJson('```json\n{"summary":"ok"}\n```');
    assert.equal(parsed.summary, "ok");
  });

  test("a sentence before the JSON is tolerated", () => {
    const parsed = parseModelJson('Here is your plan: {"summary":"ok"} Enjoy!');
    assert.equal(parsed.summary, "ok");
  });

  test("trailing commas are repaired", () => {
    const parsed = parseModelJson('{"a":1,"days":[{"day":1,},],}');
    assert.equal(parsed.a, 1);
    assert.equal(parsed.days.length, 1);
  });

  test("a reply with no JSON throws", () => {
    assert.throws(() => parseModelJson("I cannot do that"), /did not contain a JSON object/i);
  });
});

describe("trip plan normalisation", () => {
  test("exactly the requested number of days is produced", () => {
    const plan = normalisePlan(
      {
        summary: "A short trip.",
        days: [{ day: 1, title: "Arrive", activities: ["Morning: beach"] }],
        tips: ["Carry cash"],
      },
      { days: 3, destination: "Goa" },
    );
    assert.equal(plan.days.length, 3);
    assert.equal(plan.days[0].activities.length, 3);
    assert.equal(plan.days[0].activities[0], "Morning: beach");
    assert.equal(plan.days[2].day, 3);
  });

  test("missing entries are filled with a neutral slot, not invented places", () => {
    const plan = normalisePlan({ days: [] }, { days: 2, destination: "Pune" });
    assert.equal(plan.days.length, 2);
    for (const day of plan.days) {
      assert.equal(day.activities.length, 3);
      assert.match(day.activities[0], /^Morning:/);
      assert.match(day.activities[1], /^Afternoon:/);
      assert.match(day.activities[2], /^Evening:/);
    }
  });

  test("time slots are ordered Morning, Afternoon, Evening", () => {
    const plan = normalisePlan(
      {
        days: [
          {
            day: 1,
            title: "Town",
            activities: ["Evening: market", "Morning: fort", "Afternoon: cafe"],
          },
        ],
      },
      { days: 1, destination: "Jaipur" },
    );
    assert.deepEqual(
      plan.days[0].activities.map((activity) => activity.split(":")[0]),
      ["Morning", "Afternoon", "Evening"],
    );
  });

  test("activities without a slot label are assigned to an open slot", () => {
    const plan = normalisePlan(
      { days: [{ day: 1, title: "x", activities: ["Visit the old fort"] }] },
      { days: 1, destination: "Jodhpur" },
    );
    assert.match(plan.days[0].activities[0], /^Morning: Visit the old fort/);
  });

  test("days above the maximum are clamped to 14", () => {
    const plan = normalisePlan({ days: [] }, { days: 30, destination: "Goa" });
    assert.equal(plan.days.length, 14);
  });
});

describe("AI description validation", () => {
  const longEnough =
    "A quiet two bedroom flat in the middle of the city with a sunny balcony and a kitchen you can actually cook in.";

  test("a normal paragraph is accepted and trimmed", () => {
    assert.equal(validateDescription(`  "${longEnough}"  `), longEnough);
  });

  test("a too short answer is rejected", () => {
    assert.equal(validateDescription("Nice place."), null);
  });

  test("a bulleted answer is rejected", () => {
    assert.equal(validateDescription(`- ${longEnough}`), null);
  });

  test("non-text is rejected", () => {
    assert.equal(validateDescription({ text: longEnough }), null);
  });
});
