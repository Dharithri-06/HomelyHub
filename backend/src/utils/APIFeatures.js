// ------------------------------------------------------------
//  APIFeatures - builds the Mongo query from the search bar
// ------------------------------------------------------------
//   GET /listing?city=goa&guests=2&minPrice=1000&maxPrice=5000
//       &propertyType=House,Flat&roomType=Room&amenities=Wifi,Pool
//       &dateIn=2026-01-10&dateOut=2026-01-14&sort=price_asc&page=2
//
//  Every value is validated before it reaches the database, so
//  a crafted query string cannot inject operators like $where.
//  The class only builds queries; the controller runs them.

import { normalisePlace } from "./validate.js";

const NUMERIC = ["minPrice", "maxPrice", "guests", "page", "limit"];

const toSafeNumber = (value, field) => {
  const parsed = Number(value);
  if (value === undefined || value === "" || !Number.isFinite(parsed)) {
    return undefined;
  }
  return parsed;
};

const SORTS = {
  price_asc: { price: 1 },
  price_desc: { price: -1 },
  newest: { createdAt: -1 },
  oldest: { createdAt: 1 },
  rating: { createdAt: -1 },
};

class APIFeatures {
  constructor(query, queryString = {}) {
    this.query = query;
    this.queryString = queryString;
    this.page = 1;
    this.limit = 12;
  }

  // Remove operators and unknown keys, then coerce numbers.
  static sanitise(raw = {}) {
    const clean = {};
    const allowed = new Set([
      "city",
      "guests",
      "minPrice",
      "maxPrice",
      "propertyType",
      "roomType",
      "amenities",
      "dateIn",
      "dateOut",
      "sort",
      "page",
      "limit",
      "keyword",
    ]);

    for (const [key, value] of Object.entries(raw)) {
      if (!allowed.has(key)) continue;
      if (typeof value === "object" && value !== null) {
        clean[key] = Array.isArray(value) ? value.map(String) : undefined;
        continue;
      }
      clean[key] = String(value);
    }

    for (const key of NUMERIC) {
      if (clean[key] !== undefined && clean[key] !== "") {
        const parsed = toSafeNumber(clean[key], key);
        if (parsed === undefined || parsed < 0) delete clean[key];
        else clean[key] = parsed;
      }
    }
    if (clean.guests !== undefined && clean.guests < 1) delete clean.guests;

    return clean;
  }

  filter() {
    const q = this.queryString;
    const filterQuery = {};

    // PRICE
    const min = toSafeNumber(q.minPrice);
    const max = toSafeNumber(q.maxPrice);
    if (min !== undefined || max !== undefined) {
      filterQuery.price = {};
      if (min !== undefined) filterQuery.price.$gte = min;
      if (max !== undefined) filterQuery.price.$lte = max;
      if (max !== undefined && min !== undefined && max < min) {
        // swapped inputs: honour the intent instead of returning nothing
        filterQuery.price = { $gte: max, $lte: min };
      }
    }

    // PROPERTY TYPE - comma separated list
    if (q.propertyType) {
      const types = String(q.propertyType)
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean);
      if (types.length > 0) filterQuery.propertyType = { $in: types };
    }

    // ROOM TYPE
    if (q.roomType) {
      filterQuery.roomType = String(q.roomType).trim();
    }

    // AMENITIES - must have ALL selected
    if (q.amenities) {
      const amenities = Array.isArray(q.amenities) ? q.amenities : [q.amenities];
      const list = amenities
        .flatMap((value) => String(value).split(","))
        .map((value) => value.trim())
        .filter(Boolean);
      if (list.length > 0) filterQuery["amenities.name"] = { $all: list };
    }

    this.query = this.query.find(filterQuery);
    return this;
  }

  search() {
    const q = this.queryString;
    const searchQuery = {};

    // DESTINATION - city, state, area or (fuzzy) name
    if (q.city) {
      const key = normalisePlace(q.city);
      if (key) {
        searchQuery.$or = [
          { "address.city": key },
          { "address.state": key },
          { "address.area": key },
          { "address.pincode": Number(key) || -1 },
          { slug: { $regex: key, $options: "i" } },
        ];
      }
    }

    // KEYWORD - matches the property name / description
    if (q.keyword) {
      const escaped = String(q.keyword).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      searchQuery.$and = [
        ...(searchQuery.$and || []),
        {
          $or: [
            { propertyName: { $regex: escaped, $options: "i" } },
            { description: { $regex: escaped, $options: "i" } },
          ],
        },
      ];
    }

    // GUESTS
    if (q.guests !== undefined) {
      searchQuery.maximumGuest = { $gte: Number(q.guests) };
    }

    // DATES - hide what is already booked.
    const dateIn = q.dateIn ? new Date(q.dateIn) : null;
    const dateOut = q.dateOut ? new Date(q.dateOut) : null;
    if (dateIn && dateOut && !Number.isNaN(dateIn.getTime()) && !Number.isNaN(dateOut.getTime())) {
      searchQuery.$and = [
        ...(searchQuery.$and || []),
        {
          currentBookings: {
            $not: {
              $elemMatch: {
                fromDate: { $lt: dateOut },
                toDate: { $gt: dateIn },
              },
            },
          },
        },
      ];
    }

    this.query = this.query.find(searchQuery);
    return this;
  }

  sort() {
    const key = this.queryString.sort;
    this.query = this.query.sort(SORTS[key] || { createdAt: -1 });
    return this;
  }

  paginate() {
    this.page = Math.max(1, Number(this.queryString.page) || 1);
    this.limit = Math.min(50, Math.max(1, Number(this.queryString.limit) || 12));
    const skip = (this.page - 1) * this.limit;
    this.query = this.query.skip(skip).limit(this.limit);
    return this;
  }
}

export { APIFeatures, SORTS };
