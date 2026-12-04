import { propertDetailsAction } from "./propertyDetails-slice";
import { axiosInstance, readError } from "../../utils/axios";

// One property, including its blocked date ranges.
export const getPropertyDetails = (id) => async (dispatch) => {
  try {
    dispatch(propertDetailsAction.getListRequest());
    const { data } = await axiosInstance.get(`/v1/rent/listing/${id}`);
    dispatch(propertDetailsAction.getPropertyDetails(data.data));
    return { ok: true, property: data.data };
  } catch (error) {
    const { message } = readError(error, "Could not load this property");
    dispatch(propertDetailsAction.getErrors(message));
    return { ok: false, message };
  }
};

// Re-read availability after a booking so the calendar is fresh.
export const refreshAvailability = (id) => async () => {
  try {
    const { data } = await axiosInstance.get(`/v1/rent/listing/${id}/availability`);
    return { ok: true, availability: data.data };
  } catch (error) {
    return { ok: false, ...readError(error) };
  }
};
