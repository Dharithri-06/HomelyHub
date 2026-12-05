import React, { useEffect } from "react";
import "../../css/MyBookings.css";
import "../../css/Common.css";
import ProgressSteps from "../ProgressSteps";
import { Link, useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { fetchUserBookings } from "../../store/Booking/booking-action";
import { EmptyState, ErrorState, ImageWithFallback } from "../common/States";
import { formatDate, formatMoney, STATUS_LABELS } from "../../utils/constants";

const MyBookings = () => {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const { bookings, loading, error } = useSelector((state) => state.booking);
  const { initialised } = useSelector((state) => state.user);

  useEffect(() => {
    if (initialised) dispatch(fetchUserBookings());
  }, [dispatch, initialised]);

  const openBooking = (bookingId) => navigate(`/user/mybookings/${bookingId}`);

  if (loading && bookings.length === 0) {
    return (
      <div className="page-container">
        <div className="route-loading" role="status">
          <span className="loader" />
          <p>Loading your bookings…</p>
        </div>
      </div>
    );
  }

  if (error && bookings.length === 0) {
    return (
      <div className="page-container">
        <ErrorState
          title="Could not load your bookings"
          message={error}
          onRetry={() => dispatch(fetchUserBookings())}
        />
      </div>
    );
  }

  return (
    <>
      <ProgressSteps />
      <div className="page-container">
        <h1 className="page-title">My bookings</h1>
        <p className="page-subtitle">Every stay you have booked on HomelyHub.</p>

        {bookings.length === 0 ? (
          <EmptyState
            icon="luggage"
            title="Nothing booked yet"
            message="Your confirmed stays will appear here. Find a place you love and book it in a minute."
            action={
              <Link to="/" className="btn-primary">
                Explore stays
              </Link>
            }
          />
        ) : (
          <div className="wow">
            {bookings.map((booking) => {
              const property = booking.property || {};
              const status = booking.status || (booking.paid ? "confirmed" : "pending");
              const paymentStatus = booking.payment?.status || (booking.paid ? "paid" : "pending");
              return (
                <button
                  type="button"
                  className="main-container booking-card"
                  onClick={() => openBooking(booking._id)}
                  key={booking._id}
                >
                  <div className="mybookings-container row">
                    <div className="image-container col-lg-3 col-md-4 col-12">
                      <ImageWithFallback
                        className="booking-img"
                        src={property.images?.[0]?.url}
                        alt={property.propertyName || "Booked stay"}
                      />
                    </div>
                    <div className="booking-information col-lg-9 col-md-8 col-12">
                      <div className="booking-card-head">
                        <h6 className="hotel-name">
                          {property.propertyName || "Property removed"}
                        </h6>
                        <span className={`badge badge-${status}`}>
                          {STATUS_LABELS[status] || status}
                        </span>
                      </div>

                      <p className="booking-place">
                        <span className="material-symbols-outlined">location_on</span>
                        {[property.address?.area, property.address?.city, property.address?.state]
                          .filter(Boolean)
                          .join(", ") || "Location unavailable"}
                      </p>

                      <div className="stay-information">
                        <span className="info">
                          <span className="material-symbols-outlined icon">bedtime</span>
                          {booking.nights || booking.numberOfnights} nights
                        </span>
                        <span className="info">
                          <span className="material-symbols-outlined icon">calendar_month</span>
                          {formatDate(booking.fromDate)}
                        </span>
                        <span className="material-symbols-outlined icon">arrow_forward</span>
                        <span className="info">
                          <span className="material-symbols-outlined icon">calendar_month</span>
                          {formatDate(booking.toDate)}
                        </span>
                        <span className="info">
                          <span className="material-symbols-outlined icon">group</span>
                          {booking.guests} guests
                        </span>
                      </div>

                      <div className="booking-card-foot">
                        <h5 className="booking-price">
                          <span className="material-symbols-outlined">payments</span>
                          {formatMoney(booking.price)}
                        </h5>
                        <span className={`badge badge-${paymentStatus}`}>
                          Payment: {paymentStatus}
                          {booking.payment?.provider === "simulated"
                            ? " (demo — no money charged)"
                            : ""}
                        </span>
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
};

export default MyBookings;
