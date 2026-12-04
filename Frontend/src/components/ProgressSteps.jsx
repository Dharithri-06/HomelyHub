import React from "react";
import { NavLink } from "react-router-dom";
import "../css/ProgressSteps.css";

const steps = [
  { to: "/profile", label: "My profile" },
  { to: "/user/mybookings", label: "My bookings" },
  { to: "/accomodation", label: "My accommodations" },
];

const ProgressSteps = () => (
  <nav className="checkout-progress" aria-label="Account sections">
    {steps.map((step) => (
      <NavLink
        key={step.to}
        to={step.to}
        end
        className={({ isActive }) =>
          `progress-button${isActive ? " active-button" : ""}`
        }
      >
        {step.label}
      </NavLink>
    ))}
  </nav>
);

export default ProgressSteps;
