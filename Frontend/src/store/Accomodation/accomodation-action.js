import { accomodationActions } from "./accomodation-slice";
import { axiosInstance, readError } from "../../utils/axios";

// The host's own listings
export const fetchMyAccomodation = () => async (dispatch) => {
  try {
    dispatch(accomodationActions.getRequest());
    const { data } = await axiosInstance.get("/v1/rent/listing/host/mine");
    dispatch(accomodationActions.getAccomodation(data.data));
    return { ok: true };
  } catch (error) {
    const info = readError(error, "Could not load your listings");
    dispatch(accomodationActions.getErrors(info.message));
    return { ok: false, ...info };
  }
};

// Create a listing. Multipart when real photos are attached (the
// server streams them through multer -> ImageKit or local disk),
// plain JSON otherwise.
export const createAccomodation = (payload, files = []) => async (dispatch) => {
  try {
    dispatch(accomodationActions.saveRequest());

    let body = payload;
    if (files.length > 0) {
      body = new FormData();
      Object.entries(payload).forEach(([key, value]) => {
        if (value === undefined || value === null) return;
        body.append(
          key,
          typeof value === "object" && key !== "images" ? JSON.stringify(value) : value,
        );
      });
      files.forEach((file) => body.append("images", file));
    }

    const { data } = await axiosInstance.post("/v1/rent/listing", body, {
      headers: files.length > 0 ? { "Content-Type": "multipart/form-data" } : undefined,
    });
    dispatch(accomodationActions.saveSuccess(data.data));
    return { ok: true, property: data.data };
  } catch (error) {
    const info = readError(error, "Could not publish your listing");
    dispatch(accomodationActions.getErrors(info.message));
    return { ok: false, ...info };
  }
};

export const updateAccomodation = (id, payload) => async (dispatch) => {
  try {
    dispatch(accomodationActions.saveRequest());
    const { data } = await axiosInstance.patch(`/v1/rent/listing/${id}`, payload);
    dispatch(accomodationActions.saveSuccess(data.data));
    return { ok: true, property: data.data };
  } catch (error) {
    const info = readError(error, "Could not update your listing");
    dispatch(accomodationActions.getErrors(info.message));
    return { ok: false, ...info };
  }
};

export const deleteAccomodation = (id) => async (dispatch) => {
  try {
    await axiosInstance.delete(`/v1/rent/listing/${id}`);
    dispatch(accomodationActions.removeSuccess(id));
    return { ok: true };
  } catch (error) {
    const info = readError(error, "Could not remove this listing");
    dispatch(accomodationActions.getErrors(info.message));
    return { ok: false, ...info };
  }
};

// Upload real image files (multipart). Falls back to the
// server's local storage when ImageKit is not configured.
export const uploadPropertyImages = (id, files) => async (dispatch) => {
  try {
    dispatch(accomodationActions.uploadRequest());
    const formData = new FormData();
    files.forEach((file) => formData.append("images", file));
    const { data } = await axiosInstance.post(
      `/v1/rent/listing/${id}/images`,
      formData,
      { headers: { "Content-Type": "multipart/form-data" } },
    );
    dispatch(accomodationActions.uploadDone());
    return { ok: true, images: data.data.images };
  } catch (error) {
    const info = readError(error, "Image upload failed");
    dispatch(accomodationActions.getErrors(info.message));
    return { ok: false, ...info };
  }
};

export const deletePropertyImage = (id, publicId) => async () => {
  try {
    const { data } = await axiosInstance.delete(
      `/v1/rent/listing/${id}/images/${encodeURIComponent(publicId)}`,
    );
    return { ok: true, images: data.data.images };
  } catch (error) {
    const info = readError(error, "Could not remove that image");
    return { ok: false, ...info };
  }
};

export const resetAccomodationForm = () => (dispatch) => {
  dispatch(accomodationActions.resetForm());
};
