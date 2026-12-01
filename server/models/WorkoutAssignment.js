
const mongoose = require("mongoose");
const { overrides } = require("../services/trainingPlan");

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
    ...overrides,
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
    submittedAt: { type: Date, default: null },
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

workoutAssignmentSchema.index({ athlete: 1 });

module.exports = mongoose.model(
  "WorkoutAssignment",
  workoutAssignmentSchema
);
