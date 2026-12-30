const mongoose = require("mongoose");
const User = require("../models/User");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const mail = require("../services/mail");
const { code, digest, tokenOK, nameOK, address, audit, invalid } = require("../services/identity");
const { ensureWorkspace } = require("./workspaceController");
const { resolveEnrollment, verifyEnrollment } = require("../services/pilotEnrollment");

const publicFields = "firstName lastName email role";
const dummyHash = bcrypt.hash(code(), 10);
const validCredential = value => typeof value === "string" && !!value && Buffer.byteLength(value) <= 72;
const passwordOK = value => typeof value === "string" && value.trim().length >= 12 &&
  Buffer.byteLength(value) <= 72 && !value.includes("\0");
const { pilotEnabled } = require("../config/pilot");
const { setTimeout: delay } = require("node:timers/promises");

// Keep provider latency out of the public response. A small common floor also
// masks ordinary differences between a failed lookup and a successful write.
async function accepted(res, deliver) {
  if (pilotEnabled()) await delay(Math.max(0, res.locals.respondAfter - performance.now()));
  res.status(202).json({ message: "If eligible, check your email for a code." });
  if (deliver) await deliver();
}

async function deliverCode(user, email, type, token, expiresAt) {
  try {
    await mail.sendMail(email, type, token, expiresAt);
  } catch {
    await audit("mail_delivery_failed", user._id).catch(() => {
      console.error("Mail failure audit unavailable.");
    });
  }
}
const badCode = res => res.status(400).json({ message: "Invalid or expired code." });

async function getUsers(req, res) {
  res.json(await User.find().select(publicFields));
}

async function getUserById(req, res) {
  if (!mongoose.isObjectIdOrHexString(req.params.id)) return invalid(res);
  const user = await User.findById(req.params.id).select(publicFields);
  if (!user) return res.status(404).json({ message: "User not found." });
  res.json(user);
}

async function registerUser(req, res) {
  res.locals.respondAfter = performance.now() + 250;
  const { firstName, lastName, role, password } = req.body;
  const email = address(req.body.email);
  if (!email || !["coach", "athlete"].includes(role) || !nameOK(firstName) ||
      !nameOK(lastName) || !passwordOK(password)) return invalid(res);
  const token = code();
  const verificationExpiresAt = new Date(Date.now() + 86400000);
  const hashed = await bcrypt.hash(password, 10);
  const enrollment = await resolveEnrollment(email, role, req.body.enrollmentToken);
  // The public response never distinguishes an absent or invalid invitation.
  if (enrollment === null) return accepted(res);
  // A repeated signup must invalidate credentials and codes chosen by a
  // prior unverified registrant. Never replace migrated or verified users.
  const pending = { email, pendingSignup: true, verifiedAt: null };
  const details = { firstName, lastName, role, password: hashed,
    verificationTokenHash: digest(token), verificationExpiresAt, ...(enrollment && { pilotEnrollment: enrollment }) };
  let user;
  try {
    user = await User.findOneAndUpdate(pending, { $set: details },
      { upsert: true, returnDocument: "after", runValidators: true });
  } catch (error) {
    if (error.code === 11000) return accepted(res);
    throw error;
  }
  await audit("registered", user._id);
  return accepted(res, () => deliverCode(user, email, "verify", token, verificationExpiresAt));
}

function requestCode(type) {
  const verifying = type === "verify";
  return async (req, res) => {
    res.locals.respondAfter = performance.now() + 125;
    const email = address(req.body.email);
    if (!email) return invalid(res);
    const token = code();
    const expiresAt = new Date(Date.now() + (verifying ? 86400000 : 1800000));
    const user = await User.findOneAndUpdate({
      email, ...(verifying ? { verifiedAt: null } : { pendingSignup: { $ne: true } }),
    }, { $set: verifying
      ? { verificationTokenHash: digest(token), verificationExpiresAt: expiresAt }
      : { resetTokenHash: digest(token), resetExpiresAt: expiresAt },
    });
    return accepted(res, user && (() => deliverCode(user, email, type, token, expiresAt)));
  };
}

async function verify(req, res) {
  const { token, password } = req.body;
  if (!tokenOK(token) || !validCredential(password)) return badCode(res);
  const pending = { verifiedAt: null, verificationTokenHash: digest(token) };
  const candidate = await User.findOne({ ...pending, verificationExpiresAt: { $gt: new Date() } })
    .select("+password +pendingSignup +pilotEnrollment");
  // Bind the mailbox code to the password chosen by this registrant.
  const matches = await bcrypt.compare(password, candidate?.password || await dummyHash);
  if (!candidate || !matches) return badCode(res);
  const verified = await mongoose.connection.transaction(async session => {
    // Re-read and preserve enrollment checks inside the same transaction as verification.
    const current = await User.findOne({ ...pending, _id: candidate._id, password: candidate.password,
      verificationExpiresAt: { $gt: new Date() } }).select("+pendingSignup +pilotEnrollment").session(session);
    if (!current) return false;
    const enrollment = await verifyEnrollment(current, session);
    if (!enrollment.allowed) return false;
    const user = await User.findOneAndUpdate({
      ...pending, _id: candidate._id, password: candidate.password,
      verificationExpiresAt: { $gt: new Date() },
    }, {
      $set: { verifiedAt: new Date() },
      $unset: { pendingSignup: 1, pilotEnrollment: 1, verificationTokenHash: 1, verificationExpiresAt: 1 },
      $inc: { sessionVersion: 1 },
    }, { session });
    if (!user) throw new Error("Verification transaction changed");
    if (enrollment.owner) await ensureWorkspace(user, user.firstName + "'s workspace", session);
    await audit("verified", user._id, undefined, session);
    return true;
  });
  if (!verified) return badCode(res);
  res.json({ message: "Email verified. Sign in to continue." });
}

async function resetPassword(req, res) {
  const { token, password } = req.body;
  if (!tokenOK(token) || !passwordOK(password)) return invalid(res);
  const hash = await bcrypt.hash(password, 10);
  const user = await User.findOneAndUpdate({
    pendingSignup: { $ne: true }, resetTokenHash: digest(token), resetExpiresAt: { $gt: new Date() },
  }, {
    $set: { password: hash }, $inc: { sessionVersion: 1 },
    // Recovery never activates an unverified legacy account. Require a fresh code.
    $unset: { resetTokenHash: 1, resetExpiresAt: 1, verificationTokenHash: 1, verificationExpiresAt: 1 },
  });
  if (!user) return badCode(res);
  await audit("password_reset", user._id);
  res.json({ message: "Password changed. Sign in again." });
}

async function loginUser(req, res) {
  const email = address(req.body.email);
  const { password } = req.body;
  if (!email || !validCredential(password)) {
    return invalid(res);
  }
  const user = await User.findOne({ email }).select("+password +verifiedAt +sessionVersion");
  const matches = await bcrypt.compare(password, user?.password || await dummyHash);
  if (!user || !matches) {
    await audit("login_failed");
    return res.status(401).json({ message: "Invalid email or password." });
  }
  if (!user.verifiedAt) return res.status(403).json({ message: "Verify your email before signing in." });
  const token = jwt.sign({ userId: user.id, version: user.sessionVersion }, process.env.JWT_SECRET,
    { expiresIn: "1h", algorithm: "HS256" });
  await audit("login", user._id);
  res.set("Cache-Control", "no-store").json({ token, user: {
    id: user.id, firstName: user.firstName, lastName: user.lastName, email, role: user.role,
  } });
}

async function logout(req, res) {
  await User.updateOne({ _id: req.user._id }, { $inc: { sessionVersion: 1 } });
  await audit("logout_all", req.user._id);
  res.json({ message: "Signed out on all devices." });
}

module.exports = { getUsers, getUserById, loginUser, registerUser, verify, requestCode, resetPassword, logout };
