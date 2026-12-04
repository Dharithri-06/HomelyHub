import express from "express";
import {
  cancelBooking,
  createOrder,
  getBookingDetails,
  getUserBookings,
  verifyPayment,
} from "../controllers/bookingController.js";
import { protect } from "../middleware/auth.js";

const bookingRouter = express.Router();

// Static paths first, then "/:bookingId"
bookingRouter.get("/", protect, getUserBookings);
bookingRouter.post("/create-order", protect, createOrder);
bookingRouter.post("/verify-payment", protect, verifyPayment);
bookingRouter.post("/:bookingId/cancel", protect, cancelBooking);
bookingRouter.get("/:bookingId", protect, getBookingDetails);

export { bookingRouter };
export default bookingRouter;
