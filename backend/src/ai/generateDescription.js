// ------------------------------------------------------------
//  generateDescription.js
// ------------------------------------------------------------
//  The host's own words in, a paragraph out. The prompt forbids
//  inventing anything the host did not provide, and the response
//  is validated before it is returned.

import { chatCompletion } from "./aiClient.js";

export const DESCRIPTION_SYSTEM_PROMPT = `You write property descriptions for HomelyHub, an Indian homestay marketplace.

Write ONE paragraph of 3 to 4 complete sentences using ONLY the facts in the property details you are given.

Hard rules:
- Never mention an amenity, room, view, distance, landmark, neighbourhood, transport option or discount that is not in the details.
- Never invent or round the price. Only mention the price if it is given.
- No headings, no bullet points, no labels, no emojis, no quotation marks around the whole answer.
- Do not say "the best property in the city" or make unverifiable claims.
- Do not repeat the full postal address; mention the area and city naturally.
- Warm, plain, professional English. Do not start every sentence with "This".
- Return the description text only.`;

const listAmenities = (amenities) => {
  if (!Array.isArray(amenities) || amenities.length === 0) return "None listed";
  return amenities
    .map((item) => (typeof item === "string" ? item : item?.name))
    .filter(Boolean)
    .join(", ");
};

const readAddress = (address) => {
  if (!address || typeof address !== "object") return "Not provided";
  return [address.area, address.city, address.state, address.pincode]
    .filter(Boolean)
    .join(", ");
};

// Turns the request body into a compact fact sheet. Undefined
// values are dropped so the model cannot latch onto "undefined".
export const buildPropertyFacts = (body = {}) => {
  const facts = {
    "Property name": body.propertyName || body.name,
    "Property type": body.propertyType,
    "Room type": body.roomType,
    "Maximum guests": body.maximumGuest,
    Amenities: listAmenities(body.amenities),
    "Price per night (INR)": body.price,
    Address: readAddress(body.address),
    "Host notes": body.extraInfo,
  };

  return Object.entries(facts)
    .filter(([, value]) => value !== undefined && value !== null && value !== "")
    .map(([label, value]) => `- ${label}: ${value}`)
    .join("\n");
};

// Basic sanity checks on whatever the model hands back.
export const validateDescription = (text) => {
  if (typeof text !== "string") return null;
  // models like to wrap the answer in quotes - strip them once,
  // after trimming the surrounding whitespace
  const cleaned = text
    .replace(/\r/g, "")
    .trim()
    .replace(/^["'`\s]+|["'`\s]+$/g, "")
    .trim();

  // 3-4 useful sentences are ~100+ characters; anything shorter is
  // not a usable description.
  if (cleaned.length < 100) return null;
  if (cleaned.length > 2000) return cleaned.slice(0, 2000);
  if (/^[\s#*\-•]/.test(cleaned)) return null; // headings / bullets
  return cleaned;
};

export const generateDescription = async (property) => {
  const facts = buildPropertyFacts(property);
  if (!facts) {
    const error = new Error("No property details were provided");
    error.code = "AI_BAD_INPUT";
    throw error;
  }

  const content = await chatCompletion({
    maxTokens: 500,
    messages: [
      { role: "system", content: DESCRIPTION_SYSTEM_PROMPT },
      { role: "user", content: `Property details:\n${facts}` },
    ],
  });

  const description = validateDescription(content);
  if (!description) {
    const error = new Error("The AI reply did not look like a usable description");
    error.code = "AI_BAD_OUTPUT";
    throw error;
  }
  return description;
};

export default generateDescription;
