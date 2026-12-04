import React from "react";
import "../css/Common.css";

const LoadingSpinner = ({ label = "Loading" }) => (
  <div className="route-loading" role="status" aria-live="polite">
    <span className="loader" />
    <p>{label}…</p>
  </div>
);

export default LoadingSpinner;
