import test, { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  bootDatabase,
  makeAgent,
  resetDatabase,
  shutdownDatabase,
  signupUser,
} from "./helpers.js";
import { User } from "../../src/models/userModel.js";
import { outbox } from "../../src/utils/mail.js";

const db = await bootDatabase();
const skip = db.available ? false : db.reason;

describe("authentication API", { skip }, () => {
  before(async () => {
    if (!db.available) return;
    await resetDatabase();
  });
  beforeEach(async () => {
    if (db.available) await resetDatabase();
  });
  after(async () => {
    await shutdownDatabase();
  });

  test("signup creates an account, hashes the password and sets an httpOnly cookie", async () => {
    const agent = makeAgent();
    const { response, payload } = await signupUser(agent);

    assert.equal(response.status, 201);
    assert.equal(response.body.user.email, payload.email);
    assert.equal(response.body.user.password, undefined, "password must never be returned");
    assert.equal(response.body.user.passwordConfirm, undefined);

    const stored = await User.findOne({ email: payload.email }).select("+password");
    assert.notEqual(stored.password, payload.password, "password must not be stored in plain text");
    assert.match(stored.password, /^\$2[aby]\$/, "password must be a bcrypt hash");

    const cookie = response.headers["set-cookie"]?.join(";") || "";
    assert.match(cookie, /jwt=/);
    assert.match(cookie, /HttpOnly/i);
  });

  test("signup rejects a duplicate email", async () => {
    const agent = makeAgent();
    const { payload } = await signupUser(agent);
    const second = await agent.post("/api/v1/rent/user/signup").send({
      ...payload,
      phoneNumber: "9123456780",
    });
    assert.equal(second.status, 409);
    assert.match(second.body.message, /already exists/i);
  });

  test("signup rejects mismatched passwords and invalid email", async () => {
    const agent = makeAgent();
    const bad = await agent.post("/api/v1/rent/user/signup").send({
      name: "A",
      email: "not-an-email",
      phoneNumber: "9123456781",
      password: "secret123",
      passwordConfirm: "different",
    });
    assert.equal(bad.status, 400);

    const mismatch = await agent.post("/api/v1/rent/user/signup").send({
      name: "Valid Name",
      email: "valid@example.com",
      phoneNumber: "9123456782",
      password: "secret123",
      passwordConfirm: "different",
    });
    assert.equal(mismatch.status, 400);
    assert.match(mismatch.body.message, /not the same/i);
  });

  test("signup ignores a role sent by the browser", async () => {
    const agent = makeAgent();
    const { payload } = await signupUser(agent, { role: "admin" });
    const stored = await User.findOne({ email: payload.email });
    assert.equal(stored.role, "user");
  });

  test("login works with the right password and fails with the wrong one", async () => {
    const agent = makeAgent();
    const { payload } = await signupUser(agent);
    await agent.get("/api/v1/rent/user/logout");

    const wrong = await agent
      .post("/api/v1/rent/user/login")
      .send({ email: payload.email, password: "wrongpass" });
    assert.equal(wrong.status, 401);
    assert.match(wrong.body.message, /Incorrect email or password/i);

    const right = await agent
      .post("/api/v1/rent/user/login")
      .send({ email: payload.email, password: payload.password });
    assert.equal(right.status, 200);
    assert.equal(right.body.user.email, payload.email);
  });

  test("an unknown email and a wrong password give the same message", async () => {
    const agent = makeAgent();
    const unknown = await agent
      .post("/api/v1/rent/user/login")
      .send({ email: "nobody@example.com", password: "whatever" });
    const { payload } = await signupUser(agent);
    await agent.get("/api/v1/rent/user/logout");
    const wrong = await agent
      .post("/api/v1/rent/user/login")
      .send({ email: payload.email, password: "whatever" });
    assert.equal(unknown.body.message, wrong.body.message);
  });

  test("protected routes reject anonymous callers", async () => {
    const agent = makeAgent();
    const me = await agent.get("/api/v1/rent/user/me");
    assert.equal(me.status, 401);
    const bookings = await agent.get("/api/v1/rent/user/booking");
    assert.equal(bookings.status, 401);
    const listings = await agent.get("/api/v1/rent/listing/host/mine");
    assert.equal(listings.status, 401);
  });

  test("a forged token is rejected", async () => {
    const agent = makeAgent();
    const response = await agent
      .get("/api/v1/rent/user/me")
      .set("Authorization", "Bearer eyJhbGciOiJIUzI1NiJ9.eyJpZCI6ImZha2UifQ.not-a-signature");
    assert.equal(response.status, 401);
  });

  test("me returns the logged in user and logout clears the session", async () => {
    const agent = makeAgent();
    const { payload } = await signupUser(agent);

    const me = await agent.get("/api/v1/rent/user/me");
    assert.equal(me.status, 200);
    assert.equal(me.body.user.email, payload.email);

    const logout = await agent.get("/api/v1/rent/user/logout");
    assert.equal(logout.status, 200);

    const after = await agent.get("/api/v1/rent/user/me");
    assert.equal(after.status, 401);
  });

  test("updateMe changes the name and refuses to change the role", async () => {
    const agent = makeAgent();
    const { payload } = await signupUser(agent);

    const response = await agent
      .patch("/api/v1/rent/user/updateMe")
      .send({ name: "New Name", role: "admin" });
    assert.equal(response.status, 200);
    assert.equal(response.body.data.user.name, "New Name");
    assert.equal(response.body.data.user.role, "user");

    const stored = await User.findOne({ email: payload.email });
    assert.equal(stored.role, "user");
  });

  test("updatePassword requires the current password and re-hashes", async () => {
    const agent = makeAgent();
    const { payload } = await signupUser(agent);

    const wrong = await agent.patch("/api/v1/rent/user/updateMyPassword").send({
      passwordCurrent: "nope",
      password: "newsecret1",
      passwordConfirm: "newsecret1",
    });
    assert.equal(wrong.status, 401);

    const ok = await agent.patch("/api/v1/rent/user/updateMyPassword").send({
      passwordCurrent: payload.password,
      password: "newsecret1",
      passwordConfirm: "newsecret1",
    });
    assert.equal(ok.status, 200);

    const stored = await User.findOne({ email: payload.email }).select("+password");
    assert.ok(await stored.correctPassword("newsecret1", stored.password));
  });

  test("forgot password never reveals whether an email is registered", async () => {
    const agent = makeAgent();
    const unknown = await agent
      .post("/api/v1/rent/user/forgotPassword")
      .send({ email: "ghost@example.com" });
    const { payload } = await signupUser(agent);
    await agent.get("/api/v1/rent/user/logout");
    const known = await agent
      .post("/api/v1/rent/user/forgotPassword")
      .send({ email: payload.email });

    assert.equal(unknown.status, 200);
    assert.equal(known.status, 200);
    assert.equal(unknown.body.message, known.body.message);
  });

  test("reset password works once with a valid token and rejects a reused one", async () => {
    const agent = makeAgent();
    const { payload } = await signupUser(agent);
    await agent.get("/api/v1/rent/user/logout");

    await agent.post("/api/v1/rent/user/forgotPassword").send({ email: payload.email });
    assert.ok(outbox.length > 0, "the reset email should be captured by the json transport");
    const mail = outbox[outbox.length - 1];
    const match = /resetPassword\/([a-f0-9]+)/.exec(mail.text) || /resetPassword\/([a-f0-9]+)/.exec(mail.html);
    assert.ok(match, "reset link should be in the email");
    const token = match[1];

    const reset = await agent
      .patch(`/api/v1/rent/user/resetPassword/${token}`)
      .send({ password: "brandnew1", passwordConfirm: "brandnew1" });
    assert.equal(reset.status, 200);

    const reuse = await agent
      .patch(`/api/v1/rent/user/resetPassword/${token}`)
      .send({ password: "another1", passwordConfirm: "another1" });
    assert.equal(reuse.status, 400);

    const stored = await User.findOne({ email: payload.email }).select("+password");
    assert.ok(await stored.correctPassword("brandnew1", stored.password));
  });

  test("a malformed reset token is rejected", async () => {
    const agent = makeAgent();
    const response = await agent
      .patch("/api/v1/rent/user/resetPassword/shorttoken")
      .send({ password: "brandnew1", passwordConfirm: "brandnew1" });
    assert.equal(response.status, 400);
  });
  it("refuses a foreign origin with a clean 403, not a 500", async () => {
    // A CORS refusal used to be a plain Error, which the central handler
    // reported as 500 and - outside production - echoed with a stack
    // trace. It is a client error and must not leak internals.
    const response = await makeAgent()
      .get("/api/v1/rent/listing")
      .set("Origin", "https://evil.example");

    assert.equal(response.status, 403, JSON.stringify(response.body));
    assert.equal(response.body.status, "fail");
    assert.ok(!response.body.stack, "the response must not leak a stack trace");
    assert.ok(
      !/at .*\.js:\d+/.test(JSON.stringify(response.body)),
      "the response must not contain internal file paths",
    );
  });

  it("allows a configured origin and normal traffic without one", async () => {
    const same = await makeAgent().get("/api/v1/rent/listing");
    assert.equal(same.status, 200, "requests without an Origin must pass");

    const configured = await makeAgent()
      .get("/api/v1/rent/listing")
      .set("Origin", "http://localhost:5173");
    assert.equal(configured.status, 200, "the configured dev origin must pass");
  });
});
