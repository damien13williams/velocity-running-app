const mongoose = require("mongoose");
const { ObjectId } = mongoose.Schema.Types;
const schema = new mongoose.Schema({
  workspace: { type: ObjectId, required: true, ref: "Workspace", index: true },
  team: { type: ObjectId, required: true, ref: "Team" },
  issuedBy: { type: ObjectId, required: true, ref: "User" },
  email: { type: String, required: true },
  role: { type: String, enum: ["coach", "assistant", "athlete"], required: true },
  tokenHash: { type: String, select: false, required: true, unique: true },
  expiresAt: { type: Date, required: true },
  acceptedAt: Date,
  revokedAt: Date,
}, { timestamps: true });
module.exports = mongoose.model("Invitation", schema);
