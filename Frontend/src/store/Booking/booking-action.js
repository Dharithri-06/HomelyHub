import { axiosInstance, readError } from "../../utils/axios";
import {
  addBooking,
  setActiveBooking,
  setBookingDetails,
  setBookingDetailsRequest,
  setBookingError,
  setBookingRequest,
  setBookings,
} from "./booking-slice";

// My bookings
export const fetchUserBookings = () => async (dispatch) => {
  try {
    dispatch(setBookingRequest());
    const { data } = await axiosInstance.get("/v1/rent/user/booking");
    dispatch(setBookings(data.data.bookings));
    return { ok: true };
  } catch (error) {
    const info = readError(error, "Could not load your bookings");
    dispatch(setBookingError(info.message));
    return { ok: false, ...info };
  }
};

// One booking
export const fetchBookingDetails = (bookingId) => async (dispatch) => {
  try {
    dispatch(setBookingDetailsRequest());
    const { data } = await axiosInstance.get(`/v1/rent/user/booking/${bookingId}`);
    dispatch(setBookingDetails(data.data.booking));
    return { ok: true, booking: data.data.booking };
  } catch (error) {
    const info = readError(error, "Could not load this booking");
    dispatch(setBookingError(info.message));
    return { ok: false, ...info };
  }
};

// Step 1 of the money path: the server prices the stay and holds
// the dates. The browser never sends a price.
export const createBookingOrder = ({ propertyId, fromDate, toDate, guests }) =>
  async (dispatch) => {
    try {
      dispatch(setBookingRequest());
      const { data } = await axiosInstance.post("/v1/rent/user/booking/create-order", {
        propertyId,
        fromDate,
        toDate,
        guests,
      });
      dispatch(setActiveBooking(data.data));
      return { ok: true, order: data.data };
    } catch (error) {
      const info = readError(error, "Could not start this booking");
      dispatch(setBookingError(info.message));
      return { ok: false, ...info };
    }
  };

// Step 2: verify the payment. Uses the order id + signature the
// gateway produced; in simulated mode the server returns one.
export const verifyBookingPayment = (payload) => async (dispatch) => {
  try {
    dispatch(setBookingRequest());
    const { data } = await axiosInstance.post(
      "/v1/rent/user/booking/verify-payment",
      payload,
    );
    dispatch(addBooking(data.data.booking));
    dispatch(setActiveBooking(null));
    return { ok: true, booking: data.data.booking, simulated: data.data.simulated };
  } catch (error) {
    const info = readError(error, "Payment could not be verified");
    dispatch(setBookingError(info.message));
    return { ok: false, ...info };
  }
};

export const cancelBooking = (bookingId) => async (dispatch) => {
  try {
    const { data } = await axiosInstance.post(
      `/v1/rent/user/booking/${bookingId}/cancel`,
    );
    dispatch(fetchUserBookings());
    return { ok: true, booking: data.data.booking };
  } catch (error) {
    const info = readError(error, "Could not cancel this booking");
    return { ok: false, ...info };
  }
};
