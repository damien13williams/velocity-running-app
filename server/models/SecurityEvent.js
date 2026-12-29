const mongoose = require("mongoose");
const schema = new mongoose.Schema({
  event: { type: String, required: true },
  actor: mongoose.Schema.Types.ObjectId,
  resource: mongoose.Schema.Types.ObjectId,
  subject: mongoose.Schema.Types.ObjectId,
  previousHead: mongoose.Schema.Types.ObjectId,
  previousRole: String,
  nextRole: String,
  at: { type: Date, default: Date.now },
});
module.exports = mongoose.model("SecurityEvent", schema);
