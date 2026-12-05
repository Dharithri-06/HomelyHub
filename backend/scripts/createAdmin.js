#!/usr/bin/env node
// ------------------------------------------------------------
//  createAdmin.js - create or promote an administrator
// ------------------------------------------------------------
//  Usage:
//     npm run create-admin
//     npm run create-admin -- --email me@example.com --name "Me"
//
//  Prompts for anything not passed on the command line. The
//  password is read without echoing and never printed.
// ------------------------------------------------------------

import mongoose from "mongoose";
import readline from "node:readline";
import { User } from "../src/models/userModel.js";
import logger from "../src/utils/logger.js";
import { isMainModule } from "../src/utils/isMain.js";

const parseArgs = () => {
  const args = process.argv.slice(2);
  const out = {};
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === "--email") out.email = args[i + 1];
    if (args[i] === "--name") out.name = args[i + 1];
    if (args[i] === "--phone") out.phone = args[i + 1];
  }
  return out;
};

// Ask a question; hide the answer when it is a password.
const ask = (question, { hidden = false } = {}) =>
  new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      terminal: Boolean(process.stdin.isTTY),
    });

    if (hidden && process.stdin.isTTY) {
      process.stdout.write(question);
      const onData = (char) => {
        const s = String(char);
        if (s === "\n" || s === "\r" || s === "\u0004") {
          process.stdin.removeListener("data", onData);
          process.stdout.write("\n");
          rl.close();
        } else if (s === "\u0003") {
          process.exit(1);
        } else {
          process.stdout.write("\r\u001b[K" + question);
        }
      };
      process.stdin.setRawMode?.(true);
      process.stdin.resume();
      process.stdin.on("data", onData);
      rl.question("", (answer) => {
        process.stdin.setRawMode?.(false);
        resolve(answer);
      });
      return;
    }

    rl.question(question, (answer) => {
      rl.close();
      resolve(answer);
    });
  });

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Create a new administrator, or promote an existing account.
// Expects an already-open mongoose connection and an `input` object
// so it can be driven by a person on stdin or by a test.
export const createAdmin = async (
  { email, name, phoneNumber, password },
  { log = logger } = {},
) => {
  const cleanEmail = String(email || "").trim().toLowerCase();
  if (!EMAIL.test(cleanEmail)) {
    throw new Error("that does not look like an email address");
  }

  const existing = await User.findOne({ email: cleanEmail }).select("+password");

  if (existing) {
    if (existing.role === "admin") {
      log.info("this account is already an administrator", { email: cleanEmail });
      return { promoted: false, created: false, email: cleanEmail };
    }
    existing.role = "admin";
    await existing.save({ validateBeforeSave: false });
    log.info("promoted existing account to administrator", { email: cleanEmail });
    return { promoted: true, created: false, email: cleanEmail };
  }

  if (!name || !phoneNumber || !password) {
    throw new Error("a new administrator needs a name, phone number and password");
  }

  await User.create({
    name,
    email: cleanEmail,
    phoneNumber,
    password,
    passwordConfirm: password,
    role: "admin",
  });
  log.info("administrator created", { email: cleanEmail });
  return { promoted: false, created: true, email: cleanEmail };
};

const run = async () => {
  const args = parseArgs();
  const { default: connectDB } = await import("../src/utils/db.js");
  await connectDB();

  const email = args.email || (await ask("Email: "));
  let input = { email };

  const exists = EMAIL.test(String(email).trim().toLowerCase())
    ? await User.findOne({ email: String(email).trim().toLowerCase() })
    : null;

  if (!exists) {
    input = {
      ...input,
      name: args.name || (await ask("Full name: ")),
      phoneNumber: args.phone || (await ask("Phone number: ")),
      password: await ask("Password (min 8 characters): ", { hidden: true }),
    };
    const confirm = await ask("Repeat password: ", { hidden: true });
    if (input.password !== confirm) {
      logger.error("the passwords do not match");
      process.exitCode = 1;
      return;
    }
  }

  const result = await createAdmin(input);
  logger.info("done", result);
  logger.info("sign in with this email and password on the normal login page");
};

// pathToFileURL keeps this correct on Windows and on paths with spaces.
const isMain = isMainModule(import.meta.url);

if (isMain) {
  run()
    .catch((error) => {
      logger.error("could not create the administrator", { message: error.message });
      process.exitCode = 1;
    })
    .finally(() => mongoose.connection.close().catch(() => {}));
}
