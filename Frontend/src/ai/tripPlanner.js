import { axiosInstance, readError } from "../utils/axios";

// Trip Genie. Returns { plan, properties, perNight, stayBudgetPerNight,
// estimatedTotal, disclaimer } or throws an Error with a readable
// message the page can show.
export const getTripPlan = async (trip) => {
  try {
    const { data } = await axiosInstance.post("/v1/rent/trip", trip);
    return data.data;
  } catch (error) {
    throw new Error(readError(error, "Could not create a trip plan").message);
  }
};
