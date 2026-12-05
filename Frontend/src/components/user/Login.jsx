import React, { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import "../../css/Login.css";
import "../../css/Common.css";
import toast from "react-hot-toast";
import { useDispatch, useSelector } from "react-redux";
import { getLogin } from "../../store/User/user-action";
import { userActions } from "../../store/User/user-slice";

const Login = () => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const dispatch = useDispatch();

  const { isAuthenticated, errors } = useSelector((state) => state.user);
  const redirectTo = location.state?.from || "/";

  useEffect(() => {
    if (errors) {
      toast.error(errors);
      dispatch(userActions.clearErrors());
    }
  }, [errors, dispatch]);

  useEffect(() => {
    if (isAuthenticated) {
      toast.success("Welcome back");
      navigate(redirectTo, { replace: true });
    }
  }, [isAuthenticated, navigate, redirectTo]);

  const submitHandler = async (event) => {
    event.preventDefault();
    if (!email || !password) {
      toast.error("Enter your email and password");
      return;
    }
    setSubmitting(true);
    await dispatch(getLogin({ email: email.trim(), password }));
    setSubmitting(false);
    // Server errors surface through the `errors` effect above - a
    // second toast of result.message showed the same error twice.
  };

  return (
    <div className="row wrapper">
      <form className="col-11 col-md-8 col-lg-5 auth-card" onSubmit={submitHandler}>
        <h1 className="mb-3">Login</h1>
        <p className="auth-sub">Good to see you again.</p>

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

        <div className="form-group">
          <label htmlFor="password_field">Password</label>
          <input
            type="password"
            id="password_field"
            className="form-control"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </div>

        <Link to="/user/forgotPassword" className="float-right mb-4">
          Forgot password?
        </Link>

        <button type="submit" className="loginbutton btn-block py-3" disabled={submitting}>
          {submitting ? "Signing in…" : "LOGIN"}
        </button>

        <p className="auth-switch">
          New to HomelyHub? <Link to="/signup">Create an account</Link>
        </p>
      </form>
    </div>
  );
};

export default Login;
