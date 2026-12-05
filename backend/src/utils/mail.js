// ------------------------------------------------------------
//  mail.js - the only place that talks to an SMTP server
// ------------------------------------------------------------
//  Mailgen  builds the HTML, nodemailer delivers it.
//
//  - with SMTP_* configured, real mail is sent
//  - with MAIL_JSON_TRANSPORT=true (tests) the message is
//    collected in memory and never leaves the process
//  - with nothing configured, sending is skipped and logged,
//    and forgotPassword reports the failure honestly.

import Mailgen from "mailgen";
import nodemailer from "nodemailer";
import config from "../config/env.js";
import logger from "./logger.js";
import { AppError } from "./AppError.js";

const frontendUrl = config.originAccessUrl || "http://localhost:5173";

// Mailgen interpolates strings into HTML without escaping them. The API
// now rejects markup in listing fields, but data written before that
// rule (or by any future path that skips it) still reaches this
// renderer, and React escaping does NOT apply inside an email client.
// Escape at the boundary: the LAST line of defence is the one that
// actually produces the HTML.
export const escapeHtml = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

// Escape every interpolated value, leaving Mailgen's own markup intact.
const safeMailContent = (content) => {
  const body = { ...content.body };
  if (body.name !== undefined) body.name = escapeHtml(body.name);
  if (body.intro !== undefined) body.intro = escapeHtml(body.intro);
  if (body.outro !== undefined) body.outro = escapeHtml(body.outro);
  if (body.table?.data) {
    body.table = {
      ...body.table,
      data: body.table.data.map((row) => ({
        label: escapeHtml(row.label),
        value: escapeHtml(row.value),
      })),
    };
  }
  if (body.dictionary) {
    body.dictionary = Object.fromEntries(
      Object.entries(body.dictionary).map(([key, value]) => [key, escapeHtml(value)]),
    );
  }
  if (body.action?.instructions !== undefined) {
    body.action = {
      ...body.action,
      instructions: escapeHtml(body.action.instructions),
    };
  }
  return { ...content, body };
};

const mailGenerator = new Mailgen({
  theme: "default",
  product: {
    name: "HomelyHub",
    link: frontendUrl,
  },
});

export const outbox = [];

const buildTransport = () => {
  // In tests the JSON transport is forced by config; keep the same
  // guarantee here so no code path can even construct an SMTP
  // transport during a test run.
  if (config.isTest || config.smtp.jsonTransport) {
    return nodemailer.createTransport({ jsonTransport: true });
  }
  if (!config.smtp.host || !config.smtp.user) return null;
  return nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.port === 465,
    auth: { user: config.smtp.user, pass: config.smtp.pass },
  });
};

let transport = null;

// options = { email, subject, mailGenContent }
export const sendMail = async (options) => {
  const safeContent = safeMailContent(options.mailGenContent);
  const emailBody = mailGenerator.generate(safeContent);
  const emailText = mailGenerator.generatePlaintext(safeContent);

  if (!transport) transport = buildTransport();

  if (!transport) {
    logger.warn("Email not sent - SMTP is not configured", {
      subject: options.subject,
      to: options.email,
    });
    throw new AppError(
      "Email delivery is not configured on this server. Please contact support",
      503,
    );
  }

  const mail = {
    from: config.smtp.from,
    to: options.email,
    subject: options.subject,
    text: emailText,
    html: emailBody,
  };

  if (config.isTest || config.smtp.jsonTransport) {
    outbox.push(mail);
    logger.info("Email captured by json transport", { subject: options.subject });
    return;
  }

  await transport.sendMail(mail);
};

export const resetTransport = () => {
  transport = null;
  outbox.length = 0;
};

export const forgotPasswordMailGenContent = (username, passwordResetUrl) => ({
  body: {
    name: username,
    intro:
      "We received a request to reset the password for your HomelyHub account.",
    action: {
      instructions: "Click the button below to choose a new password. The link expires in 10 minutes.",
      button: {
        color: "#0e8b53",
        text: "Reset your password",
        link: passwordResetUrl,
      },
    },
    outro:
      "If you did not ask for this, you can safely ignore this email - your password will not change.",
  },
});

export const bookingConfirmationMailGenContent = (name, booking) => ({
  body: {
    name,
    intro: `Your stay at ${booking.propertyName} is confirmed.`,
    table: {
      data: [
        { label: "Booking reference", value: String(booking.bookingId) },
        { label: "Check-in", value: booking.fromDate },
        { label: "Check-out", value: booking.toDate },
        { label: "Guests", value: String(booking.guests) },
        { label: "Nights", value: String(booking.nights) },
        { label: "Amount paid", value: `INR ${booking.price}` },
      ],
    },
    action: {
      instructions: "You can review or manage this booking any time:",
      button: {
        color: "#0e8b53",
        text: "View my bookings",
        link: `${frontendUrl}/user/mybookings`,
      },
    },
    outro: "We hope you have a wonderful stay. - The HomelyHub team",
  },
});

// Booking confirmations must never break a successful booking,
// so this wrapper logs failures instead of throwing.
export const sendMailSafely = async (options) => {
  try {
    await sendMail(options);
    return true;
  } catch (error) {
    logger.warn("Non-critical email failed", {
      subject: options.subject,
      message: error.message,
    });
    return false;
  }
};

export default sendMail;
