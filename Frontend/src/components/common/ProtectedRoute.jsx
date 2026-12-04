import React from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useSelector } from "react-redux";

// Route guard. While the initial "who am I" request is running
// we show a small placeholder instead of bouncing to /login,
// which would log the user out on every refresh.

const ProtectedRoute = ({ children }) => {
  const { isAuthenticated, initialised } = useSelector((state) => state.user);
  const location = useLocation();

  if (!initialised) {
    return (
      <div className="route-loading" role="status" aria-live="polite">
        <span className="loader" />
        <p>Checking your session…</p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  return children;
};

export default ProtectedRoute;
