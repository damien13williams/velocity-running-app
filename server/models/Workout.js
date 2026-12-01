
const mongoose = require("mongoose");
const { planFields, scheduleFields } = require("../services/trainingPlan");

const workoutSchema = new mongoose.Schema(
  {
    plannerRevision: { type: Number, select: false },
    archived: { type: Boolean, default: false },
    team: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Team",
      required: true,
    },
    coach: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    ...planFields,
    ...scheduleFields,
    scheduledDate: {
      type: Date,
      required: true,
    },
  },
  { timestamps: true }
);

workoutSchema.index({ team: 1, scheduledDate: 1 });

module.exports = mongoose.model("Workout", workoutSchema);
