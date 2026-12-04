// ------------------------------------------------------------
//  authController.js - accounts and sessions
// ------------------------------------------------------------
//    signup / login / logout
//    check (who am I)
//    updateMe / updatePassword
//    forgotPassword / resetPassword
//
//  All handlers are wrapped by asyncHandler in the router, so
//  thrown AppErrors reach the central error handler.

import crypto from "node:crypto";
import { User } from "../models/userModel.js";
import config from "../config/env.js";
import { AppError } from "../utils/AppError.js";
import { storeImage } from "../utils/storage.js";
import { forgotPasswordMailGenContent, sendMail } from "../utils/mail.js";
import {
  clearTokenCookie,
  createSendToken,
  defaultAvatarUrl,
  filterObj,
} from "../utils/token.js";
import {
  requireEmail,
  requirePhone,
  requireString,
} from "../utils/validate.js";

// 1. SIGNUP
export const signup = async (req, res) => {
  const name = requireString(req.body.name, "Name", { max: 50 });
  const email = requireEmail(req.body.email);
  const phoneNumber = requirePhone(req.body.phoneNumber);
  const password = requireString(req.body.password, "Password", { max: 128 });

  if (password.length < 6) {
    throw new AppError("Password must be at least 6 characters", 400);
  }
  if (password !== req.body.passwordConfirm) {
    throw new AppError("Passwords are not the same", 400);
  }

  const existing = await User.findOne({
    $or: [{ email }, { phoneNumber }],
  }).select("email phoneNumber");

  if (existing) {
    throw new AppError(
      existing.email === email
        ? "An account with that email already exists"
        : "An account with that phone number already exists",
      409,
    );
  }

  const newUser = await User.create({
    name,
    email,
    phoneNumber,
    password,
    passwordConfirm: req.body.passwordConfirm,
    avatar: { url: defaultAvatarUrl(name) },
    // role is deliberately not taken from the request body
  });

  createSendToken(newUser, 201, res);
};

// 2. LOGIN
export const login = async (req, res) => {
  const email = requireEmail(req.body.email);
  const password = requireString(req.body.password, "Password", { max: 128 });

  const user = await User.findOne({ email }).select("+password");

  // Same message for "no such user" and "wrong password" so the
  // endpoint cannot be used to discover registered emails.
  if (!user || !(await user.correctPassword(password, user.password))) {
    throw new AppError("Incorrect email or password", 401);
  }

  createSendToken(user, 200, res);
};

// 3. LOGOUT
export const logout = (req, res) => {
  clearTokenCookie(res);
  res.status(200).json({ status: "success", message: "Logged out successfully" });
};

// 4. CHECK - who is logged in (protect already ran)
export const check = (req, res) => {
  res.status(200).json({
    status: "success",
    message: "Logged in",
    user: req.user,
  });
};

// 5. UPDATE ME
export const updateMe = async (req, res) => {
  const updates = filterObj(req.body, "name", "phoneNumber");

  if (updates.name !== undefined) {
    updates.name = requireString(updates.name, "Name", { max: 50 });
  }
  if (updates.phoneNumber !== undefined) {
    updates.phoneNumber = requirePhone(updates.phoneNumber);
    const taken = await User.findOne({
      phoneNumber: updates.phoneNumber,
      _id: { $ne: req.user._id },
    }).select("_id");
    if (taken) throw new AppError("That phone number is already in use", 409);
  }

  const hasAvatarFile = Boolean(req.file);
  const avatarDataUrl = typeof req.body.avatar === "string" ? req.body.avatar : "";
  const hasAvatarDataUrl = avatarDataUrl.startsWith("data:image/");
  const removeAvatar = req.body.removeAvatar === "true";

  if (hasAvatarFile) {
    updates.avatar = await storeImage(req.file, "avatars");
  } else if (hasAvatarDataUrl) {
    // Only the base64 payload is accepted, and it goes through the
    // same validation/storage path as a real file upload.
    const match = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(avatarDataUrl);
    if (!match) throw new AppError("Only JPEG, PNG or WebP images are allowed", 400);
    const buffer = Buffer.from(match[2], "base64");
    if (buffer.length > 5 * 1024 * 1024) {
      throw new AppError("Avatar must be 5 MB or smaller", 400);
    }
    updates.avatar = await storeImage(
      { buffer, mimetype: match[1], size: buffer.length },
      "avatars",
    );
  } else if (removeAvatar || avatarDataUrl === "") {
    updates.avatar = { url: defaultAvatarUrl(updates.name || req.user.name) };
  }

  const updatedUser = await User.findByIdAndUpdate(req.user._id, updates, {
    new: true,
    runValidators: true,
  });

  if (!updatedUser) throw new AppError("User no longer exists", 404);

  res.status(200).json({ status: "success", data: { user: updatedUser } });
};

// 6. UPDATE PASSWORD
export const updatePassword = async (req, res) => {
  const user = await User.findById(req.user._id).select("+password");
  if (!user) throw new AppError("User no longer exists", 404);

  const current = requireString(req.body.passwordCurrent, "Current password");
  const next = requireString(req.body.password, "New password", { max: 128 });

  if (!(await user.correctPassword(current, user.password))) {
    throw new AppError("Your current password is wrong", 401);
  }
  if (next.length < 6) {
    throw new AppError("New password must be at least 6 characters", 400);
  }
  if (next !== req.body.passwordConfirm) {
    throw new AppError("Passwords are not the same", 400);
  }
  if (next === current) {
    throw new AppError("New password must be different from the current one", 400);
  }

  user.password = next;
  user.passwordConfirm = req.body.passwordConfirm;
  await user.save(); // save() so the pre-save hook re-hashes

  createSendToken(user, 200, res);
};

// 7. FORGOT PASSWORD
export const forgotPassword = async (req, res) => {
  const email = requireEmail(req.body.email);
  const user = await User.findOne({ email });

  const generic = {
    status: "success",
    message: "If that email is registered, a reset link has been sent",
  };

  // No such account: still a 200, and no email.
  if (!user) return res.status(200).json(generic);

  // Mail must be configured before we create a token we cannot use.
  if (!config.smtp.host && !config.smtp.jsonTransport) {
    throw new AppError(
      "Password reset email is not configured on this server",
      503,
    );
  }

  const resetToken = user.createPasswordResetToken();
  await user.save({ validateBeforeSave: false });

  const resetUrl = `${config.originAccessUrl}/user/resetPassword/${resetToken}`;

  try {
    await sendMail({
      email: user.email,
      subject: "Reset your HomelyHub password (valid for 10 minutes)",
      mailGenContent: forgotPasswordMailGenContent(user.name, resetUrl),
    });
  } catch (error) {
    // do not leave an unusable token behind
    user.passwordResetToken = undefined;
    user.passwordResetExpires = undefined;
    await user.save({ validateBeforeSave: false });
    throw error;
  }

  return res.status(200).json(generic);
};

// 8. RESET PASSWORD
export const resetPassword = async (req, res) => {
  const rawToken = req.params.token;
  if (!rawToken || rawToken.length < 20) {
    throw new AppError("Reset token is invalid or has expired", 400);
  }

  const hashedToken = crypto.createHash("sha256").update(rawToken).digest("hex");

  const user = await User.findOne({
    passwordResetToken: hashedToken,
    passwordResetExpires: { $gt: Date.now() },
  }).select("+passwordResetToken +passwordResetExpires");

  if (!user) throw new AppError("Reset token is invalid or has expired", 400);

  const next = requireString(req.body.password, "Password", { max: 128 });
  if (next.length < 6) {
    throw new AppError("Password must be at least 6 characters", 400);
  }
  if (next !== req.body.passwordConfirm) {
    throw new AppError("Passwords are not the same", 400);
  }

  user.password = next;
  user.passwordConfirm = req.body.passwordConfirm;
  user.passwordResetToken = undefined;
  user.passwordResetExpires = undefined;
  await user.save();

  createSendToken(user, 200, res);
};

// 9. GET CURRENT USER (same as check but explicit)
export const getMe = check;
