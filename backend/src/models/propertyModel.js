// ------------------------------------------------------------
//  Property model
// ------------------------------------------------------------
//  Relationships
//    userId          -> User (the host who listed it)
//    currentBookings -> embedded availability records, each
//                       pointing back at a Booking document
//
//  Design notes
//   * slug is unique and generated once from the name
//   * address.city/state/area are stored lower-cased with no
//     spaces so search can match "New Delhi" and "newdelhi"
//   * amenities use canonical names (Wifi, Kitchen, Ac, ...)
//     shared with the frontend filter list
//   * images are stored as { public_id, url } - URLs only, the
//     file itself lives on ImageKit or local disk

import slugify from "slugify";
import mongoose from "mongoose";

export const AMENITIES = [
  "Wifi",
  "Kitchen",
  "Ac",
  "Washing Machine",
  "Tv",
  "Pool",
  "Free Parking",
];

export const PROPERTY_TYPES = ["House", "Flat", "Guest House", "Hotel"];
export const ROOM_TYPES = ["Anytype", "Room", "Entire Home"];

const placeKey = (value) =>
  String(value || "")
    .toLowerCase()
    .replaceAll(" ", "");

const propertySchema = new mongoose.Schema(
  {
    propertyName: {
      type: String,
      required: [true, "Please enter your property name"],
      trim: true,
      maxlength: [120, "Property name cannot exceed 120 characters"],
    },
    description: {
      type: String,
      required: [true, "Please add information about your property"],
      trim: true,
      minlength: [20, "Description must be at least 20 characters"],
      maxlength: [5000, "Description cannot exceed 5000 characters"],
    },
    extraInfo: {
      type: String,
      default: "",
      maxlength: [1000, "House rules cannot exceed 1000 characters"],
    },
    propertyType: {
      type: String,
      enum: { values: PROPERTY_TYPES, message: "Unknown property type" },
      default: "House",
    },
    roomType: {
      type: String,
      enum: { values: ROOM_TYPES, message: "Unknown room type" },
      default: "Anytype",
    },
    maximumGuest: {
      type: Number,
      required: [true, "Please give the maximum number of guests"],
      min: [1, "Maximum guests must be at least 1"],
      max: [50, "Maximum guests cannot exceed 50"],
    },
    amenities: [
      {
        _id: false,
        name: {
          type: String,
          required: true,
          enum: { values: AMENITIES, message: "Unknown amenity" },
        },
        icon: { type: String, required: true, default: "check_circle" },
      },
    ],
    images: {
      type: [
        {
          _id: false,
          public_id: { type: String },
          url: { type: String, required: true },
        },
      ],
      validate: {
        validator: (arr) => arr.length >= 1 && arr.length <= 12,
        message: "A listing needs between 1 and 12 images",
      },
    },
    price: {
      type: Number,
      required: [true, "Please enter the price per night"],
      min: [1, "Price must be greater than 0"],
      max: [1_000_000, "Price is too high"],
    },
    address: {
      area: { type: String, trim: true, required: [true, "Please add the area"] },
      city: { type: String, trim: true, required: [true, "Please add the city"] },
      state: { type: String, trim: true, required: [true, "Please add the state"] },
      pincode: {
        type: Number,
        required: [true, "Please add the pincode"],
        min: [100000, "Pincode must be 6 digits"],
        max: [999999, "Pincode must be 6 digits"],
      },
      // Filled in only when the host's device provides real
      // coordinates; never fabricated (see propertyController).
      latitude: { type: Number },
      longitude: { type: Number },
    },
    currentBookings: [
      {
        _id: false,
        bookingId: { type: mongoose.Schema.Types.ObjectId, ref: "Booking" },
        fromDate: Date,
        toDate: Date,
        userId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
      },
    ],
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "A listing must belong to a host"],
      index: true,
    },
    slug: { type: String, index: true },
    checkInTime: { type: String, default: "13:00" },
    checkOutTime: { type: String, default: "10:00" },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

// unique slug, suffix only when two hosts pick the same name
propertySchema.pre("validate", async function () {
  if (this.slug) return;
  const base = slugify(this.propertyName || "property", { lower: true, strict: true }) || "property";
  let candidate = base;
  let counter = 1;
  // bounded loop - never spins forever
  while (counter < 50) {
    const clash = await this.constructor.exists({ slug: candidate, _id: { $ne: this._id } });
    if (!clash) break;
    counter += 1;
    candidate = `${base}-${counter}`;
  }
  this.slug = candidate;
});

// Normalise the place names so search is forgiving.
propertySchema.pre("save", function () {
  if (this.address) {
    if (this.address.city) this.address.city = placeKey(this.address.city);
    if (this.address.state) this.address.state = placeKey(this.address.state);
    if (this.address.area) this.address.area = placeKey(this.address.area);
  }
});

// Keep the same normalisation for findOneAndUpdate / updateOne
propertySchema.pre("findOneAndUpdate", function () {
  const update = this.getUpdate() || {};
  const address = update.$set?.address || update.address;
  if (address) {
    if (address.city) address.city = placeKey(address.city);
    if (address.state) address.state = placeKey(address.state);
    if (address.area) address.area = placeKey(address.area);
  }
});

propertySchema.index({ price: 1 });
propertySchema.index({ maximumGuest: 1 });
propertySchema.index({ "address.city": 1 });
propertySchema.index({ propertyType: 1, roomType: 1 });
propertySchema.index({ propertyName: "text", description: "text" });

// Public shape used by the listing/search pages.
propertySchema.methods.toCardJSON = function () {
  return {
    _id: this._id,
    propertyName: this.propertyName,
    slug: this.slug,
    price: this.price,
    maximumGuest: this.maximumGuest,
    propertyType: this.propertyType,
    roomType: this.roomType,
    address: {
      area: this.address?.area,
      city: this.address?.city,
      state: this.address?.state,
      pincode: this.address?.pincode,
    },
    images: this.images?.map((image) => ({ url: image.url })),
    isActive: this.isActive,
  };
};

const Property = mongoose.models.Property || mongoose.model("Property", propertySchema);

export { Property, placeKey };
export default Property;
