import { createSlice } from "@reduxjs/toolkit";

// The host's own listings ("My Accommodations") plus the create /
// edit form state.

const initialState = {
  accomodation: [],
  loading: false,
  saving: false,
  error: null,
  uploadedImages: [],
  uploading: false,
};

const accomodationSlice = createSlice({
  name: "accomodation",
  initialState,
  reducers: {
    getRequest(state) {
      state.loading = true;
      state.error = null;
    },
    getAccomodation(state, action) {
      state.accomodation = action.payload || [];
      state.loading = false;
    },
    getErrors(state, action) {
      state.error = action.payload;
      state.loading = false;
      state.saving = false;
      state.uploading = false;
    },
    saveRequest(state) {
      state.saving = true;
      state.error = null;
    },
    saveSuccess(state, action) {
      const saved = action.payload;
      const index = state.accomodation.findIndex((item) => item._id === saved._id);
      if (index === -1) state.accomodation = [saved, ...state.accomodation];
      else state.accomodation[index] = saved;
      state.saving = false;
    },
    removeSuccess(state, action) {
      state.accomodation = state.accomodation.filter(
        (item) => item._id !== action.payload,
      );
      state.saving = false;
    },
    uploadRequest(state) {
      state.uploading = true;
      state.error = null;
    },
    uploadSuccess(state, action) {
      state.uploadedImages = [...state.uploadedImages, ...action.payload];
      state.uploading = false;
    },
    uploadDone(state) {
      state.uploading = false;
    },
    setUploadedImages(state, action) {
      state.uploadedImages = action.payload;
    },
    resetForm(state) {
      state.uploadedImages = [];
      state.uploading = false;
      state.saving = false;
      state.error = null;
    },
  },
});

export const accomodationActions = accomodationSlice.actions;
export default accomodationSlice;
