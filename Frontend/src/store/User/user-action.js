import { userActions } from "./user-slice";
import { axiosInstance, readError } from "../../utils/axios";

// signup
export const getSignup = (user) => async (dispatch) => {
  try {
    dispatch(userActions.getSignupRequest());
    const { data } = await axiosInstance.post("/v1/rent/user/signup", user);
    dispatch(userActions.getSignupDetails(data.user));
    return { ok: true };
  } catch (error) {
    const { message } = readError(error, "Could not create your account");
    dispatch(userActions.getError(message));
    return { ok: false, message };
  }
};

// login
export const getLogin = (user) => async (dispatch) => {
  try {
    dispatch(userActions.getLoginRequest());
    const { data } = await axiosInstance.post("/v1/rent/user/login", user);
    dispatch(userActions.getLoginDetails(data.user));
    return { ok: true };
  } catch (error) {
    const { message } = readError(error, "Could not log you in");
    dispatch(userActions.getError(message));
    return { ok: false, message };
  }
};

// who is logged in (called once on app start)
export const currentUser = () => async (dispatch) => {
  try {
    dispatch(userActions.getCurrentRequest());
    const { data } = await axiosInstance.get("/v1/rent/user/me");
    dispatch(userActions.getCurrentUser(data.user));
  } catch {
    // 401 here is normal for a guest - not an error to show
    dispatch(userActions.getLogout());
  }
};

// update profile. Accepts a plain object, or FormData when a new
// avatar file is attached.
export const updateUser = (payload) => async (dispatch) => {
  try {
    dispatch(userActions.getUpdateUserRequest());
    const isForm = payload instanceof FormData;
    const { data } = await axiosInstance.patch("/v1/rent/user/updateMe", payload, {
      headers: isForm ? { "Content-Type": "multipart/form-data" } : undefined,
    });
    dispatch(userActions.getCurrentUser(data.data.user));
    return { ok: true };
  } catch (error) {
    const { message } = readError(error, "Could not update your profile");
    dispatch(userActions.getError(message));
    return { ok: false, message };
  }
};

export const forgotPassword = (email) => async (dispatch) => {
  try {
    const { data } = await axiosInstance.post("/v1/rent/user/forgotPassword", {
      email,
    });
    return { ok: true, message: data.message };
  } catch (error) {
    const { message } = readError(error, "Could not send the reset email");
    dispatch(userActions.getError(message));
    return { ok: false, message };
  }
};

export const resetPassword = (passwords, token) => async (dispatch) => {
  try {
    await axiosInstance.patch(`/v1/rent/user/resetPassword/${token}`, passwords);
    return { ok: true };
  } catch (error) {
    const { message } = readError(error, "Could not reset your password");
    dispatch(userActions.getError(message));
    return { ok: false, message };
  }
};

export const updatePassword = (passwords) => async (dispatch) => {
  try {
    dispatch(userActions.getPasswordRequest());
    await axiosInstance.patch("/v1/rent/user/updateMyPassword", passwords);
    dispatch(userActions.getPasswordSuccess(true));
    return { ok: true };
  } catch (error) {
    const { message } = readError(error, "Could not update your password");
    dispatch(userActions.getError(message));
    return { ok: false, message };
  }
};

export const logout = () => async (dispatch) => {
  try {
    await axiosInstance.get("/v1/rent/user/logout");
  } catch (error) {
    // even if the call fails, drop the local session
    console.warn(readError(error).message);
  }
  dispatch(userActions.getLogout());
};
