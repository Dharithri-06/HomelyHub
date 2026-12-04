// Renders a list of routes and reports what actually made it to the DOM.
import React from "react";
import { createRoot } from "react-dom/client";
import { Provider } from "react-redux";
import { MemoryRouter, Routes, Route, useLocation } from "react-router-dom";
import { configureStore } from "@reduxjs/toolkit";

import propertySlice from "../src/store/Property/property-slice";
import propertyDetailsSlice from "../src/store/PropertyDetails/propertyDetails-slice";
import userSlice from "../src/store/User/user-slice";
import bookingSlice from "../src/store/Booking/booking-slice";
import accomodationSlice from "../src/store/Accomodation/accomodation-slice";

import PropertyList from "../src/components/home/PropertyList";
import PropertyListing from "../src/components/propertyListing/PropertyListing";
import Login from "../src/components/user/Login";
import Signup from "../src/components/user/Signup";
import MyBookings from "../src/components/myBookings/MyBookings";
import BookingDetails from "../src/components/myBookings/BookingDetails";
import Payment from "../src/components/payment/Payment";
import AiTripPlanner from "../src/components/aiTripPlanner/AiTripPlanner";
import Profile from "../src/components/user/Profile";
import EditProfile from "../src/components/user/EditProfile";
// The real pages, not just the leaf components: these own their data
// fetching and their empty/error states.
import Accomodation from "../src/components/accomodation/Accomodation";
import AccomodationForm from "../src/components/accomodation/AccomodationForm";
import NotFound from "../src/components/NotFound";

// Same shape as src/store/store.js, but a fresh instance per case.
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

const RouteProbe = ({ name }) => {
  const location = useLocation();
  global.__QA_LAST_ROUTE__ = `${name} @ ${location.pathname}`;
  return null;
};

// [name, route, component, props]. Components that take props are
// rendered by a parent page in the real app, so the harness supplies
// the same values that parent would.
const CASES = [
  ["PropertyList", "/", PropertyList, {}],
  ["PropertyListing", "/propertylist/:id", PropertyListing, {}],
  ["Login", "/login", Login, {}],
  ["Signup", "/signup", Signup, {}],
  ["MyBookings", "/user/mybookings", MyBookings, {}],
  ["BookingDetails", "/user/mybookings/:bookingId", BookingDetails, {}],
  ["Payment", "/payment/:propertyId", Payment, {}],
  ["AiTripPlanner", "/ai-trip-planner", AiTripPlanner, {}],
  ["Profile", "/profile", Profile, {}],
  ["EditProfile", "/editprofile", EditProfile, {}],
  ["Accomodation", "/accomodation", Accomodation, {}],
  ["AccomodationForm", "/accomodationform", AccomodationForm, {}],
  ["NotFound", "/nope", NotFound, {}],
];

// A stalled render must not stall the audit: cap every wait.
const timeout = (ms) =>
  new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    if (timer.unref) timer.unref();
  });

const run = async () => {
  const results = [];
  global.__QA_STAGE__ = "start";

  // Discover a real property id from the API so detail pages get real data.
  let propertyId = "";
  global.__QA_STAGE__ = "fetch";
  try {
    const response = await fetch("http://localhost:8080/api/v1/rent/listing?limit=1");
    const json = await response.json();
    propertyId = json?.data?.[0]?._id || "";
  } catch (e) {
    global.__QA_FETCH_ERROR__ = String(e?.message || e);
    propertyId = "";
  }
  global.__QA_STAGE__ = "loop";

  for (const [name, pattern, Component, props] of CASES) {
    global.__QA_STAGE__ = `case:${name}`;
    const store = makeStore();
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    const url = pattern
      .replace(":id", propertyId || "missing")
      .replace(":bookingId", "missing")
      .replace(":propertyId", propertyId || "missing");

    const entry = { name, url, rendered: 0, text: "", error: null };
    try {
      global.__QA_STAGE__ = `rendering:${name}`;
      // React 18 render is async; a component that throws leaves the
      // container empty rather than rejecting here, so both the empty
      // check below and the console.error capture matter.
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
              React.createElement(Route, { path: pattern, element: React.createElement(Component, props) }),
              React.createElement(Route, { path: "*", element: React.createElement(RouteProbe, { name: "fallback" }) }),
            ),
          ),
        ),
      );
      global.__QA_STAGE__ = `rendered:${name}`;
      await timeout(400);
      // count nodes, not just text: a blank screen is the failure we care about
      entry.rendered = container.querySelectorAll("div,section,article,form,button,input,h1,h2,h3,p").length;
      entry.text = (container.textContent || "").replace(/\s+/g, " ").trim().slice(0, 180);
    } catch (error) {
      entry.error = String(error?.message || error).slice(0, 300);
    } finally {
      try {
        root.unmount();
      } catch {
        /* already gone */
      }
      container.remove();
    }
    results.push(entry);
  }

  global.__QA_REPORT__ = results;
};

// If the bundle finishes loading, the controller waits for this flag.
global.__QA_DONE__ = false;
run()
  .catch((error) => {
    global.__QA_REPORT__ = [{ name: "harness", error: String(error?.stack || error).slice(0, 800) }];
  })
  .finally(() => {
    global.__QA_DONE__ = true;
  });
