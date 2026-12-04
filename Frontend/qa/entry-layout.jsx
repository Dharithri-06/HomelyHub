// Layout pass: renders every page at a phone viewport and reports any
// element wider than the screen, which is what horizontal scrolling and
// clipped content look like in practice. jsdom does not do real layout,
// so this measures the things that DO leak into the DOM: fixed pixel
// widths, inline styles, tables and images without max-width.
import React from "react";
import { createRoot } from "react-dom/client";
import { Provider } from "react-redux";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { configureStore } from "@reduxjs/toolkit";

import propertySlice from "../src/store/Property/property-slice";
import propertyDetailsSlice from "../src/store/PropertyDetails/propertyDetails-slice";
import userSlice from "../src/store/User/user-slice";
import bookingSlice from "../src/store/Booking/booking-slice";
import accomodationSlice from "../src/store/Accomodation/accomodation-slice";

import PropertyList from "../src/components/home/PropertyList";
import PropertyListing from "../src/components/propertyListing/PropertyListing";
import MyBookings from "../src/components/myBookings/MyBookings";
import Profile from "../src/components/user/Profile";
import Login from "../src/components/user/Login";
import AccomodationForm from "../src/components/accomodation/AccomodationForm";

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

const PHONE = 375;

const run = async () => {
  const results = [];
  const listing = await fetch("http://localhost:8080/api/v1/rent/listing?limit=1")
    .then((r) => r.json())
    .catch(() => null);
  const propertyId = listing?.data?.[0]?._id || "missing";

  const cases = [
    ["PropertyList", "/", PropertyList],
    ["PropertyListing", "/propertylist/:id", PropertyListing],
    ["MyBookings", "/user/mybookings", MyBookings],
    ["Profile", "/profile", Profile],
    ["Login", "/login", Login],
    ["AccomodationForm", "/accomodationform", AccomodationForm],
  ];

  for (const [name, pattern, Component] of cases) {
    const store = makeStore();
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    const url = pattern.replace(":id", propertyId);
    const entry = { name, url, offenders: [], fixed: [] };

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
              React.createElement(Route, { path: pattern, element: React.createElement(Component) }),
              React.createElement(Route, { path: "*", element: React.createElement("div", null, "fallback") }),
            ),
          ),
        ),
      );
      await timeout(1200);

      // 1. Inline width/height in px wider than the phone.
      for (const el of container.querySelectorAll("[style]")) {
        const style = el.getAttribute("style") || "";
        const match = style.match(/(?:^|;)\s*(?:min-)?width\s*:\s*(\d+)px/i);
        if (match && Number(match[1]) > PHONE) {
          entry.fixed.push(`${el.tagName.toLowerCase()} width:${match[1]}px`);
        }
      }

      // 2. width/height attributes on media wider than the phone.
      for (const el of container.querySelectorAll("img, iframe, video, table")) {
        const width = Number(el.getAttribute("width"));
        if (width > PHONE) entry.offenders.push(`${el.tagName.toLowerCase()} width=${width}`);
        if (el.tagName === "TABLE") entry.offenders.push("table (no responsive wrapper detected)");
      }

      // 3. Any horizontal scroller that should not be there.
      for (const el of container.querySelectorAll("*")) {
        const style = el.getAttribute("style") || "";
        if (/overflow-x\s*:\s*scroll/i.test(style)) {
          entry.offenders.push(`${el.className || el.tagName} overflow-x:scroll`);
        }
      }

      entry.rendered = container.querySelectorAll("div,section,article,form,button,input,h1,h2,h3,p,li").length;
    } catch (error) {
      entry.error = String(error?.message || error).slice(0, 200);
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

  global.__QA_REPORT__ = results;
  global.__QA_DONE__ = true;
};

global.__QA_DONE__ = false;
run().catch((error) => {
  global.__QA_REPORT__ = [{ name: "harness", error: String(error?.stack || error).slice(0, 500) }];
  global.__QA_DONE__ = true;
});
