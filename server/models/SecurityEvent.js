const mongoose = require("mongoose");
const schema = new mongoose.Schema({
  event: { type: String, required: true },
  actor: mongoose.Schema.Types.ObjectId,
  resource: mongoose.Schema.Types.ObjectId,
  at: { type: Date, default: Date.now },
});
module.exports = mongoose.model("SecurityEvent", schema);
