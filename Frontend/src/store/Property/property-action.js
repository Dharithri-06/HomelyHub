import { propertyAction } from "./property-slice";
import { axiosInstance, readError } from "../../utils/axios";

// GET /listing with whatever the current search state holds.
export const getAllProperties = () => async (dispatch, getState) => {
  try {
    dispatch(propertyAction.getRequest());
    const { searchParams } = getState().properties;

    const { data } = await axiosInstance.get("/v1/rent/listing", {
      params: searchParams,
    });

    dispatch(propertyAction.getProperties(data));
    return { ok: true };
  } catch (error) {
    const { message } = readError(error, "Could not load properties");
    dispatch(propertyAction.getErrors(message));
    return { ok: false, message };
  }
};

// Replace the whole search state (search bar / filter / reset).
export const setSearchParams = (params) => async (dispatch) => {
  dispatch(propertyAction.updateSearchParams(params));
  return dispatch(getAllProperties());
};

// Change one page of results.
export const goToPage = (page) => async (dispatch, getState) => {
  const { searchParams } = getState().properties;
  dispatch(propertyAction.updateSearchParams({ ...searchParams, page }));
  return dispatch(getAllProperties());
};

// Clear every filter and reload page 1.
export const resetSearch = () => async (dispatch) => {
  dispatch(propertyAction.updateSearchParams({}));
  return dispatch(getAllProperties());
};
