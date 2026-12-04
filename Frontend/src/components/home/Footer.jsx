import React from "react";
import { Link } from "react-router-dom";
import "../../css/Home.css";

const Footer = () => (
  <footer className="site-footer">
    <div className="footer-inner">
      <div className="footer-brand">
        <img src="/assets/logo.png" alt="HomelyHub" className="footer-logo" />
        <p>Handpicked homestays across India, booked directly with your host.</p>
      </div>

      <nav className="footer-links" aria-label="Footer">
        <Link to="/">Explore stays</Link>
        <Link to="/ai-trip-planner">Trip Genie</Link>
        <Link to="/accomodationform">List your place</Link>
        <Link to="/user/mybookings">My bookings</Link>
      </nav>

      <div className="footer-meta">
        <p>© {new Date().getFullYear()} HomelyHub</p>
        <p>India · ₹ INR</p>
      </div>
    </div>
  </footer>
);

export default Footer;
