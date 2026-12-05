import React, { useEffect, useState } from "react";
import "../../css/Payment.css";
import "../../css/Common.css";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import toast from "react-hot-toast";
import { useDispatch, useSelector } from "react-redux";
import { verifyBookingPayment } from "../../store/Booking/booking-action";
import { formatDate, formatMoney } from "../../utils/constants";
import { openRazorpayCheckout } from "../../utils/payments";
import { ErrorState } from "../common/States";

// Payment page.
//
// Two honest modes:
//   razorpay  - launches the real Razorpay checkout and verifies
//               the signature on the server
//   simulated - demo mode (the default outside production; an
//               explicit ALLOW_SIMULATED_PAYMENTS=true on a
//               production demo deployment). The screen says so in
//               plain words, the booking is stored with provider
//               "simulated", and it is never presented as a real
//               financial transaction.
//
// The amount shown always comes from the server order, never from
// anything the browser calculated.

const Payment = () => {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const { propertyId } = useParams();
  const location = useLocation();
  const { user } = useSelector((state) => state.user);

  const order = location.state?.order;
  const [status, setStatus] = useState("idle"); // idle | working | done | failed
  const [error, setError] = useState(null);
  const [gatewayOpen, setGatewayOpen] = useState(false);

  useEffect(() => {
    if (!order) {
      // A hard refresh loses the order state - send the guest
      // back to the property to start again.
      setError(
        "Your booking session was not found. Start again from the property page - you have not been charged.",
      );
    }
  }, [order]);

  if (!order) {
    return (
      <div className="page-container">
        <ErrorState
          title="Booking session expired"
          message={
            error ||
            "We could not find an active booking. Please choose your dates again."
          }
        />
        <p className="back-link">
          <Link to={propertyId ? `/propertylist/${propertyId}` : "/"}>
            ← Back to the stay
          </Link>
        </p>
      </div>
    );
  }

  const {
    bookingId,
    propertyName,
    nights,
    guests,
    fromDate,
    toDate,
    amount,
    orderId,
    paymentMode,
    keyId,
  } = order;

  const finishBooking = async (payload) => {
    setStatus("working");
    const result = await dispatch(verifyBookingPayment(payload));
    if (!result.ok) {
      setStatus("failed");
      setError(result.message);
      toast.error(result.message);
      return;
    }
    setStatus("done");
    toast.success("Booking confirmed");
    navigate(`/user/mybookings/${result.booking._id}`, { replace: true });
  };

  const payWithGateway = async () => {
    setGatewayOpen(true);
    setError(null);
    const started = await openRazorpayCheckout({
      order: { ...order, keyId },
      user,
      onSuccess: (response) => {
        setGatewayOpen(false);
        finishBooking(response);
      },
      onFailure: (message) => {
        setGatewayOpen(false);
        setError(message);
        toast.error(message);
      },
    });
    if (!started) setGatewayOpen(false);
  };

  const paySimulated = async (succeed = true) => {
    setError(null);
    await finishBooking({
      bookingId,
      orderId,
      simulateFailure: !succeed ? true : undefined,
    });
  };

  return (
    <div className="payment-container">
      <div className="payment-header">
        <h1>Confirm your booking</h1>
        <p>{propertyName}</p>
      </div>

      <div className="payment-content">
        <div className="booking-summary-card">
          <h3>Booking details</h3>
          <div className="detail-row">
            <span>Check-in</span>
            <span>{formatDate(fromDate)}</span>
          </div>
          <div className="detail-row">
            <span>Check-out</span>
            <span>{formatDate(toDate)}</span>
          </div>
          <div className="detail-row">
            <span>Guests</span>
            <span>{guests}</span>
          </div>
          <div className="detail-row">
            <span>Nights</span>
            <span>{nights}</span>
          </div>
          <div className="detail-row">
            <span>Booking reference</span>
            <span className="mono">{String(bookingId).slice(-8).toUpperCase()}</span>
          </div>
          <div className="detail-row total-row">
            <strong>Total payable</strong>
            <strong>{formatMoney(amount)}</strong>
          </div>
          <p className="summary-note">
            This total was calculated by HomelyHub from the host&apos;s nightly price.
            {" "}Order {orderId}.
          </p>
        </div>

        {error && <div className="error-message">{error}</div>}

        {paymentMode === "simulated" && (
          <div className="simulated-banner" role="alert">
            <span className="material-symbols-outlined">science</span>
            <div>
              <strong>Demo payment mode</strong>
              <p>
                This deployment runs in demo mode, so no real money can be charged.
                Confirming below completes a <strong>demo transaction</strong> — it is
                marked as a demo booking everywhere and is never a real financial
                transaction. Use the buttons to simulate a successful or failed
                payment.
              </p>
            </div>
          </div>
        )}

        <div className="payment-action">
          {paymentMode === "razorpay" ? (
            <button
              type="button"
              onClick={payWithGateway}
              className="btn-primary book-now-btn"
              disabled={status === "working" || gatewayOpen}
            >
              {status === "working" || gatewayOpen
                ? "Waiting for the payment gateway…"
                : `Pay ${formatMoney(amount)} securely`}
            </button>
          ) : (
            <div className="simulated-actions">
              <button
                type="button"
                onClick={() => paySimulated(true)}
                className="btn-primary"
                disabled={status === "working"}
              >
                {status === "working" ? "Confirming…" : "Simulate successful payment"}
              </button>
              <button
                type="button"
                onClick={() => paySimulated(false)}
                className="btn-danger"
                disabled={status === "working"}
              >
                Simulate failed payment
              </button>
            </div>
          )}

          <Link
            to={propertyId ? `/propertylist/${propertyId}` : "/"}
            className="cancel-link"
          >
            Cancel and go back
          </Link>
        </div>

        {paymentMode === "razorpay" ? (
          <p className="security-info">
            <span className="material-symbols-outlined">lock</span>
            Card details are handled by the payment provider. HomelyHub never sees or
            stores them.
          </p>
        ) : (
          <p className="security-info">
            <span className="material-symbols-outlined">science</span>
            Demo mode: no card details are collected and no money moves. This
            booking is a demo record, not a payment.
          </p>
        )}
      </div>
    </div>
  );
};

export default Payment;
