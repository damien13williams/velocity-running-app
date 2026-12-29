const mongoose = require("mongoose");

const noteSchema = new mongoose.Schema({
  team: { type: mongoose.Schema.Types.ObjectId, ref: "Team", required: true, immutable: true },
  athlete: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  author: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  text: { type: String, trim: true, required: true, maxlength: 4000 },
  history: [{ _id: false, text: String, editedAt: Date }],
}, { timestamps: true, optimisticConcurrency: true });

noteSchema.index({ team: 1, athlete: 1, author: 1, updatedAt: -1 });
module.exports = mongoose.model("CoachNote", noteSchema);
