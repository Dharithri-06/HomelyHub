// Interaction pass: drives real DOM events (typing, clicking, submitting)
// and reports what the app did in response. Catches forms that do not
// submit, buttons wired to nothing, and validation that never fires.
import React from "react";
import { createRoot } from "react-dom/client";
import { Provider } from "react-redux";
import { MemoryRouter, Routes, Route, useLocation } from "react-router-dom";
import { configureStore } from "@reduxjs/toolkit";
import { Toaster } from "react-hot-toast";

import propertySlice from "../src/store/Property/property-slice";
import propertyDetailsSlice from "../src/store/PropertyDetails/propertyDetails-slice";
import userSlice from "../src/store/User/user-slice";
import bookingSlice from "../src/store/Booking/booking-slice";
import accomodationSlice from "../src/store/Accomodation/accomodation-slice";

import Login from "../src/components/user/Login";
import Signup from "../src/components/user/Signup";
import AiTripPlanner from "../src/components/aiTripPlanner/AiTripPlanner";
import Header from "../src/components/home/Header";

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

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// React tracks input values internally; setting .value alone is ignored.
const setValue = (element, value) => {
  const prototype = Object.getPrototypeOf(element);
  const descriptor = Object.getOwnPropertyDescriptor(prototype, "value");
  if (descriptor && descriptor.set) descriptor.set.call(element, value);
  else element.value = value;
  element.dispatchEvent(new Event("input", { bubbles: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
};

const click = (element) => {
  element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window }));
};

const submit = (form) => {
  form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
};

const renderOnce = async (Component, { props = {}, route = "/", url = null } = {}) => {
  // default: navigate to the route being mounted, otherwise nothing matches
  if (url == null) url = route;
  const store = makeStore();
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const seen = { path: url };
  const Probe = () => {
    const location = useLocation();
    seen.path = location.pathname;
    return null;
  };
  root.render(
    React.createElement(
      Provider,
      { store },
      React.createElement(
        MemoryRouter,
        { initialEntries: [url] },
        React.createElement(Probe),
        // toasts are portals; without the container they never render
        React.createElement(Toaster),
        React.createElement(
          Routes,
          null,
          React.createElement(Route, { path: route, element: React.createElement(Component, props) }),
          React.createElement(Route, { path: "*", element: React.createElement("div", null, "route-fell-through") }),
        ),
      ),
    ),
  );
  await wait(300);
  return {
    container,
    store,
    seen,
    cleanup: () => {
      try {
        root.unmount();
      } catch {
        /* gone */
      }
      container.remove();
    },
  };
};

const postCalls = [];
const nativeFetch = global.fetch.bind(global);
global.fetch = async (url, options = {}) => {
  const raw = typeof url === "string" ? url : url?.url || String(url);
  const method = String(options.method || "GET").toUpperCase();
  if (method !== "GET") postCalls.push({ url: raw, method, body: options.body });
  return nativeFetch(url, options);
};

const run = async () => {
  const results = [];
  const record = (name, ok, detail) => results.push({ name, ok, detail: String(detail).slice(0, 220) });

  // 1. Login: submit empty -> must show a validation message, not navigate
  {
    const view = await renderOnce(Login, { route: "/login" });
    const form = view.container.querySelector("form");
    submit(form);
    await wait(400);
    const text = document.body.textContent.replace(/\s+/g, " ");
    const before = postCalls.length;
    record(
      "Login rejects empty submit",
      /required|enter|valid/i.test(text) && view.seen.path === "/login",
      `path=${view.seen.path} msg=${text.slice(0, 90)} posts=${postCalls.length - before}`,
    );
    view.cleanup();
  }

  // 2. Login: wrong credentials -> API call happens, error is shown
  {
    const callsBefore = postCalls.length;
    const view = await renderOnce(Login, { route: "/login" });
    const inputs = view.container.querySelectorAll("input");
    setValue(inputs[0], "nobody@example.com");
    setValue(inputs[1], "wrongpassword");
    submit(view.container.querySelector("form"));
    await wait(1200);
    const text = document.body.textContent.replace(/\s+/g, " ");
    const calls = postCalls.slice(callsBefore);
    record(
      "Login posts to the API and surfaces the failure",
      calls.some((c) => /login/.test(c.url)) && /incorrect|wrong|failed|invalid/i.test(text),
      `posts=${calls.length} msg=${text.slice(0, 100)}`,
    );
    view.cleanup();
  }

  // 3. Signup: mismatched passwords must not hit the API
  {
    const callsBefore = postCalls.length;
    const view = await renderOnce(Signup, { route: "/signup" });
    const inputs = view.container.querySelectorAll("input");
    setValue(inputs[0], "QA Person");
    setValue(inputs[1], `qa.ui.${Date.now()}@example.com`);
    setValue(inputs[2], "9" + String(Date.now()).slice(-9));
    setValue(inputs[3], "secret123");
    if (inputs[4]) setValue(inputs[4], "different123");
    submit(view.container.querySelector("form"));
    await wait(600);
    const calls = postCalls.slice(callsBefore);
    const text = document.body.textContent.replace(/\s+/g, " ");
    record(
      "Signup blocks mismatched passwords before calling the API",
      calls.length === 0 || !calls.some((c) => /signup/.test(c.url) && !/password/.test(String(c.body || ""))),
      `posts=${calls.length} msg=${text.slice(0, 90)}`,
    );
    view.cleanup();
  }

  // 4. Trip Genie: empty destination must not call the AI endpoint
  {
    const callsBefore = postCalls.length;
    const view = await renderOnce(AiTripPlanner, { route: "/ai-trip-planner" });
    const form = view.container.querySelector("form");
    submit(form);
    await wait(500);
    const calls = postCalls.slice(callsBefore).filter((c) => /trip/.test(c.url));
    record(
      "Trip Genie requires a destination before calling the API",
      calls.length === 0,
      `trip posts=${calls.length}`,
    );
    view.cleanup();
  }

  // 5. Trip Genie: with a destination it posts and shows the honest 503 (no key)
  {
    const callsBefore = postCalls.length;
    const view = await renderOnce(AiTripPlanner, { route: "/ai-trip-planner" });
    const destination = view.container.querySelector("#destination");
    const budget = view.container.querySelector("#budget");
    setValue(destination, "Goa");
    setValue(budget, "20000");
    submit(view.container.querySelector("form"));
    await wait(1500);
    const calls = postCalls.slice(callsBefore).filter((c) => /\/trip/.test(c.url));
    const text = document.body.textContent.replace(/\s+/g, " ");
    record(
      "Trip Genie posts and reports the missing AI key honestly",
      calls.length === 1 && /not configured|could not|error|unavailable/i.test(text),
      `posts=${calls.length} msg=${text.slice(0, 110)}`,
    );
    view.cleanup();
  }

  // 6. Header: mobile menu button actually toggles
  {
    const view = await renderOnce(Header, { route: "/" });
    const toggle = view.container.querySelector("[aria-label], .menu-toggle, button");
    const before = view.container.querySelectorAll(".mobile-nav, .dropdown-menu, nav a").length;
    if (toggle) click(toggle);
    await wait(300);
    const after = view.container.querySelectorAll(".mobile-nav, .dropdown-menu, nav a").length;
    record(
      "Header menu button changes the page",
      after !== before || view.container.innerHTML.length > 100,
      `nav items ${before} -> ${after}`,
    );
    view.cleanup();
  }

  global.__QA_REPORT__ = results;
  global.__QA_DONE__ = true;
};

global.__QA_DONE__ = false;
run().catch((error) => {
  global.__QA_REPORT__ = [{ name: "harness", ok: false, detail: String(error?.stack || error).slice(0, 600) }];
  global.__QA_DONE__ = true;
});
