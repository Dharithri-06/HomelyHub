// The email renderer is a SECOND output context: React escapes the UI,
// but Mailgen interpolates straight into HTML. These tests pin the
// boundary so a future template change cannot quietly reintroduce
// markup injection.
//
// setup/env.js MUST be the first import: static imports are hoisted,
// so a `process.env.MAIL_JSON_TRANSPORT = "true"` statement below the
// imports would run AFTER mail.js had already cached the config -
// which is how these tests ended up dialling a real SMTP server.
// With setup first, NODE_ENV=test forces the JSON transport and
// backend/.env is never read, so no email can leave the process.
import "../setup/env.js";
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  bookingConfirmationMailGenContent,
  escapeHtml,
  outbox,
  sendMail,
} from "../../src/utils/mail.js";
import { requireString } from "../../src/utils/validate.js";

const PAYLOAD = '<script>alert(1)</script><img src=x onerror=alert(2)>';

const bookingFor = (propertyName) => ({
  propertyName,
  bookingId: "b1",
  fromDate: "2026-12-19",
  toDate: "2026-12-22",
  guests: 2,
  nights: 3,
  price: 4500,
});

describe("email output is escaped", () => {
  before(() => {
    outbox.length = 0;
  });
  after(() => {
    outbox.length = 0;
  });

  it("escapeHtml neutralises the characters that open markup", () => {
    assert.equal(escapeHtml("<b>"), "&lt;b&gt;");
    assert.equal(escapeHtml('a"b'), "a&quot;b");
    assert.equal(escapeHtml("a'b"), "a&#39;b");
    assert.equal(escapeHtml("a&b"), "a&amp;b");
    assert.equal(escapeHtml(null), "");
  });

  it("a malicious listing name never reaches the HTML as markup", async () => {
    outbox.length = 0;
    await sendMail({
      email: "guest@example.com",
      subject: "Booking confirmed",
      mailGenContent: bookingConfirmationMailGenContent("QA Guest", bookingFor(PAYLOAD)),
    });

    assert.equal(outbox.length, 1, "the mail must still be produced");
    const { html } = outbox[0];

    assert.equal(html.includes("<script>alert(1)"), false, "no raw script tag");
    assert.equal(html.includes('onerror="alert(2)"'), false, "no raw event handler");
    assert.equal(html.includes("&lt;script&gt;"), true, "payload appears escaped");
    // The template itself must survive: escaping values, not structure.
    assert.equal(html.includes("<table"), true, "Mailgen table markup intact");
    assert.equal(html.includes("<td"), true, "Mailgen cells intact");
  });

  it("escapes the guest name as well as the listing", async () => {
    outbox.length = 0;
    await sendMail({
      email: "guest@example.com",
      subject: "Booking confirmed",
      mailGenContent: bookingConfirmationMailGenContent(PAYLOAD, bookingFor("Safe Stay")),
    });
    const { html } = outbox[0];
    assert.equal(html.includes("<script>alert(1)"), false);
    assert.equal(html.includes("&lt;script&gt;"), true);
  });

  it("leaves ordinary names and prices untouched", async () => {
    outbox.length = 0;
    await sendMail({
      email: "guest@example.com",
      subject: "Booking confirmed",
      mailGenContent: bookingConfirmationMailGenContent(
        "Asha Rao",
        bookingFor("Sunny Cottage Two Minutes From Anjuna Beach"),
      ),
    });
    const { html } = outbox[0];
    assert.equal(html.includes("Asha Rao"), true);
    assert.equal(html.includes("Sunny Cottage Two Minutes From Anjuna Beach"), true);
    assert.equal(html.includes("INR 4500"), true);
    assert.equal(html.includes("&amp;"), false, "no spurious escaping of clean text");
  });
});

describe("listing text refuses markup at the boundary", () => {
  it("rejects angle brackets in a property name", () => {
    assert.throws(() => requireString(PAYLOAD, "Property name", { max: 120 }), /must not contain/);
    assert.throws(() => requireString("<b>Villa</b>", "Property name", { max: 120 }), /must not contain/);
  });

  it("still accepts normal punctuation and unicode", () => {
    const name = "Asha's Villa & Cottage — 2BHK (near beach)";
    assert.equal(requireString(name, "Property name", { max: 120 }), name);
  });

  it("rejects control characters", () => {
    assert.throws(() => requireString("Villa\u0000Stay", "Property name"), /invalid characters/);
  });

  it("can be explicitly relaxed where markup is legitimately wanted", () => {
    assert.equal(
      requireString("<b>x</b>", "Rich", { allowMarkup: true }),
      "<b>x</b>",
    );
  });
});
