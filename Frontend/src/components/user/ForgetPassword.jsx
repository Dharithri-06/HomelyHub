import React, { useState } from "react";
import "../../css/ForgetPassword.css";
import "../../css/Common.css";
import { useDispatch } from "react-redux";
import { forgotPassword } from "../../store/User/user-action";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";

const ForgetPassword = () => {
  const dispatch = useDispatch();
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      toast.error("Please enter a valid email address");
      return;
    }
    setSubmitting(true);
    const result = await dispatch(forgotPassword(email.trim()));
    setSubmitting(false);
    if (result.ok) {
      setSent(true);
      toast.success("Check your inbox for the reset link");
    } else {
      toast.error(result.message);
    }
  };

  return (
    <div className="row wrapper">
      <div className="col-11 col-md-8 col-lg-5 auth-card">
        {sent ? (
          <>
            <h1 className="password_title">Check your email</h1>
            <p className="auth-sub">
              If <strong>{email}</strong> belongs to a HomelyHub account, a reset
              link is on its way. The link works once and expires in 10 minutes.
            </p>
            <Link to="/login" className="btn-primary">
              Back to login
            </Link>
          </>
        ) : (
          <form onSubmit={submit}>
            <h1 className="password_title">Forgot password</h1>
            <p className="auth-sub">
              Enter the email you signed up with and we will send you a reset link.
            </p>
            <div className="form-group">
              <label htmlFor="email_field">Email</label>
              <input
                type="email"
                id="email_field"
                className="form-control"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </div>
            <button
              id="forgot_password_button"
              type="submit"
              className="btn-block py-3 password-btn"
              disabled={submitting}
            >
              {submitting ? "Sending…" : "Send reset link"}
            </button>
            <p className="auth-switch">
              <Link to="/login">Back to login</Link>
            </p>
          </form>
        )}
      </div>
    </div>
  );
};

export default ForgetPassword;
