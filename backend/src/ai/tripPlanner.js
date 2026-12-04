// ------------------------------------------------------------
//  tripPlanner.js - Trip Genie
// ------------------------------------------------------------
//  The model returns JSON. That JSON is never trusted blindly:
//  it is parsed, repaired when possible, checked against the
//  requested number of days, and normalised before it leaves the
//  server.

import { chatCompletion } from "./aiClient.js";

export const TRIP_SYSTEM_PROMPT = `You are Trip Genie, the travel planner inside HomelyHub, an Indian homestay booking site.

Build a day-by-day plan from the trip details you are given.

Rules:
1. Return exactly one entry per day, numbered 1..N where N is the number of days requested.
2. Every day has a short title and 3 activities, each starting with "Morning: ", "Afternoon: " or "Evening: ".
3. Suggest only well-known places that really exist in that destination. If you are not sure a place exists, describe a generic activity instead ("walk around the old market area").
4. Respect the total budget. Give a rough rupee cost inside the activity text when it helps.
5. Match the activities to the interests provided.
6. Keep each activity under 140 characters. No emojis.
7. Add 3 short practical tips.
8. Reply with JSON only, in exactly this shape:
{
  "summary": "two sentences describing the trip",
  "days": [
    { "day": 1, "title": "short title", "activities": ["Morning: ...", "Afternoon: ...", "Evening: ..."] }
  ],
  "tips": ["tip", "tip", "tip"]
}`;

const SLOT_PREFIXES = ["morning", "afternoon", "evening"];

const cleanText = (value, max = 400) =>
  typeof value === "string"
    ? value.replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max)
    : "";

// Models sometimes wrap JSON in ```json fences or add a sentence
// before it. Try to recover the object instead of failing.
export const parseModelJson = (raw) => {
  if (typeof raw !== "string") throw new Error("AI response was not text");
  let text = raw.trim();

  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) text = fenced[1].trim();

  const first = text.indexOf("{");
  const last = text.lastIndexOf("}");
  if (first === -1 || last === -1 || last <= first) {
    throw new Error("AI response did not contain a JSON object");
  }
  text = text.slice(first, last + 1);

  try {
    return JSON.parse(text);
  } catch {
    // remove trailing commas, a common model mistake
    const repaired = text.replace(/,\s*([}\]])/g, "$1");
    return JSON.parse(repaired);
  }
};

// Shape the raw object into what the UI expects, dropping
// anything invalid rather than passing it through.
export const normalisePlan = (raw, { days, destination }) => {
  const requested = Math.max(1, Math.min(14, Number(days) || 1));

  const summary =
    cleanText(raw?.summary, 500) ||
    `A ${requested}-day plan for ${destination}.`;

  const rawDays = Array.isArray(raw?.days) ? raw.days : [];

  const normalisedDays = [];
  for (let index = 0; index < requested; index += 1) {
    const source = rawDays[index] || {};
    const activities = (Array.isArray(source.activities) ? source.activities : [])
      .map((activity) => cleanText(activity, 220))
      .filter(Boolean)
      .slice(0, 4);

    // Guarantee the three time slots exist, in order, without
    // inventing places: fall back to a plain instruction.
    const bySlot = SLOT_PREFIXES.map((slot) => {
      const match = activities.find((activity) =>
        activity.toLowerCase().startsWith(slot),
      );
      return match || null;
    });

    const filled = SLOT_PREFIXES.map((slot, slotIndex) => {
      if (bySlot[slotIndex]) return bySlot[slotIndex];
      const spare = activities.find(
        (activity) =>
          !SLOT_PREFIXES.some((s) => activity.toLowerCase().startsWith(s)),
      );
      if (spare) {
        const label = slot.charAt(0).toUpperCase() + slot.slice(1);
        const rebuilt = `${label}: ${spare.replace(/^[A-Za-z]+:\s*/, "")}`;
        activities.splice(activities.indexOf(spare), 1);
        return rebuilt;
      }
      const label = slot.charAt(0).toUpperCase() + slot.slice(1);
      return `${label}: Free time to explore ${destination} at your own pace.`;
    });

    normalisedDays.push({
      day: index + 1,
      title: cleanText(source.title, 120) || `Day ${index + 1} in ${destination}`,
      activities: filled,
    });
  }

  const tips = (Array.isArray(raw?.tips) ? raw.tips : [])
    .map((tip) => cleanText(tip, 240))
    .filter(Boolean)
    .slice(0, 5);

  return { summary, days: normalisedDays, tips };
};

export const planTrip = async (trip) => {
  const tripInfo = `- Destination: ${trip.destination}
- Total budget for the group: INR ${trip.budget}
- Number of days: ${trip.days}
- Number of travellers: ${trip.people}
- Interests: ${trip.interests?.length ? trip.interests.join(", ") : "general sightseeing"}`;

  const content = await chatCompletion({
    maxTokens: 2200,
    json: true,
    messages: [
      { role: "system", content: TRIP_SYSTEM_PROMPT },
      { role: "user", content: tripInfo },
    ],
  });

  const parsed = parseModelJson(content);
  return normalisePlan(parsed, trip);
};

export default planTrip;
