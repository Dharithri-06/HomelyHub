import { createSlice } from "@reduxjs/toolkit";

// Shared user state. `initialised` tells the UI that the "who am
// I" call has finished, so pages do not flash a logged-out header
// before the cookie check returns.

const userSlice = createSlice({
  name: "user",
  initialState: {
    isAuthenticated: false,
    initialised: false,
    loading: false,
    user: null,
    errors: null,
    success: false,
    updating: false,
  },
  reducers: {
    getSignupRequest(state) {
      state.loading = true;
      state.errors = null;
    },
    getSignupDetails(state, action) {
      state.user = action.payload;
      state.isAuthenticated = true;
      state.loading = false;
      state.initialised = true;
    },
    getLoginRequest(state) {
      state.loading = true;
      state.errors = null;
    },
    getLoginDetails(state, action) {
      state.user = action.payload;
      state.isAuthenticated = true;
      state.loading = false;
      state.initialised = true;
    },
    getError(state, action) {
      state.errors = action.payload;
      state.loading = false;
      state.updating = false;
    },
    getCurrentRequest(state) {
      state.loading = true;
    },
    getUpdateUserRequest(state) {
      state.updating = true;
      state.loading = true;
    },
    getCurrentUser(state, action) {
      state.user = action.payload;
      state.isAuthenticated = Boolean(action.payload);
      state.loading = false;
      state.updating = false;
      state.initialised = true;
    },
    getLogoutRequest(state) {
      state.loading = true;
    },
    getLogout(state) {
      state.user = null;
      state.isAuthenticated = false;
      state.loading = false;
      state.initialised = true;
      state.success = false;
    },
    getPasswordRequest(state) {
      state.loading = true;
    },
    getPasswordSuccess(state, action) {
      state.success = action.payload;
      state.loading = false;
    },
    clearErrors(state) {
      state.errors = null;
    },
    clearSuccess(state) {
      state.success = false;
    },
  },
});

export const userActions = userSlice.actions;
export default userSlice;
