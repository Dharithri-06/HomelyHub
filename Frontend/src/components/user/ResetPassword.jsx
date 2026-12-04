import React, { useState } from "react";
import "../../css/Common.css";
import { useDispatch } from "react-redux";
import { useNavigate, useParams, Link } from "react-router-dom";
import { resetPassword } from "../../store/User/user-action";
import toast from "react-hot-toast";

const ResetPassword = () => {
  const dispatch = useDispatch();
  const { token } = useParams();
  const navigate = useNavigate();

  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    if (password.length < 6) {
      toast.error("Password must be at least 6 characters");
      return;
    }
    if (password !== passwordConfirm) {
      toast.error("Passwords do not match");
      return;
    }
    setSubmitting(true);
    const result = await dispatch(resetPassword({ password, passwordConfirm }, token));
    setSubmitting(false);
    if (result.ok) {
      toast.success("Password changed - please log in");
      navigate("/login");
    } else {
      toast.error(result.message);
    }
  };

  return (
    <div className="row wrapper">
      <form className="col-11 col-md-8 col-lg-5 auth-card" onSubmit={submit}>
        <h1 className="password_title">Choose a new password</h1>
        <p className="auth-sub">Your new password must be at least 6 characters.</p>

        <div className="form-group">
          <label htmlFor="password_field">New password</label>
          <input
            type="password"
            id="password_field"
            className="form-control"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </div>

        <div className="form-group">
          <label htmlFor="confirm_password_field">Confirm new password</label>
          <input
            type="password"
            id="confirm_password_field"
            className="form-control"
            autoComplete="new-password"
            value={passwordConfirm}
            onChange={(event) => setPasswordConfirm(event.target.value)}
            required
          />
        </div>

        <button type="submit" className="btn-block py-3 password-btn" disabled={submitting}>
          {submitting ? "Saving…" : "Set new password"}
        </button>

        <p className="auth-switch">
          Remembered it? <Link to="/login">Log in</Link>
        </p>
      </form>
    </div>
  );
};

export default ResetPassword;
