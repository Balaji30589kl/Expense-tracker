// Refresh-token sessions and password reset. Uses a 1-second access token and a
// short reuse-grace window so expiry and replay can be tested quickly.
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-secret-that-is-long-enough-for-hs256-signing";
process.env.BCRYPT_ROUNDS = "4";
process.env.AUTH_RATE_LIMIT = "1000";
process.env.RESET_RATE_LIMIT = "1000";
process.env.ACCESS_TOKEN_TTL_MS = "1000";
process.env.REFRESH_REUSE_GRACE_MS = "400";

const { test, before, after, describe } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const User = require("../Model/UserModel");
const RefreshToken = require("../Model/RefreshTokenModel");
const { outbox } = require("../utils/mailer");
const { useTestServer, signedInAgent, getCookie, sleep } = require("./helpers");

const ctx = useTestServer({ before, after });

// Sign in WITHOUT an agent so the test controls exactly which cookies are sent.
async function signIn(email, password = "secret123") {
  const res = await request(ctx.app).post("/api/auth/signin").send({ email, password }).expect(200);
  return { access: getCookie(res, "et_session").value, refresh: getCookie(res, "et_refresh").value };
}
const refreshWith = (token) => request(ctx.app).post("/api/auth/refresh").set("Cookie", `et_refresh=${token}`);
const meWith = (access) => request(ctx.app).get("/api/auth/me").set("Cookie", `et_session=${access}`);

describe("refresh-token sessions", () => {
  test("an expired access token is renewed by /refresh, which rotates the refresh token", async () => {
    const agent = await signedInAgent(ctx.app, "rotate@x.com");
    await agent.get("/api/auth/me").expect(200);

    await sleep(2100); // JWT exp has 1-second resolution
    await agent.get("/api/auth/me").expect(401);

    const first = await agent.post("/api/auth/refresh").expect(200);
    assert.equal(first.body.user.email, "rotate@x.com");
    await agent.get("/api/auth/me").expect(200);

    const second = await agent.post("/api/auth/refresh").expect(200);
    assert.notEqual(getCookie(first, "et_refresh").value, getCookie(second, "et_refresh").value);
  });

  test("refresh tokens are stored only as SHA-256 hashes", async () => {
    await request(ctx.app).post("/api/auth/signup").send({ username: "h", email: "hashrt@x.com", password: "secret123" });
    const { refresh } = await signIn("hashrt@x.com");
    assert.equal(await RefreshToken.countDocuments({ tokenHash: refresh }), 0);
    assert.equal(await RefreshToken.countDocuments({ tokenHash: require("crypto").createHash("sha256").update(refresh).digest("hex") }), 1);
  });

  test("missing or unknown refresh tokens are rejected", async () => {
    await request(ctx.app).post("/api/auth/refresh").expect(401);
    await refreshWith("made-up-token").expect(401);
  });

  test("reusing a consumed refresh token revokes the whole family (theft detection)", async () => {
    await request(ctx.app).post("/api/auth/signup").send({ username: "t", email: "theft@x.com", password: "secret123" });
    const { refresh: r1 } = await signIn("theft@x.com");
    const rotated = await refreshWith(r1).expect(200);
    const r2 = getCookie(rotated, "et_refresh").value;

    await sleep(600); // past the grace window
    const replay = await refreshWith(r1).expect(401);
    assert.match(getCookie(replay, "et_refresh").header, /Expires=Thu, 01 Jan 1970/); // cookies cleared
    await refreshWith(r2).expect(401); // the legitimate successor is dead too
  });

  test("a near-simultaneous second refresh (another tab) is tolerated within the grace window", async () => {
    await request(ctx.app).post("/api/auth/signup").send({ username: "g", email: "grace@x.com", password: "secret123" });
    const { refresh: r1 } = await signIn("grace@x.com");
    const rotated = await refreshWith(r1).expect(200);
    const r2 = getCookie(rotated, "et_refresh").value;

    const again = await refreshWith(r1).expect(200); // within 400 ms
    assert.equal(getCookie(again, "et_refresh"), undefined); // no new token issued
    await refreshWith(r2).expect(200); // and the family is still valid
  });

  test("sign-out revokes the refresh token on the server", async () => {
    await request(ctx.app).post("/api/auth/signup").send({ username: "o", email: "out@x.com", password: "secret123" });
    const { refresh } = await signIn("out@x.com");
    await request(ctx.app).post("/api/auth/signout").set("Cookie", `et_refresh=${refresh}`).expect(204);
    await refreshWith(refresh).expect(401);
  });

  test("a refresh token for a deleted account is rejected", async () => {
    await request(ctx.app).post("/api/auth/signup").send({ username: "del", email: "gone@x.com", password: "secret123" });
    const { refresh } = await signIn("gone@x.com");
    await User.deleteOne({ Email: "gone@x.com" });
    await refreshWith(refresh).expect(401);
  });
});

describe("password reset", () => {
  const latestTokenFor = (email) => {
    const mail = [...outbox].reverse().find((m) => m.to === email);
    return mail && new URL(mail.text.match(/https?:\/\/\S+/)[0]).searchParams.get("token");
  };

  test("answers identically for registered and unknown emails; only real users get mail", async () => {
    await request(ctx.app).post("/api/auth/signup").send({ username: "f", email: "forgot@x.com", password: "secret123" });
    const before = outbox.length;
    const known = await request(ctx.app).post("/api/auth/forgot-password").send({ email: "FORGOT@x.com" }).expect(200);
    const unknown = await request(ctx.app).post("/api/auth/forgot-password").send({ email: "nobody@x.com" }).expect(200);
    assert.deepEqual(known.body, unknown.body);
    assert.equal(outbox.length, before + 1);
    assert.match(latestTokenFor("forgot@x.com"), /^[a-f\d]{64}$/);

    await request(ctx.app).post("/api/auth/forgot-password").send({ email: { $ne: null } }).expect(400);
  });

  test("a valid token sets the new password once, and signs out every session", async () => {
    await request(ctx.app).post("/api/auth/signup").send({ username: "r", email: "reset@x.com", password: "oldpass1" });
    const { access, refresh } = await signIn("reset@x.com", "oldpass1");
    await meWith(access).expect(200);

    await request(ctx.app).post("/api/auth/forgot-password").send({ email: "reset@x.com" }).expect(200);
    const token = latestTokenFor("reset@x.com");
    const stored = await User.findOne({ Email: "reset@x.com" }).select("+passwordResetHash").lean();
    assert.notEqual(stored.passwordResetHash, token); // only the hash is stored

    await request(ctx.app).post("/api/auth/reset-password").send({ token, password: "123" }).expect(400);
    await request(ctx.app).post("/api/auth/reset-password").send({ token, password: "newpass1" }).expect(200);

    await request(ctx.app).post("/api/auth/signin").send({ email: "reset@x.com", password: "oldpass1" }).expect(401);
    await request(ctx.app).post("/api/auth/signin").send({ email: "reset@x.com", password: "newpass1" }).expect(200);
    await refreshWith(refresh).expect(401); // the old session cannot be renewed

    const reused = await request(ctx.app).post("/api/auth/reset-password").send({ token, password: "another1" }).expect(400);
    assert.match(reused.body.error, /invalid or has expired/);
  });

  test("expired and malformed tokens are rejected", async () => {
    await request(ctx.app).post("/api/auth/signup").send({ username: "e", email: "expired@x.com", password: "secret123" });
    await request(ctx.app).post("/api/auth/forgot-password").send({ email: "expired@x.com" }).expect(200);
    const token = latestTokenFor("expired@x.com");
    await User.updateOne({ Email: "expired@x.com" }, { $set: { passwordResetExpires: new Date(Date.now() - 1000) } });
    await request(ctx.app).post("/api/auth/reset-password").send({ token, password: "newpass1" }).expect(400);

    await request(ctx.app).post("/api/auth/reset-password").send({ token: "abc", password: "newpass1" }).expect(400);
    await request(ctx.app).post("/api/auth/reset-password").send({ token: { $ne: null }, password: "newpass1" }).expect(400);
  });
});
