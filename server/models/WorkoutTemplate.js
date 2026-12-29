const mongoose = require("mongoose");
const { planFields } = require("../services/trainingPlan");

const schema = new mongoose.Schema({
  ...planFields,
  workspace: { type: mongoose.Schema.Types.ObjectId, ref: "Workspace", index: true },
  owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  tags: [{ type: String, maxlength: 40 }],
  archived: { type: Boolean, default: false },
}, { timestamps: true });

schema.index({ owner: 1, archived: 1, title: 1 });
module.exports = mongoose.model("WorkoutTemplate", schema);
