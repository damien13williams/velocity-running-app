const mongoose = require("mongoose");

const raceSchema = new mongoose.Schema({
  athlete: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  event: { type: String, required: true, trim: true, maxlength: 60 },
  date: { type: String, required: true },
  timeSeconds: { type: Number, required: true, min: 0.001 },
  verified: { type: Boolean, default: false },
  archived: { type: Boolean, default: false },
  history: [{ _id: false, event: String, date: String, timeSeconds: Number,
    verified: Boolean, archived: Boolean, editedAt: Date }],
}, { timestamps: true, optimisticConcurrency: true });

raceSchema.index({ athlete: 1, date: -1 });
module.exports = mongoose.model("Race", raceSchema);
