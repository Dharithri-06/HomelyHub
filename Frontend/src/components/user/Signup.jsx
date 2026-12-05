import React, { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Link, useNavigate } from "react-router-dom";
import "../../css/Login.css";
import "../../css/Common.css";
import { useDispatch, useSelector } from "react-redux";
import { getSignup } from "../../store/User/user-action";
import { userActions } from "../../store/User/user-slice";

const Signup = () => {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const { isAuthenticated, errors } = useSelector((state) => state.user);
  const [submitting, setSubmitting] = useState(false);

  const [user, setUser] = useState({
    name: "",
    email: "",
    password: "",
    passwordConfirm: "",
    phoneNumber: "",
  });

  const { name, email, password, passwordConfirm, phoneNumber } = user;

  useEffect(() => {
    if (errors) {
      toast.error(errors);
      dispatch(userActions.clearErrors());
    }
  }, [errors, dispatch]);

  useEffect(() => {
    if (isAuthenticated) {
      toast.success("Account created - welcome to HomelyHub");
      navigate("/");
    }
  }, [isAuthenticated, navigate]);

  const onChange = (event) => {
    setUser({ ...user, [event.target.name]: event.target.value });
  };

  const submitHandler = async (event) => {
    event.preventDefault();

    if (!name.trim() || name.trim().length < 2) {
      toast.error("Please enter your name");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      toast.error("Please enter a valid email address");
      return;
    }
    if (password.length < 6) {
      toast.error("Password must be at least 6 characters");
      return;
    }
    if (password !== passwordConfirm) {
      toast.error("Passwords do not match");
      return;
    }
    if (!/^[0-9+\-\s]{7,16}$/.test(phoneNumber)) {
      toast.error("Please enter a valid phone number");
      return;
    }

    setSubmitting(true);
    const payload = {
      name: name.trim(),
      email: email.trim().toLowerCase(),
      password,
      passwordConfirm,
      phoneNumber: phoneNumber.trim(),
    };
    await dispatch(getSignup(payload));
    setSubmitting(false);
    // Server errors surface through the `errors` effect above - a
    // second toast of result.message showed the same error twice.
  };

  return (
    <div className="row wrapper">
      <form className="col-11 col-md-8 col-lg-5 auth-card" onSubmit={submitHandler}>
        <h1 className="mb-3">Create account</h1>
        <p className="auth-sub">Book stays or host your own place.</p>

        <div className="form-group">
          <label htmlFor="name_field">Name</label>
          <input
            type="text"
            id="name_field"
            className="form-control"
            name="name"
            autoComplete="name"
            maxLength={50}
            value={name}
            onChange={onChange}
            required
          />
        </div>

        <div className="form-group">
          <label htmlFor="email_field">Email</label>
          <input
            type="email"
            id="email_field"
            className="form-control"
            name="email"
            autoComplete="email"
            value={email}
            onChange={onChange}
            required
          />
        </div>

        <div className="form-group">
          <label htmlFor="phoneNumber_field">Phone number</label>
          <input
            type="tel"
            id="phoneNumber_field"
            className="form-control"
            name="phoneNumber"
            autoComplete="tel"
            value={phoneNumber}
            onChange={onChange}
            required
          />
        </div>

        <div className="form-group">
          <label htmlFor="password_field">Password</label>
          <input
            type="password"
            id="password_field"
            className="form-control"
            name="password"
            autoComplete="new-password"
            value={password}
            onChange={onChange}
            required
          />
          <small className="form-hint">At least 6 characters</small>
        </div>

        <div className="form-group">
          <label htmlFor="passwordConfirm_field">Confirm password</label>
          <input
            type="password"
            id="passwordConfirm_field"
            className="form-control"
            name="passwordConfirm"
            autoComplete="new-password"
            value={passwordConfirm}
            onChange={onChange}
            required
          />
        </div>

        <button type="submit" className="loginbutton btn-block py-3" disabled={submitting}>
          {submitting ? "Creating account…" : "REGISTER"}
        </button>

        <p className="auth-switch">
          Already have an account? <Link to="/login">Login</Link>
        </p>
      </form>
    </div>
  );
};

export default Signup;
