// ------------------------------------------------------------
//  aiController.js - the AI endpoints
// ------------------------------------------------------------
//  POST /user/generateDescription   (host, logged in)
//  POST /trip                       (public)
//  GET  /trip/status                (public, reports mode)
//
//  Every external failure is translated into a clear message
//  with a sensible status code. Missing keys are reported as
//  "not configured", not as a generic 500.

import { generateDescription } from "../ai/generateDescription.js";
import { planTrip } from "../ai/tripPlanner.js";
import { isAiConfigured } from "../ai/aiClient.js";
import { Property, placeKey } from "../models/propertyModel.js";
import { AppError } from "../utils/AppError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { requireNumber, requireString } from "../utils/validate.js";
import logger from "../utils/logger.js";

// Map low level AI failures to HTTP responses.
const translateAiError = (error) => {
  if (error instanceof AppError) return error;

  if (error.code === "AI_DISABLED") {
    return new AppError(
      "The AI assistant is not configured on this server. Add GROQ_API_KEY to enable it",
      503,
    );
  }
  if (error.code === "AI_EMPTY" || error.code === "AI_BAD_OUTPUT") {
    return new AppError("The AI reply could not be used. Please try again", 502);
  }
  if (error.code === "AI_BAD_INPUT") {
    return new AppError("Please provide the property details first", 400);
  }
  if (error.status === 401 || error.status === 403) {
    return new AppError("The AI service rejected the server credentials", 502);
  }
  if (error.status === 429) {
    return new AppError("The AI service is busy right now. Please try again in a moment", 429);
  }
  if (error.name === "APIConnectionTimeoutError" || /timeout/i.test(error.message || "")) {
    return new AppError("The AI service took too long to answer. Please try again", 504);
  }
  if (error.name === "APIConnectionError") {
    return new AppError("Could not reach the AI service. Please try again", 502);
  }
  if (/did not contain a JSON object/i.test(error.message || "")) {
    return new AppError("The AI reply was not in the expected format. Please try again", 502);
  }
  logger.error("unexpected AI failure", { message: error.message });
  return new AppError("Could not reach the AI service. Please try again", 502);
};

// 1. PROPERTY DESCRIPTION
export const writeDescription = asyncHandler(async (req, res) => {
  if (!isAiConfigured()) {
    throw new AppError(
      "AI description generation is not configured on this server",
      503,
    );
  }

  const description = await generateDescription(req.body).catch((error) => {
    throw translateAiError(error);
  });

  res.status(200).json({
    status: "success",
    data: { description },
    note: "AI generated. Review and edit it before publishing.",
  });
});

// 2. TRIP PLAN
export const createTripPlan = asyncHandler(async (req, res) => {
  const destination = requireString(req.body.destination, "Destination", { max: 80 });
  const budget = requireNumber(req.body.budget, "Budget", { min: 500, max: 5_000_000 });
  const days = requireNumber(req.body.days, "Days", { min: 1, max: 14, integer: true });
  const people = requireNumber(req.body.people, "Travellers", { min: 1, max: 20, integer: true });

  const interests = Array.isArray(req.body.interests)
    ? req.body.interests
        .filter((item) => typeof item === "string")
        .map((item) => item.trim())
        .filter(Boolean)
        .slice(0, 8)
    : [];

  if (!isAiConfigured()) {
    throw new AppError(
      "Trip Genie is not configured on this server. Add GROQ_API_KEY to enable it",
      503,
    );
  }

  const plan = await planTrip({ destination, budget, days, people, interests }).catch(
    (error) => {
      throw translateAiError(error);
    },
  );

  // Budget split: the stay is suggested at about 40% of the
  // per-night budget, so the properties we show are affordable
  // next to food and travel. This is an estimate, not a quote.
  const perNight = Math.round(budget / days);
  const stayBudgetPerNight = Math.max(1, Math.round(perNight * 0.4));

  const city = placeKey(destination);
  const properties = await Property.find({
    isActive: true,
    $or: [
      { "address.city": city },
      { "address.state": city },
      { "address.area": city },
    ],
    price: { $lte: stayBudgetPerNight },
    maximumGuest: { $gte: people },
  })
    .select("propertyName slug price maximumGuest address images propertyType roomType")
    .limit(6)
    .lean();

  res.status(200).json({
    status: "success",
    data: {
      plan,
      properties,
      perNight,
      stayBudgetPerNight,
      estimatedTotal: plan.days.length * perNight,
      disclaimer:
        "Trip Genie is an AI assistant. Places, timings and costs are suggestions, not verified live information. Always confirm before you travel.",
    },
  });
});

// 3. STATUS
export const getAiStatus = (req, res) => {
  res.status(200).json({
    status: "success",
    data: { enabled: isAiConfigured() },
  });
};
