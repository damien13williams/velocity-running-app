const mongoose = require("mongoose");
const schema = new mongoose.Schema({
  workspace: { type: mongoose.Schema.Types.ObjectId, ref: "Workspace", required: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  role: { type: String, required: true, enum: ["owner", "coach", "assistant", "athlete"] },
  team: { type: mongoose.Schema.Types.ObjectId, ref: "Team", default: null,
    required() { return this.role !== "owner"; },
    validate(value) { return this.role !== "owner" || !value; } },
  active: { type: Boolean, default: true, required: true },
  revision: { type: Number, default: 0 },
  accessRevision: { type: Number, select: false },
}, { timestamps: true });
schema.index({ workspace: 1, user: 1, team: 1 }, { unique: true });
schema.index({ user: 1, active: 1 });
module.exports = mongoose.model("Membership", schema);
