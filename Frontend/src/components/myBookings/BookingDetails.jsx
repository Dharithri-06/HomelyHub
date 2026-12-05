import React, { useEffect, useState } from "react";
import "../../css/BookingDetails.css";
import "../../css/Common.css";
import PropertyImg from "../propertyListing/PropertyImg";
import { Link, useParams } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import toast from "react-hot-toast";
import { cancelBooking, fetchBookingDetails } from "../../store/Booking/booking-action";
import { ErrorState } from "../common/States";
import { formatDate, formatMoney, STATUS_LABELS } from "../../utils/constants";

const BookingDetails = () => {
  const { bookingId } = useParams();
  const dispatch = useDispatch();
  const { bookingDetails, detailsLoading, error } = useSelector(
    (state) => state.booking,
  );
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    if (bookingId) dispatch(fetchBookingDetails(bookingId));
  }, [dispatch, bookingId]);

  if (detailsLoading || (!bookingDetails && !error)) {
    return (
      <div className="page-container">
        <div className="route-loading" role="status">
          <span className="loader" />
          <p>Loading your booking…</p>
        </div>
      </div>
    );
  }

  if (error || !bookingDetails) {
    return (
      <div className="page-container">
        <ErrorState
          title="Booking not found"
          message={error || "This booking could not be loaded."}
          onRetry={() => dispatch(fetchBookingDetails(bookingId))}
        />
        <p className="back-link">
          <Link to="/user/mybookings">← Back to my bookings</Link>
        </p>
      </div>
    );
  }

  const property = bookingDetails.property || {};
  const status = bookingDetails.status || "confirmed";
  const paymentStatus = bookingDetails.payment?.status || "paid";
  const canCancel = status === "confirmed" && new Date(bookingDetails.fromDate) > new Date();

  const handleCancel = async () => {
    if (!window.confirm("Cancel this booking? This cannot be undone.")) return;
    setCancelling(true);
    const result = await dispatch(cancelBooking(bookingDetails._id));
    setCancelling(false);
    if (result.ok) {
      toast.success("Booking cancelled");
      dispatch(fetchBookingDetails(bookingId));
    } else {
      toast.error(result.message);
    }
  };

  return (
    <div className="page-container">
      <p className="back-link">
        <Link to="/user/mybookings">← My bookings</Link>
      </p>

      <div className="details-container">
        <div className="details-head">
          <div>
            <p className="details-header">
              {property.propertyName || "Property removed"}
            </p>
            <h6 className="details-location">
              <span className="material-symbols-outlined">location_on</span>
              <span className="location">
                {[property.address?.area, property.address?.city, property.address?.state, property.address?.pincode]
                  .filter(Boolean)
                  .join(", ")}
              </span>
            </h6>
          </div>
          <span className={`badge badge-${status}`}>{STATUS_LABELS[status] || status}</span>
        </div>

        <div className="details-information-container">
          <div className="details-information">
            <h5>Booking information</h5>
            <section className="booking-stay-information">
              <span className="details">
                <span className="material-symbols-outlined stay-icon">bedtime</span>
                {bookingDetails.nights || bookingDetails.numberOfnights} nights
              </span>
              <span className="details">
                <span className="material-symbols-outlined stay-icon">calendar_month</span>
                {formatDate(bookingDetails.fromDate)}
              </span>
              <span className="material-symbols-outlined stay-icon">arrow_forward</span>
              <span className="details">
                <span className="material-symbols-outlined stay-icon">calendar_month</span>
                {formatDate(bookingDetails.toDate)}
              </span>
              <span className="details">
                <span className="material-symbols-outlined stay-icon">group</span>
                {bookingDetails.guests} guests
              </span>
            </section>

            <section className="booking-facts">
              <p>
                <strong>Booking reference</strong>
                <span className="mono">{String(bookingDetails._id).slice(-8).toUpperCase()}</span>
              </p>
              <p>
                <strong>Payment</strong>
                <span>
                  {paymentStatus}
                  {bookingDetails.payment?.provider === "simulated"
                    ? " (demo transaction — no real money charged)"
                    : ""}
                </span>
              </p>
              {bookingDetails.payment?.paymentId && (
                <p>
                  <strong>Payment id</strong>
                  <span className="mono">{bookingDetails.payment.paymentId}</span>
                </p>
              )}
              <p>
                <strong>Check-in / out</strong>
                <span>
                  from {property.checkInTime || "13:00"} · by {property.checkOutTime || "10:00"}
                </span>
              </p>
            </section>
          </div>

          <div className="details-total-price-container">
            <div className="details-total-price">
              <p className="price-header">Total paid</p>
              <span className="price-in-number">{formatMoney(bookingDetails.price)}</span>
              {bookingDetails.pricePerNight && (
                <p className="price-breakdown">
                  {formatMoney(bookingDetails.pricePerNight)} ×{" "}
                  {bookingDetails.nights || bookingDetails.numberOfnights} nights
                </p>
              )}
            </div>
            {canCancel && (
              <button
                type="button"
                className="btn-danger cancel-booking"
                onClick={handleCancel}
                disabled={cancelling}
              >
                {cancelling ? "Cancelling…" : "Cancel booking"}
              </button>
            )}
            {property._id && (
              <Link to={`/propertylist/${property._id}`} className="btn-ghost view-property">
                View property
              </Link>
            )}
          </div>
        </div>

        {property.images?.length > 0 && (
          <PropertyImg images={property.images} name={property.propertyName} />
        )}
      </div>
    </div>
  );
};

export default BookingDetails;
