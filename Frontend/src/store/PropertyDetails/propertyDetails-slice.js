import { createSlice } from "@reduxjs/toolkit";

const propertDetailsSlice = createSlice({
  name: "propertyDetails",
  initialState: {
    propertydetails: null,
    loading: false,
    error: null,
  },
  reducers: {
    getListRequest(state) {
      state.loading = true;
      state.error = null;
      state.propertydetails = null;
    },
    getPropertyDetails(state, action) {
      state.propertydetails = action.payload;
      state.loading = false;
      state.error = null;
    },
    getErrors(state, action) {
      state.error = action.payload;
      state.loading = false;
      state.propertydetails = null;
    },
    clearPropertyDetails(state) {
      state.propertydetails = null;
      state.error = null;
      state.loading = false;
    },
  },
});

export const propertDetailsAction = propertDetailsSlice.actions;
export default propertDetailsSlice;
