const mongoose = require("mongoose");

const schema = new mongoose.Schema({
  team: { type: mongoose.Schema.Types.ObjectId, ref: "Team", required: true },
  athlete: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  week: { type: Date, required: true },
  distanceKm: { type: Number, min: 0, default: null },
}, { timestamps: true });

schema.index({ team: 1, week: 1, athlete: 1 }, { unique: true });
schema.index({ athlete: 1, week: 1 });
module.exports = mongoose.model("WeeklyMileageTarget", schema);
