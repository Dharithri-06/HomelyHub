import request from "supertest";
// The setup module must be evaluated before src/app.js: it pins the
// test configuration, and app.js captures config values (rate limits,
// payment mode) at import time.
import { cleanDatabase, startTestDatabase, stopTestDatabase } from "../setup/db.js";
import buildApp from "../../src/app.js";

export const app = buildApp();

let started = false;

export const bootDatabase = async () => {
  if (started) return { available: true, reason: "already running" };
  const state = await startTestDatabase();
  started = true;
  return state;
};

export const shutdownDatabase = async () => {
  if (!started) return;
  await stopTestDatabase();
  started = false;
};

export const resetDatabase = async () => {
  await cleanDatabase();
};

// A fresh agent per user so cookies from one user never leak into
// another user's requests.
export const makeAgent = () => request.agent(app);

export const futureIso = (offsetDays) => {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  date.setHours(12, 0, 0, 0);
  return date.toISOString();
};

export const signupUser = async (agent, overrides = {}) => {
  const payload = {
    name: "Test Guest",
    email: `guest${Date.now()}${Math.round(Math.random() * 1000)}@example.com`,
    phoneNumber: `9${Math.floor(100000000 + Math.random() * 899999999)}`,
    password: "secret123",
    passwordConfirm: "secret123",
    ...overrides,
  };
  const response = await agent.post("/api/v1/rent/user/signup").send(payload);
  return { response, payload, user: response.body.user };
};

export const propertyPayload = (overrides = {}) => ({
  propertyName: "Test Sea View Cottage",
  description:
    "A calm two bedroom cottage two minutes from the beach with a shaded balcony and a fully equipped kitchen.",
  propertyType: "House",
  roomType: "Entire Home",
  extraInfo: "No smoking indoors.",
  amenities: [
    { name: "Wifi", icon: "wifi" },
    { name: "Kitchen", icon: "kitchen" },
  ],
  maximumGuest: 4,
  price: 2500,
  address: {
    area: "Anjuna",
    city: "Goa",
    state: "Goa",
    pincode: 403509,
  },
  checkInTime: "13:00",
  checkOutTime: "10:00",
  images: [{ url: "https://example.com/photo-1.jpg" }],
  ...overrides,
});

export const createProperty = async (agent, overrides = {}) => {
  const response = await agent
    .post("/api/v1/rent/listing")
    .send(propertyPayload(overrides));
  if (process.env.TRACE_HELPERS && response.status !== 201) {
    console.log("CREATE-FAIL", response.status, response.body.message);
  }
  return response;
};
