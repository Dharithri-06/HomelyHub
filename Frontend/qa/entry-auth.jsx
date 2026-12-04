// Authenticated render pass: log a real user in through the API, then
// render the pages that need a session with that user's data in the store.
import React from "react";
import { createRoot } from "react-dom/client";
import { Provider } from "react-redux";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { configureStore } from "@reduxjs/toolkit";

import propertySlice from "../src/store/Property/property-slice";
import propertyDetailsSlice from "../src/store/PropertyDetails/propertyDetails-slice";
import userSlice, { userActions } from "../src/store/User/user-slice";
import bookingSlice from "../src/store/Booking/booking-slice";
import accomodationSlice from "../src/store/Accomodation/accomodation-slice";

import MyBookings from "../src/components/myBookings/MyBookings";
import BookingDetails from "../src/components/myBookings/BookingDetails";
import MyAccomodation from "../src/components/accomodation/MyAccomodation";
import Profile from "../src/components/user/Profile";
import EditProfile from "../src/components/user/EditProfile";

const makeStore = () =>
  configureStore({
    reducer: {
      properties: propertySlice.reducer,
      propertydetails: propertyDetailsSlice.reducer,
      user: userSlice.reducer,
      booking: bookingSlice.reducer,
      accomodation: accomodationSlice.reducer,
    },
  });

const timeout = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const api = "http://localhost:8080/api";

const apiFetch = async (path, options = {}) => {
  const response = await fetch(`${api}${path}`, options);
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: response.status, body: json, cookie: response.headers.get("set-cookie") || "" };
};

const run = async () => {
  const results = [];
  global.__QA_STAGE__ = "login";

  // A guest with a confirmed booking, so the booking pages have real rows.
  const stamp = Date.now();
  const email = `qa.auth.${stamp}@example.com`;
  const signup = await apiFetch("/v1/rent/user/signup", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      name: "QA Auth User",
      email,
      phoneNumber: `9${String(stamp).slice(-9)}`,
      password: "secret123",
      passwordConfirm: "secret123",
    }),
  });
  const cookie = signup.cookie.split(";")[0];
  global.__QA_COOKIE__ = cookie;
  global.__QA_SIGNUP__ = { status: signup.status, message: signup.body?.message };
  const user = signup.body?.user;

  // Book a stay so MyBookings / BookingDetails are not exercising an empty state.
  const listing = await apiFetch("/v1/rent/listing?limit=1");
  const property = listing.body?.data?.[0];
  let bookingId = "";

  if (property) {
    const day = (n) => {
      const d = new Date();
      d.setUTCDate(d.getUTCDate() + n);
      return d.toISOString().slice(0, 10);
    };
    const order = await apiFetch("/v1/rent/user/booking/create-order", {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({
        propertyId: property._id,
        fromDate: day(120),
        toDate: day(123),
        guests: 2,
      }),
    });
    if (order.body?.data) {
      const verified = await apiFetch("/v1/rent/user/booking/verify-payment", {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({
          bookingId: order.body.data.bookingId,
          orderId: order.body.data.orderId,
        }),
      });
      bookingId = verified.body?.data?.booking?._id || "";
    }
  }

  global.__QA_STAGE__ = "render-auth";

  const cases = [
    ["MyBookings(auth)", "/user/mybookings", MyBookings, {}],
    ["BookingDetails(auth)", "/user/mybookings/:bookingId", BookingDetails, {}],
    ["MyAccomodation(auth)", "/accomodation", MyAccomodation, { accomodation: [] }],
    ["Profile(auth)", "/profile", Profile, {}],
    ["EditProfile(auth)", "/editprofile", EditProfile, {}],
  ];

  for (const [name, pattern, Component, props] of cases) {
    const store = makeStore();
    store.dispatch(userActions.getCurrentUser(user));

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    const url = pattern.replace(":bookingId", bookingId || "missing");
    const entry = { name, url, rendered: 0, text: "", error: null };

    try {
      root.render(
        React.createElement(
          Provider,
          { store },
          React.createElement(
            MemoryRouter,
            { initialEntries: [url] },
            React.createElement(
              Routes,
              null,
              React.createElement(Route, {
                path: pattern,
                element: React.createElement(Component, props),
              }),
              React.createElement(Route, { path: "*", element: React.createElement("div", null, "fallback") }),
            ),
          ),
        ),
      );
      await timeout(900);
      entry.rendered = container.querySelectorAll(
        "div,section,article,form,button,input,h1,h2,h3,p,li",
      ).length;
      entry.text = (container.textContent || "").replace(/\s+/g, " ").trim().slice(0, 200);
    } catch (error) {
      entry.error = String(error?.message || error).slice(0, 300);
    } finally {
      try {
        root.unmount();
      } catch {
        /* gone */
      }
      container.remove();
    }
    results.push(entry);
  }

  global.__QA_AUTH_REPORT__ = results;
  global.__QA_DEBUG__ = {
    signup: global.__QA_SIGNUP__,
    cookieLen: (global.__QA_COOKIE__ || "").length,
    bookingId: bookingId || "(none)",
    propertyId: property?._id || "(none)",
  };
  global.__QA_DONE__ = true;
};

global.__QA_DONE__ = false;
run().catch((error) => {
  global.__QA_AUTH_REPORT__ = [
    { name: "harness", error: String(error?.stack || error).slice(0, 600) },
  ];
  global.__QA_DONE__ = true;
});
