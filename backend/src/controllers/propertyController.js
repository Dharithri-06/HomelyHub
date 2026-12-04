// ------------------------------------------------------------
//  propertyController.js - listings, search, host management
// ------------------------------------------------------------
//  Public
//    GET  /listing                 search + filter + sort + page
//    GET  /listing/:id             one property
//    GET  /listing/:id/availability  blocked date ranges
//  Host (protect)
//    POST   /listing               create
//    PATCH  /listing/:id           edit (owner only)
//    DELETE /listing/:id           delete (owner only)
//    GET    /listing/mine          listings I own
//    POST   /listing/:id/images    upload images
//    DELETE /listing/:id/images/:publicId  remove one image
//
//  Ownership is checked in `loadOwnedProperty`, never in the
//  frontend, and a normal user can never modify another host's
//  listing.

import mongoose from "mongoose";
import {
  AMENITIES,
  PROPERTY_TYPES,
  ROOM_TYPES,
  Property,
  placeKey,
} from "../models/propertyModel.js";
import { Booking } from "../models/bookingModel.js";
import { APIFeatures } from "../utils/APIFeatures.js";
import { AppError } from "../utils/AppError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { deleteImage, storeImages, UPLOAD_LIMITS } from "../utils/storage.js";
import { getBlockedRanges, releaseExpiredHolds } from "../services/availability.js";
import {
  optionalString,
  requireEnum,
  requireId,
  requireNumber,
  requireString,
} from "../utils/validate.js";

const AMENITY_ICONS = {
  Wifi: "wifi",
  Kitchen: "kitchen",
  Ac: "ac_unit",
  "Washing Machine": "local_laundry_service",
  Tv: "tv",
  Pool: "pool",
  "Free Parking": "local_parking",
};

const normalizeAmenities = (input) => {
  if (!Array.isArray(input)) return [];
  const names = new Set();
  input.forEach((item) => {
    const name = typeof item === "string" ? item : item?.name;
    if (name) names.add(String(name).trim());
  });
  return [...names].map((name) => {
    const canonical = AMENITIES.find((a) => a.toLowerCase() === name.toLowerCase());
    if (!canonical) {
      throw new AppError(
        `Unknown amenity "${name}". Allowed: ${AMENITIES.join(", ")}`,
        400,
      );
    }
    return { name: canonical, icon: AMENITY_ICONS[canonical] || "check_circle" };
  });
};

const readAddress = (address, { required = true } = {}) => {
  if (!address || typeof address !== "object") {
    if (required) throw new AppError("Address is required", 400);
    return undefined;
  }
  const cleaned = {
    area: requireString(address.area, "Area", { max: 80 }),
    city: requireString(address.city, "City", { max: 60 }),
    state: requireString(address.state, "State", { max: 60 }),
    pincode: requireNumber(address.pincode, "Pincode", {
      min: 100000,
      max: 999999,
      integer: true,
    }),
  };

  // Coordinates are only kept when the host's device supplied
  // them. We never make up a location.
  const lat = Number(address.latitude);
  const lng = Number(address.longitude);
  if (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180
  ) {
    cleaned.latitude = lat;
    cleaned.longitude = lng;
  }
  return cleaned;
};

const readTime = (value, field, fallback) => {
  if (value === undefined || value === null || value === "") return fallback;
  const text = String(value).trim();
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(text)) {
    throw new AppError(`${field} must be a time like 13:00`, 400);
  }
  return text;
};

// Fields shared by create and edit.
const readPropertyPayload = (body, { partial = false } = {}) => {
  const payload = {};

  if (!partial || body.propertyName !== undefined) {
    payload.propertyName = requireString(body.propertyName ?? body.name, "Property name", {
      max: 120,
    });
  }
  if (!partial || body.description !== undefined) {
    payload.description = requireString(body.description, "Description", {
      min: 20,
      max: 5000,
    });
  }
  if (!partial || body.extraInfo !== undefined) {
    payload.extraInfo = optionalString(body.extraInfo, "House rules", { max: 1000 }) || "";
  }
  if (!partial || body.propertyType !== undefined) {
    payload.propertyType = requireEnum(
      body.propertyType ?? "House",
      "Property type",
      PROPERTY_TYPES,
    );
  }
  if (!partial || body.roomType !== undefined) {
    payload.roomType = requireEnum(body.roomType ?? "Anytype", "Room type", ROOM_TYPES);
  }
  if (!partial || body.maximumGuest !== undefined) {
    payload.maximumGuest = requireNumber(body.maximumGuest, "Maximum guests", {
      min: 1,
      max: 50,
      integer: true,
    });
  }
  if (!partial || body.price !== undefined) {
    payload.price = requireNumber(body.price, "Price per night", { min: 1, max: 1_000_000 });
  }
  if (!partial || body.amenities !== undefined) {
    payload.amenities = normalizeAmenities(body.amenities);
  }
  if (!partial || body.address !== undefined) {
    payload.address = readAddress(body.address, { required: !partial });
  }
  if (!partial || body.checkInTime !== undefined) {
    payload.checkInTime = readTime(body.checkInTime ?? body.checkIn, "Check-in time", "13:00");
  }
  if (!partial || body.checkOutTime !== undefined) {
    payload.checkOutTime = readTime(body.checkOutTime ?? body.checkOut, "Check-out time", "10:00");
  }

  return payload;
};

// 1. SEARCH
export const getProperties = asyncHandler(async (req, res) => {
  const baseQuery = Property.find({ isActive: true });

  const features = new APIFeatures(baseQuery, req.query).filter().search().sort();

  // total matching documents BEFORE pagination, so the UI can
  // build page numbers
  const total = await features.query.clone().countDocuments();

  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 12));

  features.paginate();

  const properties = await features.query
    .select(
      "propertyName slug price maximumGuest propertyType roomType address images isActive",
    )
    .lean();

  res.status(200).json({
    status: "success",
    no_of_responses: properties.length,
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    data: properties,
  });
});

// 2. ONE PROPERTY
export const getProperty = asyncHandler(async (req, res) => {
  const id = requireId(req.params.id, "property id");

  // Clear abandoned holds first: the blocked dates below come from a
  // denormalized list, so an expired hold would grey out calendar dates
  // that are actually free.
  await releaseExpiredHolds();

  const property = await Property.findById(id)
    .populate({ path: "userId", select: "name avatar createdAt" })
    .lean();

  if (!property || property.isActive === false) {
    throw new AppError("Property not found", 404);
  }

  // Never expose the host's email/phone/reset fields - the
  // populate above only selects the safe fields.
  res.status(200).json({
    status: "success",
    data: {
      ...property,
      currentBookings: getBlockedRanges(property),
    },
  });
});

// 3. AVAILABILITY
export const getAvailability = asyncHandler(async (req, res) => {
  const id = requireId(req.params.id, "property id");
  await releaseExpiredHolds();
  const property = await Property.findById(id).select(
    "currentBookings isActive maximumGuest price",
  );
  if (!property || property.isActive === false) {
    throw new AppError("Property not found", 404);
  }
  res.status(200).json({
    status: "success",
    data: {
      propertyId: id,
      maximumGuest: property.maximumGuest,
      price: property.price,
      blockedRanges: getBlockedRanges(property),
    },
  });
});

// 4. MY LISTINGS
export const getMyProperties = asyncHandler(async (req, res) => {
  const properties = await Property.find({ userId: req.user._id })
    .sort({ createdAt: -1 })
    .lean();

  res.status(200).json({
    status: "success",
    total: properties.length,
    data: properties,
  });
});

// Creates a listing. Accepts either multipart form-data with
// `images` file parts (what the app sends) or JSON with an
// `images` array of already-uploaded { url } objects.
export const createProperty = asyncHandler(async (req, res) => {
  // Multipart bodies arrive as strings; decode the JSON fields.
  const body = { ...req.body };
  for (const key of ["amenities", "address", "images"]) {
    if (typeof body[key] === "string") {
      try {
        body[key] = JSON.parse(body[key]);
      } catch {
        throw new AppError(`${key} is not valid JSON`, 400);
      }
    }
  }

  const payload = readPropertyPayload(body);

  const suppliedImages = Array.isArray(body.images) ? body.images : [];
  const cleanedImages = suppliedImages
    .filter((image) => image && typeof image.url === "string" && image.url.trim())
    .map((image) => ({
      public_id: typeof image.public_id === "string" ? image.public_id : undefined,
      url: image.url.trim(),
    }));

  // Refuse obviously invalid requests BEFORE writing any bytes:
  // a rejected listing must not leave uploaded photos behind.
  const uploadedCount = (req.files || []).length;
  if (uploadedCount + cleanedImages.length === 0) {
    throw new AppError("Please upload at least one photo of your property", 400);
  }
  if (uploadedCount + cleanedImages.length > 12) {
    throw new AppError("A listing can have at most 12 photos", 400);
  }

  const storedImages = await storeImages(req.files || [], "properties");
  const images = [...storedImages, ...cleanedImages];

  let property;
  try {
    property = await Property.create({
      ...payload,
      images,
      userId: req.user._id,
    });
  } catch (error) {
    // The listing did not save, so the photos are orphans: remove
    // them rather than leaking files into storage on every failure.
    await Promise.allSettled(storedImages.map((image) => deleteImage(image)));
    throw error;
  }

  res.status(201).json({
    status: "success",
    message: "Listing published successfully",
    data: property,
  });
});

const loadOwnedProperty = async (req) => {
  const id = requireId(req.params.id, "property id");
  if (!mongoose.isValidObjectId(id)) throw new AppError("Invalid property id", 400);

  const property = await Property.findById(id);
  if (!property || property.isActive === false) {
    throw new AppError("Property not found", 404);
  }
  if (String(property.userId) !== String(req.user._id) && req.user.role !== "admin") {
    throw new AppError("You can only manage your own listings", 403);
  }
  return property;
};

// 6. UPDATE
export const updateProperty = asyncHandler(async (req, res) => {
  const property = await loadOwnedProperty(req);
  const payload = readPropertyPayload(req.body, { partial: true });

  if (Object.keys(payload).length === 0) {
    throw new AppError("No valid fields to update", 400);
  }

  Object.assign(property, payload);
  await property.save();

  res.status(200).json({
    status: "success",
    message: "Listing updated",
    data: property,
  });
});

// 7. DELETE
export const deleteProperty = asyncHandler(async (req, res) => {
  const property = await loadOwnedProperty(req);

  const activeBookings = await Booking.countDocuments({
    property: property._id,
    status: { $in: ["pending", "confirmed"] },
    toDate: { $gte: new Date() },
  });

  if (activeBookings > 0) {
    throw new AppError(
      "This listing has upcoming bookings. Cancel or complete them before deleting it",
      409,
    );
  }

  // Soft delete keeps past bookings and their receipts working.
  property.isActive = false;
  await property.save();

  res.status(200).json({
    status: "success",
    message: "Listing removed",
    data: { _id: property._id },
  });
});

// 8. UPLOAD IMAGES (multipart/form-data, field name "images")
export const uploadPropertyImages = asyncHandler(async (req, res) => {
  const property = await loadOwnedProperty(req);
  const files = req.files || [];

  if (files.length === 0) throw new AppError("Please choose at least one image", 400);
  if (property.images.length + files.length > 12) {
    throw new AppError("A listing can have at most 12 photos", 400);
  }

  let stored;
  try {
    stored = await storeImages(files, "properties");
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError("Image upload failed, please try again", 502);
  }

  property.images.push(...stored);
  await property.save();

  res.status(201).json({
    status: "success",
    message: `${stored.length} image(s) uploaded`,
    data: { images: property.images },
    limits: UPLOAD_LIMITS,
  });
});

// 9. DELETE ONE IMAGE
export const deletePropertyImage = asyncHandler(async (req, res) => {
  const property = await loadOwnedProperty(req);
  const publicId = req.params.publicId;

  if (property.images.length <= 1) {
    throw new AppError("A listing must keep at least one photo", 400);
  }

  const index = property.images.findIndex(
    (image) => image.public_id === publicId || image.url === publicId,
  );
  if (index === -1) throw new AppError("Image not found on this listing", 404);

  const [removed] = property.images.splice(index, 1);
  await property.save();
  await deleteImage(removed);

  res.status(200).json({
    status: "success",
    message: "Image removed",
    data: { images: property.images },
  });
});

// 10. Public shape of the amenity list for the frontend filter.
export const getFilterOptions = asyncHandler(async (req, res) => {
  res.status(200).json({
    status: "success",
    data: {
      amenities: AMENITIES.map((name) => ({
        name,
        icon: AMENITY_ICONS[name],
      })),
      propertyTypes: PROPERTY_TYPES,
      roomTypes: ROOM_TYPES,
      priceRange: { min: 0, max: 50000 },
    },
  });
});

export { placeKey };
