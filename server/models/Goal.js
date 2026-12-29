const mongoose = require("mongoose");

const goalSchema = new mongoose.Schema({
  athlete: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  event: { type: String, required: true, trim: true, maxlength: 60 },
  targetDate: { type: String, required: true },
  targetSeconds: { type: Number, required: true, min: 0.001 },
  status: { type: String, enum: ["active", "completed", "archived"], default: "active" },
  history: [{ _id: false, event: String, targetDate: String, targetSeconds: Number,
    status: String, editedAt: Date }],
}, { timestamps: true, optimisticConcurrency: true });

goalSchema.index({ athlete: 1, targetDate: 1 });
module.exports = mongoose.model("Goal", goalSchema);
