const { randomBytes, createHash } = require("node:crypto");
const SecurityEvent = require("../models/SecurityEvent");
const mail = require("./mail");

const digest = value => createHash("sha256").update(value).digest("hex");
const code = () => randomBytes(32).toString("hex");
const tokenOK = value => typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
const nameOK = (value, length = 60) => typeof value === "string" && !!value.trim() &&
  value.length <= length && !/\p{Cc}/u.test(value);
function address(value) {
  if (typeof value !== "string" || value.length > 254) return null;
  const email = value.trim().toLowerCase();
  return /^[^\s@\p{Cc}]+@[^\s@\p{Cc}]+\.[^\s@\p{Cc}]+$/u.test(email) ? email : null;
}

function audit(event, actor, resource, session, context = {}) {
  const { subject, previousHead, previousRole, nextRole } = context;
  return new SecurityEvent({ event, actor, resource, subject, previousHead, previousRole, nextRole }).save({ session });
}

const invalid = res => res.status(400).json({ message: "Check your request and try again." });
function fields(...allowed) {
  return (req, res, next) => {
    if (!req.body || Array.isArray(req.body) || typeof req.body !== "object" ||
        Object.keys(req.body).some(key => !allowed.includes(key))) return invalid(res);
    next();
  };
}

function requireMail(req, res, next) {
  if (!mail.available()) return res.status(503).json({ message: "Mail delivery unavailable." });
  next();
}

// One local process only. Share counters across instances before scaling.
const counters = new Map();
function exceeded(key, limit) {
  const now = Date.now();
  let entry = counters.get(key);
  if (!entry || entry.until <= now) {
    if (counters.size >= 10000) {
      for (const [k, v] of counters) if (v.until <= now) counters.delete(k);
      if (counters.size >= 10000) return true;
    }
    entry = { count: 0, until: now + 900000 };
    counters.set(key, entry);
  }
  return ++entry.count > limit;
}
function throttle(action, limit) {
  return (req, res, next) => {
    const email = address(req.body?.email);
    const subject = req.user?._id.toString() || (action === "login" ? req.ip + ":" + email : email);
    if (exceeded(action + ":ip:" + req.ip, 100) ||
        (subject && limit && exceeded(action + ":subject:" + digest(subject), limit))) {
      return res.status(429).json({ message: "Too many requests. Try again later." });
    }
    next();
  };
}

module.exports = { digest, code, tokenOK, nameOK, address, audit, invalid, fields, requireMail, throttle };
