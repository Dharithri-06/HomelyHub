import React, { useMemo, useState } from "react";
import PropTypes from "prop-types";
import { DatePicker, Space } from "antd";
import { useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import toast from "react-hot-toast";
import { createBookingOrder } from "../../store/Booking/booking-action";
import { apiDayKey, formatMoney, nightsBetween, toIsoDate } from "../../utils/constants";

const { RangePicker } = DatePicker;

// The booking widget on a property page.
// It only collects dates + guests. Price is calculated here for
// display, but the server calculates it again and that value is
// the one charged.
const PaymentForm = ({
  price,
  propertyName,
  propertyId,
  maximumGuest,
  currentBookings = [],
  blockedRanges = [],
}) => {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const { isAuthenticated, user } = useSelector((state) => state.user);
  const { loading } = useSelector((state) => state.booking);

  const [range, setRange] = useState([]);
  const [guests, setGuests] = useState(1);
  const [submitting, setSubmitting] = useState(false);

  const nights = useMemo(
    () => (range.length === 2 ? nightsBetween(range[0], range[1]) : 0),
    [range],
  );
  const estimate = nights * Number(price || 0);

  // Booked ranges arrive as "YYYY-MM-DD" strings, which JavaScript
  // parses as UTC midnight. Comparing those as Date objects and then
  // using local setters shifts the window a day early anywhere west of
  // UTC, greying out a free night and offering a booked one. Compare
  // calendar days as strings instead: the API definition of a night is
  // pure calendar arithmetic, so no timezone can destabilise it.
  const bookedDates = useMemo(() => {
    const source = blockedRanges.length > 0 ? blockedRanges : currentBookings;
    return source
      .filter((booking) => booking?.fromDate && booking?.toDate)
      .map((booking) => ({
        from: apiDayKey(booking.fromDate),
        to: apiDayKey(booking.toDate),
      }))
      .filter((booking) => booking.from && booking.to);
  }, [blockedRanges, currentBookings]);

  const isDateDisabled = (current) => {
    if (!current) return false;
    const day = current.startOf("day");
    if (day.isBefore(new Date(), "day")) return true;
    // a day is unavailable when any confirmed stay covers it
    const dayKey = day.format("YYYY-MM-DD");
    return bookedDates.some(
      (booking) => dayKey >= booking.from && dayKey < booking.to,
    );
  };

  const submit = async (event) => {
    event.preventDefault();

    if (!isAuthenticated) {
      toast.error("Please log in to book this stay");
      navigate("/login", { state: { from: `/propertylist/${propertyId}` } });
      return;
    }
    if (range.length !== 2) {
      toast.error("Please choose your check-in and check-out dates");
      return;
    }
    if (nights < 1) {
      toast.error("Check-out must be after check-in");
      return;
    }
    const guestCount = Number(guests);
    if (!Number.isInteger(guestCount) || guestCount < 1 || guestCount > maximumGuest) {
      toast.error(`This stay allows 1 to ${maximumGuest} guests`);
      return;
    }

    setSubmitting(true);
    const result = await dispatch(
      createBookingOrder({
        propertyId,
        fromDate: range[0],
        toDate: range[1],
        guests: guestCount,
      }),
    );
    setSubmitting(false);

    if (!result.ok) {
      toast.error(result.message);
      return;
    }

    navigate(`/payment/${propertyId}`, {
      state: { order: result.order, contact: { name: user?.name, phone: user?.phoneNumber } },
    });
  };

  const busy = submitting || loading;

  return (
    <div className="form-container">
      <form className="payment-form" onSubmit={submit}>
        <div className="price-pernight">
          Price: <b>{formatMoney(price)}</b>
          <span> / night</span>
        </div>

        <div className="payment-field">
          <div className="date">
            <label className="payment-labels" htmlFor="booking-dates">
              Your stay
            </label>
            <Space direction="vertical" size={12}>
              <RangePicker
                id="booking-dates"
                format="DD-MM-YYYY"
                picker="date"
                disabledDate={isDateDisabled}
                placeholder={["Check-in", "Check-out"]}
                onChange={(dates) => {
                  if (!dates || dates.length !== 2) {
                    setRange([]);
                    return;
                  }
                  setRange([toIsoDate(dates[0]), toIsoDate(dates[1])]);
                }}
              />
            </Space>
          </div>

          <div className="guest">
            <label className="payment-labels" htmlFor="guest-count">
              Guests
            </label>
            <input
              id="guest-count"
              type="number"
              className="no-of-guest"
              min="1"
              max={maximumGuest}
              value={guests}
              onChange={(event) => setGuests(event.target.value)}
            />
            <small>Maximum {maximumGuest} guests</small>
          </div>

          {nights > 0 && (
            <div className="booking-summary-lines">
              <p>
                {formatMoney(price)} × {nights} night{nights > 1 ? "s" : ""}
                <span>{formatMoney(estimate)}</span>
              </p>
              <p className="booking-total">
                Total <span>{formatMoney(estimate)}</span>
              </p>
              <small>Final amount is confirmed by the server before you pay.</small>
            </div>
          )}
        </div>

        <div className="book-place">
          {!isAuthenticated ? (
            <button
              type="button"
              className="btn-primary"
              onClick={() => navigate("/login", { state: { from: `/propertylist/${propertyId}` } })}
            >
              Log in to book
            </button>
          ) : (
            <button type="submit" className="btn-primary" disabled={busy}>
              {busy ? "Checking availability…" : `Reserve ${propertyName}`}
            </button>
          )}
        </div>
      </form>
    </div>
  );
};

PaymentForm.propTypes = {
  price: PropTypes.number,
  propertyName: PropTypes.string,
  propertyId: PropTypes.string,
  maximumGuest: PropTypes.number,
  currentBookings: PropTypes.array,
  blockedRanges: PropTypes.array,
};

export default PaymentForm;
