const { createHmac } = require("node:crypto");
const mongoose = require("mongoose");
const RateLimitBucket = require("../models/RateLimitBucket");

const WINDOW_MS = 15 * 60 * 1000;
const DEFAULT_IP_LIMIT = 100;
// Domain-separated keyed digests protect low-entropy account/IP values from offline guessing.
// Every API instance uses the same deployment secret; key rotation resets the current window.
function bucketId(action, type, identity, window) {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("Rate limiter key unavailable");
  return createHmac("sha256", secret)
    .update(JSON.stringify(["velocity-rate-limit-v1", action, type, identity, window])).digest("hex");
}

async function increment(_id, expiresAt) {
  const filter = { _id };
  const opts = { returnDocument: "after", projection: { count: 1 }, timeoutMS: 2000 };
  const update = { $inc: { count: 1 }, $setOnInsert: { expiresAt } };
  try {
    return (await RateLimitBucket.findOneAndUpdate(filter, update, { ...opts, upsert: true, setDefaultsOnInsert: false }).lean()).count;
  } catch (error) {
    // An upsert race may encounter an already-inserted unique key; increment it once.
    if (error.code !== 11000) throw error;
    const existing = await RateLimitBucket.findOneAndUpdate(filter, update, opts).lean();
    if (!existing) throw error;
    return existing.count;
  }
}

function rateLimiter(action, limit, { normalizeAddress, validToken }) {
  return async (req, res, next) => {
    const now = Date.now();
    const window = Math.floor(now / WINDOW_MS);
    const end = (window + 1) * WINDOW_MS;
    const units = [["ip", req.ip, DEFAULT_IP_LIMIT]];
    const email = normalizeAddress(req.body?.email);
    const user = req.user?._id?.toString();
    const token = req.body?.token || req.body?.enrollmentToken;
    if (email && limit) units.push(["account", email, limit]);
    if (user && limit) units.push(["user", user, limit]);
    if (validToken(token)) units.push(["token", token, limit || 10]);
    try {
      if (mongoose.connection.readyState !== 1 || !req.ip) throw new Error("Rate limiter unavailable");
      // Sequential admission caps attacker-created secondary buckets once IP is throttled.
      for (const [type, id, cap] of units) {
        const count = await increment(bucketId(action, type, id, window), new Date(end + WINDOW_MS));
        if (count > cap) {
          res.set("Retry-After", String(Math.max(1, Math.ceil((end - now) / 1000))));
          return res.status(429).json({ message: "Too many requests. Try again later." });
        }
      }
    } catch {
      res.set("Retry-After", "5");
      return res.status(503).json({ message: "Request temporarily unavailable. Try again later." });
    }
    next();
  };
}
module.exports = { rateLimiter, bucketId, WINDOW_MS };
