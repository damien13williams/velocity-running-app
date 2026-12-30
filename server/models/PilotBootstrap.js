const mongoose = require("mongoose");
const schema = new mongoose.Schema({
  email: { type: String, required: true, lowercase: true, trim: true },
  tokenHash: { type: String, required: true, unique: true, select: false },
  expiresAt: { type: Date, required: true },
  usedAt: Date,
  claimedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  revokedAt: Date,
}, { timestamps: true });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
module.exports = mongoose.model("PilotBootstrap", schema);
