const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const jwt = require("jsonwebtoken");
const { request } = require("../test-support/replica.cjs");
const { takeMail } = require("../services/mail");
const User = require("../models/User");
const SecurityEvent = require("../models/SecurityEvent");

const post = (action, body, status = 200, session) => request(session, "POST", "/users/" + action, status, body);
const account = (name) => ({
  firstName: name, lastName: "Synthetic", email: name.toLowerCase() + "@example.invalid",
  password: randomUUID(), role: "coach",
});

test("registration rejects platform roles, privilege injection and malformed credentials", async () => {
  const user = account("Blocked");
  for (const role of ["owner", "assistant", "admin"]) {
    await post("register", { ...user, role }, 400);
  }
  await post("register", { ...user, verifiedAt: new Date() }, 400);
  await post("register", { ...user, password: "short" }, 400);
  await post("login", { email: { $ne: null }, password: user.password }, 400);
  assert.equal(await User.countDocuments({ email: user.email }), 0);
});

test("verification gates login and creates one owner grant, logout invalidates existing sessions", async () => {
  const user = account("North");
  const { email, password } = user;
  const accepted = await post("register", { ...user, password: randomUUID(), role: "athlete" }, 202);
  const original = takeMail(email, "verify").token;
  assert.deepEqual(await post("register", user, 202), accepted);
  await post("verify", { token: original, password }, 400);
  await post("login", { email, password }, 403);
  const { token } = takeMail(email, "verify");
  const stored = await User.findOne({ email }).select("+password +verificationTokenHash");
  assert.ok(stored.password && stored.password !== password);
  assert.ok(stored.verificationTokenHash && stored.verificationTokenHash !== token);
  await User.updateOne({ email }, { verificationExpiresAt: new Date(0) });
  await post("verify", { token, password }, 400);
  await post("resend-verification", { email }, 202);
  const renewed = takeMail(email, "verify").token;
  await post("verify", { token: renewed, password: randomUUID() }, 400);
  await post("verify", { token: renewed, password });
  await post("verify", { token: renewed, password }, 400);
  const login = () => post("login", { email, password });
  const { token: first } = await login();
  const { token: second } = await login();
  const { workspaces } = await request(first, "GET", "/users/workspaces", 200);
  assert.deepEqual(workspaces.map(w => w.role), ["owner"]);
  const profile = await request(first, "GET", "/profile", 200);
  assert.doesNotMatch(JSON.stringify(profile), /password|Hash|sessionVersion|verifiedAt/);
  const expired = jwt.sign({ userId: stored.id, version: 1 }, process.env.JWT_SECRET, { expiresIn: -1 });
  await request(expired, "GET", "/users/me", 401);
  await post("logout", {}, 200, first);
  await request(second, "GET", "/users/me", 401);
  const events = await SecurityEvent.find().lean();
  assert.ok(events.length);
  for (const secret of [token, renewed, password, email, first]) assert.ok(!JSON.stringify(events).includes(secret));
});

test("reset hides account existence, expires, rotates credentials and is single-use under contention", async () => {
  const user = account("South");
  const { email, password } = user;
  await post("register", user, 202);
  await post("verify", { token: takeMail(email, "verify").token, password });
  const login = await post("login", { email, password });
  const forgot = email => post("forgot-password", { email }, 202);
  assert.deepEqual(await forgot(email), await forgot("absent@example.invalid"));
  const stale = takeMail(email, "reset").token;
  await User.updateOne({ email }, { resetExpiresAt: new Date(0) });
  const replacement = randomUUID();
  await post("reset-password", { token: stale, password: replacement }, 400);
  await forgot(email);
  const token = takeMail(email, "reset").token;
  const stored = await User.findOne({ email }).select("+resetTokenHash");
  assert.ok(stored.resetTokenHash && stored.resetTokenHash !== token);
  await post("reset-password", { token, password: "short" }, 400);
  const reset = { token, password: replacement };
  const results = await Promise.all([1, 2].map(() => post("reset-password", reset, [200, 400])));
  assert.notDeepEqual(results[0], results[1]);
  await post("reset-password", reset, 400);
  await request(login.token, "GET", "/users/me", 401);
  await post("login", { email, password }, 401);
  await post("login", { email, password: replacement });
});

test("failed sign-ins are throttled even for unknown identities", async () => {
  const credentials = { email: "unknown@example.invalid", password: randomUUID() };
  for (let i = 0; i < 10; i++) await post("login", credentials, 401);
  await post("login", credentials, 429);
});

test("legacy accounts retain credentials and existing teams through verified access", async () => {
  const user = account("Legacy");
  const { email, password } = user;
  const hash = await require("bcrypt").hash(password, 5);
  const legacy = await User.create({ ...user, password: hash });
  const team = await require("../models/Team").create({ coach: legacy.id, name: "Existing", joinCode: "OLD" });
  await post("register", { ...user, password: randomUUID() }, 202);
  await post("resend-verification", { email }, 202);
  await post("verify", { password, token: takeMail(email, "verify").token });
  const { token } = await post("login", { email, password });
  assert.deepEqual((await request(token, "GET", "/users/workspaces", 200)).workspaces, []);
  await request(token, "GET", "/teams/" + team.id, 200);
});

test("forgotten legacy passwords can rotate without bypassing email verification", async () => {
  const user = account("Recovery");
  const { email } = user;
  await User.create({ ...user, password: await require("bcrypt").hash(randomUUID(), 5) });
  await post("resend-verification", { email }, 202);
  const stale = takeMail(email, "verify").token;
  await post("forgot-password", { email }, 202);
  const password = randomUUID();
  await post("reset-password", { token: takeMail(email, "reset").token, password });
  await post("login", { email, password }, 403);
  await post("verify", { token: stale, password }, 400);
  await post("resend-verification", { email }, 202);
  await post("verify", { token: takeMail(email, "verify").token, password });
  await post("login", { email, password });
});
