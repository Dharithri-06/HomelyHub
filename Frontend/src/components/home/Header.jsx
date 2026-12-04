import React, { useEffect, useRef, useState } from "react";
import Search from "./Search";
import { Link, useLocation, useNavigate } from "react-router-dom";
import Filter from "./Filter";
import { useDispatch, useSelector } from "react-redux";
import { logout } from "../../store/User/user-action";
import toast from "react-hot-toast";
import { resetSearch } from "../../store/Property/property-action";
import "../../css/AiTripPlanner.css";

const Header = () => {
  const { isAuthenticated, user, initialised } = useSelector((state) => state.user);
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const location = useLocation();
  const isHomePage = location.pathname === "/";
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  // close the account menu on an outside click
  useEffect(() => {
    const onClick = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  const logoutUser = async () => {
    await dispatch(logout());
    toast.success("You have been logged out");
    navigate("/");
  };

  const goHome = () => {
    dispatch(resetSearch());
    if (!isHomePage) navigate("/");
  };

  return (
    <nav className="header row sticky-top">
      <Link to="/" onClick={goHome} aria-label="HomelyHub home">
        <img src="/assets/logo.png" alt="HomelyHub" className="logo" />
      </Link>

      {isHomePage && (
        <div className="search_filter">
          <Search />
          <Filter />
          <Link to="/ai-trip-planner" className="ai-trip-link">
            <span className="material-symbols-outlined">auto_awesome</span>
            <span>Trip Genie</span>
          </Link>
        </div>
      )}

      {!isHomePage && (
        <div className="header-links">
          <Link to="/ai-trip-planner" className="header-link">
            <span className="material-symbols-outlined">auto_awesome</span>
            Trip Genie
          </Link>
          <Link to="/accomodation" className="header-link">
            <span className="material-symbols-outlined">home_work</span>
            Host a stay
          </Link>
        </div>
      )}

      {initialised && !isAuthenticated && (
        <div className="header-auth">
          <Link to="/login" className="login-tip">
            <span className="material-symbols-outlined web_logo">account_circle</span>
            <span className="login-tip-text">Login</span>
          </Link>
        </div>
      )}

      {initialised && isAuthenticated && user && (
        <div className="dropdown" ref={menuRef}>
          <button
            type="button"
            className="account-toggle"
            onClick={() => setMenuOpen((open) => !open)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
          >
            {user.avatar?.url ? (
              <img src={user.avatar.url} className="user-img" alt="Your avatar" />
            ) : (
              <span className="material-symbols-outlined web_logo">account_circle</span>
            )}
            <span className="account-name">{user.name?.split(" ")[0]}</span>
            <span className="material-symbols-outlined caret">expand_more</span>
          </button>

          {menuOpen && (
            <ul className="dropdown-menu show" role="menu">
              <li role="none">
                <Link className="dropdown-item" to="/profile" role="menuitem">
                  My account
                </Link>
              </li>
              <li role="none">
                <Link className="dropdown-item" to="/user/mybookings" role="menuitem">
                  My bookings
                </Link>
              </li>
              <li role="none">
                <Link className="dropdown-item" to="/accomodation" role="menuitem">
                  My accommodations
                </Link>
              </li>
              <li role="none">
                <button className="dropdown-item" type="button" onClick={logoutUser}>
                  Logout
                </button>
              </li>
            </ul>
          )}
        </div>
      )}
    </nav>
  );
};

export default Header;
