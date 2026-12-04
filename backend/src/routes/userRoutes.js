import express from "express";
import {
  check,
  forgotPassword,
  login,
  logout,
  resetPassword,
  signup,
  updateMe,
  updatePassword,
} from "../controllers/authController.js";
import { writeDescription } from "../controllers/aiController.js";
import { protect } from "../middleware/auth.js";
import { authLimiter } from "../middleware/rateLimit.js";
import { uploadImages } from "../utils/storage.js";

const router = express.Router();

// public
router.post("/signup", authLimiter, signup);
router.post("/login", authLimiter, login);
router.get("/logout", logout);
router.post("/forgotPassword", authLimiter, forgotPassword);
router.patch("/resetPassword/:token", authLimiter, resetPassword);

// protected
router.get("/me", protect, check);
router.patch("/updateMe", protect, uploadImages.single("avatar"), updateMe);
router.patch("/updateMyPassword", protect, authLimiter, updatePassword);

// AI description (uses the existing URL the frontend already calls)
router.post("/generateDescription", protect, writeDescription);

export { router };
export default router;
