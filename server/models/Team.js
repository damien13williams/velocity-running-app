const mongoose = require("mongoose");

const teamSchema = new mongoose.Schema(
  {
    workspace: { type: mongoose.Schema.Types.ObjectId, ref: "Workspace", index: true },
    name: {
      type: String,
      required: true,
      trim: true,
    },

    description: {
      type: String,
      default: "",
      trim: true,
    },

    coach: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    athletes: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],

    rosterRevision: { type: Number, select: false },
    plannerRevision: { type: Number, select: false },
    trainingGroups: [{
      name: { type: String, trim: true, required: true, maxlength: 60 },
      athletes: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    }],

    joinCode: {
      type: String,
      required: true,
      unique: true,
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model("Team", teamSchema);