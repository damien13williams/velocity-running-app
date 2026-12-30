const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    firstName: {
      type: String,
      required: true,
      trim: true,
    },

    lastName: {
      type: String,
      required: true,
      trim: true,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },

    pendingSignup: { type: Boolean, select: false },
    pilotEnrollment: { type: new mongoose.Schema({
      kind: { type: String, enum: ["invitation", "bootstrap"], required: true },
      reference: { type: mongoose.Schema.Types.ObjectId, required: true },
    }, { _id: false }), select: false },
    verifiedAt: { type: Date, default: null, select: false },
    sessionVersion: { type: Number, default: 0, select: false },
    verificationTokenHash: { type: String, select: false, index: true, sparse: true },
    verificationExpiresAt: { type: Date, select: false },
    resetTokenHash: { type: String, select: false, index: true, sparse: true },
    resetExpiresAt: { type: Date, select: false },
    password: {
      select: false,
      type: String,
      required: true,
    },

    role: {
      type: String,
      enum: ["athlete", "coach", "admin"],
      default: "athlete",
    },
  },
  {
    timestamps: true,
  }
);

const User = mongoose.model("User", userSchema);

module.exports = User;