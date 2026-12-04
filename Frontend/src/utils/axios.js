// Central API client.
//
// baseURL: VITE_API_BASE_URL when set (deployment), otherwise the
// Vite dev proxy at /api (see vite.config.js).
// withCredentials: the JWT lives in an httpOnly cookie, so every
// request must carry it.

import axios from "axios";
import qs from "qs";

export const axiosInstance = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || "/api",
  withCredentials: true,
  timeout: 30000,
  paramsSerializer: (params) =>
    qs.stringify(params, { arrayFormat: "repeat", skipNulls: true }),
});

// Turn any axios failure into a predictable { message, status, details }
export const readError = (error, fallback = "Something went wrong") => {
  if (error?.response) {
    const data = error.response.data || {};
    return {
      status: error.response.status,
      message: data.message || data.error || fallback,
      details: data.details,
    };
  }
  if (error?.code === "ECONNABORTED") {
    return { status: 0, message: "The server took too long to respond" };
  }
  return { status: 0, message: error?.message || fallback };
};

export default axiosInstance;
