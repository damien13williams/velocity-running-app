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

// Mongo-backed admission is shared across replicas; no process-local fallback.
function throttle(action, limit) {
  return require("./rateLimit").rateLimiter(action, limit, { normalizeAddress: address, validToken: tokenOK });
}

module.exports = { digest, code, tokenOK, nameOK, address, audit, invalid, fields, requireMail, throttle };
