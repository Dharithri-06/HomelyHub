import React, { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { updatePassword } from "../../store/User/user-action";
import { userActions } from "../../store/User/user-slice";
import "../../css/Common.css";

const UpdatePassword = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [passwordCurrent, setPasswordCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const { errors, success } = useSelector((state) => state.user);

  useEffect(() => {
    if (errors) {
      toast.error(errors);
      dispatch(userActions.clearErrors());
    } else if (success) {
      toast.success("Password updated");
      dispatch(userActions.getPasswordSuccess(false));
      navigate("/profile");
    }
  }, [errors, dispatch, navigate, success]);

  const submitHandler = async (event) => {
    event.preventDefault();
    if (password.length < 6) {
      toast.error("New password must be at least 6 characters");
      return;
    }
    if (password !== passwordConfirm) {
      toast.error("Passwords do not match");
      return;
    }
    setSubmitting(true);
    await dispatch(updatePassword({ passwordCurrent, password, passwordConfirm }));
    setSubmitting(false);
    // Server errors surface through the `errors` effect above - a
    // second toast of result.message showed the same error twice.
  };

  return (
    <div className="row wrapper">
      <form className="col-11 col-md-8 col-lg-5 updateprofile" onSubmit={submitHandler}>
        <h1 className="password_title">Update password</h1>

        <div className="form-group">
          <label htmlFor="passwordCurrent_field">Current password</label>
          <input
            type="password"
            id="passwordCurrent_field"
            className="form-control"
            autoComplete="current-password"
            value={passwordCurrent}
            onChange={(event) => setPasswordCurrent(event.target.value)}
            required
          />
        </div>

        <div className="form-group">
          <label htmlFor="new_password_field">New password</label>
          <input
            type="password"
            id="new_password_field"
            className="form-control"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </div>

        <div className="form-group">
          <label htmlFor="new_password_confirm_field">Confirm new password</label>
          <input
            type="password"
            id="new_password_confirm_field"
            className="form-control"
            autoComplete="new-password"
            value={passwordConfirm}
            onChange={(event) => setPasswordConfirm(event.target.value)}
            required
          />
        </div>

        <button type="submit" className="btn-block py-3 password-btn" disabled={submitting}>
          {submitting ? "Updating…" : "Update password"}
        </button>
      </form>
    </div>
  );
};

export default UpdatePassword;
