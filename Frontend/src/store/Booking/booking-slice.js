import { createSlice } from "@reduxjs/toolkit";

const initialState = {
  bookings: [],
  bookingDetails: null,
  loading: false,
  detailsLoading: false,
  error: null,
  // the booking the guest is currently paying for
  activeBooking: null,
};

const bookingSlice = createSlice({
  name: "booking",
  initialState,
  reducers: {
    setBookingRequest(state) {
      state.loading = true;
      state.error = null;
    },
    setBookings(state, action) {
      state.bookings = action.payload || [];
      state.loading = false;
    },
    addBooking(state, action) {
      state.bookings = [action.payload, ...state.bookings];
    },
    setBookingDetailsRequest(state) {
      state.detailsLoading = true;
      state.error = null;
    },
    setBookingDetails(state, action) {
      state.bookingDetails = action.payload;
      state.detailsLoading = false;
    },
    setActiveBooking(state, action) {
      state.activeBooking = action.payload;
    },
    setBookingError(state, action) {
      state.error = action.payload;
      state.loading = false;
      state.detailsLoading = false;
    },
    clearBookingDetails(state) {
      state.bookingDetails = null;
      state.detailsLoading = false;
    },
  },
});

export const {
  setBookingRequest,
  setBookings,
  addBooking,
  setBookingDetailsRequest,
  setBookingDetails,
  setActiveBooking,
  setBookingError,
  clearBookingDetails,
} = bookingSlice.actions;

export default bookingSlice;
