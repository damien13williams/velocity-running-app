
const mongoose = require("mongoose");

const workoutAssignmentSchema = new mongoose.Schema(
  {
    workout: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Workout",
      required: true,
    },
    athlete: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    status: {
      type: String,
      enum: ["assigned", "completed", "missed", "skipped"],
      default: "assigned",
    },
    actualDistanceKm: {
      type: Number,
      min: 0,
      default: null,
    },
    durationSeconds: {
      type: Number,
      min: 0,
      default: null,
    },
    rpe: {
      type: Number,
      min: 1,
      max: 10,
      default: null,
    },
    notes: {
      type: String,
      default: "",
    },
    completedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

workoutAssignmentSchema.index(
  { workout: 1, athlete: 1 },
  { unique: true }
);

module.exports = mongoose.model(
  "WorkoutAssignment",
  workoutAssignmentSchema
);
