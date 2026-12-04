// Shared, non-data constants used by forms and filters.
// These describe the allowed values the API accepts (see
// backend/src/models/propertyModel.js) - they are not listings.

export const PROPERTY_TYPES = ["House", "Flat", "Guest House", "Hotel"];

export const ROOM_TYPES = ["Anytype", "Entire Home", "Room"];

export const AMENITIES = [
  { name: "Wifi", icon: "wifi", label: "Wi-Fi" },
  { name: "Kitchen", icon: "kitchen", label: "Kitchen" },
  { name: "Ac", icon: "ac_unit", label: "AC" },
  {
    name: "Washing Machine",
    icon: "local_laundry_service",
    label: "Washing machine",
  },
  { name: "Tv", icon: "tv", label: "TV" },
  { name: "Pool", icon: "pool", label: "Pool" },
  { name: "Free Parking", icon: "local_parking", label: "Free parking" },
];

export const AMENITY_ICONS = AMENITIES.reduce((map, item) => {
  map[item.name] = item.icon;
  return map;
}, {});

export const PLACEHOLDER_IMAGE = "/assets/template.jpeg";

export const CURRENCY = "₹";

export const formatMoney = (value) =>
  `${CURRENCY}${Number(value || 0).toLocaleString("en-IN")}`;

export const formatDate = (value, options) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(
    "en-IN",
    options || { day: "numeric", month: "short", year: "numeric" },
  );
};

// 12 Jan 2026 -> 2026-01-12 (what the API expects)
export const toIsoDate = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
};

// A calendar day from an API timestamp, without ever passing through a
// timezone. "2026-12-19T00:00:00.000Z" and "2026-12-19" both mean the
// day the guest booked, which is what the calendar UI must compare.
export const apiDayKey = (value) => {
  if (!value) return "";
  const text = String(value);
  const match = text.match(/^(\d{4}-\d{2}-\d{2})/);
  if (match) return match[1];
  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) return "";
  return toIsoDate(parsed);
};

export const nightsBetween = (from, to) => {
  if (!from || !to) return 0;
  const start = new Date(from);
  const end = new Date(to);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 0;
  const ms = new Date(toIsoDate(end)) - new Date(toIsoDate(start));
  return Math.max(0, Math.round(ms / (24 * 60 * 60 * 1000)));
};

export const STATUS_LABELS = {
  pending: "Awaiting payment",
  confirmed: "Confirmed",
  cancelled: "Cancelled",
  expired: "Expired",
};
