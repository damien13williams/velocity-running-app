
const mongoose = require("mongoose");

const workoutSchema = new mongoose.Schema(
  {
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
    title: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      default: "",
      trim: true,
    },
    type: {
      type: String,
      enum: [
        "easy",
        "long_run",
        "tempo",
        "intervals",
        "recovery",
        "race",
        "cross_training",
        "rest",
        "other",
      ],
      default: "other",
    },
    scheduledDate: {
      type: Date,
      required: true,
    },
    plannedDistanceKm: {
      type: Number,
      min: 0,
      default: null,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Workout", workoutSchema);
