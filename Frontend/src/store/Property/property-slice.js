import { createSlice } from "@reduxjs/toolkit";

// All-listing state used by the home page.
// searchParams is the *only* source of truth for the query the
// API receives, so filters, search and pagination can never
// disagree with what is on screen.

const initialState = {
  properties: [],
  totalProperties: 0,
  totalPages: 1,
  page: 1,
  limit: 12,
  searchParams: {},
  loading: false,
  error: null,
  initialised: false,
};

const propertySlice = createSlice({
  name: "property",
  initialState,
  reducers: {
    getRequest(state) {
      state.loading = true;
      state.error = null;
    },
    getProperties(state, action) {
      state.properties = action.payload.data || [];
      state.totalProperties = action.payload.total ?? action.payload.data?.length ?? 0;
      state.totalPages = action.payload.totalPages || 1;
      state.page = action.payload.page || 1;
      state.limit = action.payload.limit || 12;
      state.loading = false;
      state.initialised = true;
      state.error = null;
    },
    updateSearchParams(state, action) {
      state.searchParams = action.payload;
      state.loading = true;
    },
    clearSearchParams(state) {
      state.searchParams = {};
    },
    getErrors(state, action) {
      state.error = action.payload;
      state.loading = false;
      state.properties = [];
      state.totalProperties = 0;
      state.totalPages = 1;
      state.initialised = true;
    },
  },
});

export const propertyAction = propertySlice.actions;
export default propertySlice;
