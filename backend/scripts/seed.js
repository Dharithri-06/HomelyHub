#!/usr/bin/env node
// ------------------------------------------------------------
//  Seed script - DEMO DATA ONLY
// ------------------------------------------------------------
//  Creates a demo host account and a handful of listings so a
//  fresh checkout has something to click. This data is only
//  created when you run `npm run seed`; nothing here is imported
//  by the application itself.
//
//  Usage:
//     npm run seed              (adds demo listings if missing)
//     npm run seed -- --reset   (deletes demo host + its listings)
//
//  The demo host is NOT an admin, the password is printed to the
//  console and must be changed before any real deployment.
// ------------------------------------------------------------

import mongoose from "mongoose";
import connectDB from "../src/utils/db.js";
import config from "../src/config/env.js";
import { User } from "../src/models/userModel.js";
import { Property } from "../src/models/propertyModel.js";
import logger from "../src/utils/logger.js";

const DEMO_EMAIL = "host@homelyhub.demo";
const DEMO_PASSWORD = "HomelyHub@123";

const PLACEHOLDER = "/assets/template.jpeg";

const images = (seed) =>
  Array.from({ length: 4 }).map((_, index) => ({
    url: `${PLACEHOLDER}?seed=${seed}&i=${index + 1}`,
  }));

const listings = [
  {
    propertyName: "Sunny Cottage Two Minutes From Anjuna Beach",
    description:
      "A bright two bedroom cottage with a shaded balcony and a kitchen that opens onto the living room. It is a short walk from Anjuna beach and works well for two couples or a small family that wants to cook and stay close to the water.",
    propertyType: "House",
    roomType: "Entire Home",
    maximumGuest: 4,
    price: 4200,
    address: { area: "Anjuna", city: "Goa", state: "Goa", pincode: 403509 },
    amenities: [
      { name: "Wifi", icon: "wifi" },
      { name: "Kitchen", icon: "kitchen" },
      { name: "Ac", icon: "ac_unit" },
    ],
    extraInfo: "No smoking indoors. Quiet hours after 10pm.",
    checkInTime: "13:00",
    checkOutTime: "10:00",
  },
  {
    propertyName: "Heritage Room In A Restored Haveli",
    description:
      "A large air conditioned room in a restored haveli a lane away from the old city market. The courtyard is shared with the family that runs the house, and breakfast is served in it every morning.",
    propertyType: "Guest House",
    roomType: "Room",
    maximumGuest: 2,
    price: 2600,
    address: { area: "Hathroi Fort", city: "Jaipur", state: "Rajasthan", pincode: 302001 },
    amenities: [
      { name: "Wifi", icon: "wifi" },
      { name: "Ac", icon: "ac_unit" },
      { name: "Free Parking", icon: "local_parking" },
    ],
    extraInfo: "Breakfast included. Check-in after 1pm.",
    checkInTime: "13:00",
    checkOutTime: "11:00",
  },
  {
    propertyName: "City Flat With A View Of The Lake",
    description:
      "A modern one bedroom flat on the fourth floor with a balcony that looks over the lake. There is a lift, a washing machine and a small work desk, which makes it practical for a longer stay in the city.",
    propertyType: "Flat",
    roomType: "Entire Home",
    maximumGuest: 3,
    price: 3500,
    address: { area: "Lake Pichola", city: "Udaipur", state: "Rajasthan", pincode: 313001 },
    amenities: [
      { name: "Wifi", icon: "wifi" },
      { name: "Kitchen", icon: "kitchen" },
      { name: "Washing Machine", icon: "local_laundry_service" },
      { name: "Ac", icon: "ac_unit" },
    ],
    extraInfo: "Lift available. No pets.",
    checkInTime: "14:00",
    checkOutTime: "11:00",
  },
];

const run = async () => {
  await connectDB();
  const reset = process.argv.includes("--reset");

  const existingHost = await User.findOne({ email: DEMO_EMAIL });

  if (reset) {
    if (existingHost) {
      const removed = await Property.deleteMany({ userId: existingHost._id });
      await User.deleteOne({ _id: existingHost._id });
      logger.info(`removed demo host and ${removed.deletedCount} listings`);
    } else {
      logger.info("nothing to reset");
    }
    await mongoose.connection.close();
    return;
  }

  let host = existingHost;
  if (!host) {
    host = await User.create({
      name: "Demo Host",
      email: DEMO_EMAIL,
      phoneNumber: "9000000001",
      password: DEMO_PASSWORD,
      passwordConfirm: DEMO_PASSWORD,
      avatar: {
        url: "https://ui-avatars.com/api/?name=Demo+Host&background=0e8b53&color=fff",
      },
    });
    logger.info("demo host created", { email: DEMO_EMAIL, password: DEMO_PASSWORD });
  }

  for (const [index, listing] of listings.entries()) {
    const exists = await Property.findOne({
      propertyName: listing.propertyName,
      userId: host._id,
    });
    if (exists) {
      logger.info(`skipped existing listing: ${listing.propertyName}`);
      continue;
    }
    await Property.create({
      ...listing,
      images: images(index + 1),
      userId: host._id,
    });
    logger.info(`created listing: ${listing.propertyName}`);
  }

  logger.info("seed complete", { demoLogin: DEMO_EMAIL, demoPassword: DEMO_PASSWORD });
  await mongoose.connection.close();
};

run().catch(async (error) => {
  logger.error("seed failed", { message: error.message });
  await mongoose.connection.close().catch(() => {});
  process.exit(1);
});
