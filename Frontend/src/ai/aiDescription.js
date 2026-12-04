import { axiosInstance, readError } from "../utils/axios";

// AI property description. Sends only what the host typed in the
// form; the server builds the prompt and keeps the API key.
export const getAiDescription = async (values) => {
  try {
    const { data } = await axiosInstance.post("/v1/rent/user/generateDescription", {
      propertyName: values.name || values.propertyName,
      extraInfo: values.extraInfo,
      propertyType: values.propertyType,
      roomType: values.roomType,
      maximumGuest: values.maximumGuest,
      amenities: values.amenities,
      price: values.price,
      address: values.address,
    });
    return data.data.description;
  } catch (error) {
    throw new Error(readError(error, "Could not generate a description").message);
  }
};
