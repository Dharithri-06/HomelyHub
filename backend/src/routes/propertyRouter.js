import express from "express";
import {
  createProperty,
  deleteProperty,
  deletePropertyImage,
  getAvailability,
  getFilterOptions,
  getMyProperties,
  getProperties,
  getProperty,
  updateProperty,
  uploadPropertyImages,
} from "../controllers/propertyController.js";
import { protect } from "../middleware/auth.js";
import { uploadImages } from "../utils/storage.js";

const propertyRouter = express.Router();

// public
propertyRouter.get("/filters", getFilterOptions);
propertyRouter.get("/", getProperties);
propertyRouter.get("/:id/availability", getAvailability);
propertyRouter.get("/:id", getProperty);

// host only - declared after the public GETs so "mine" is not
// swallowed by "/:id"
propertyRouter.get("/host/mine", protect, getMyProperties);
propertyRouter.post("/", protect, uploadImages.array("images", 12), createProperty);
propertyRouter.patch("/:id", protect, updateProperty);
propertyRouter.delete("/:id", protect, deleteProperty);
propertyRouter.post(
  "/:id/images",
  protect,
  uploadImages.array("images", 8),
  uploadPropertyImages,
);
propertyRouter.delete("/:id/images/:publicId", protect, deletePropertyImage);

export { propertyRouter };
export default propertyRouter;
