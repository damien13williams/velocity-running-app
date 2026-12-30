// Operator-only enrollment issuance. Run against an explicitly approved isolated replica.
// The generated one-use token is saved to a new mode-0600 file, never logged.
const mongoose = require("mongoose");
const { randomBytes, createHash } = require("node:crypto");
const { writeFile } = require("node:fs/promises");
const PilotBootstrap = require("../models/PilotBootstrap");
const { address } = require("../services/identity");
const [emailArg, output] = process.argv.slice(2);
async function run() {
  const email = address(emailArg);
  if (process.env.VELOCITY_BOOTSTRAP_APPROVED !== "true" || !process.env.MONGO_URI || !email || !output) {
    throw new Error("Explicit pilot bootstrap approval, email, output file and isolated replica configuration are required.");
  }
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 10000 });
  await PilotBootstrap.init();
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const expiresAt = new Date(Date.now() + 86400000);
  const grant = await PilotBootstrap.create({ email, tokenHash, expiresAt });
  try {
    await writeFile(output, token + "\n", { mode: 0o600, flag: "wx" });
  } catch (error) {
    await PilotBootstrap.deleteOne({ _id: grant._id, usedAt: null });
    throw error;
  }
  console.log("One-time pilot enrollment issued. Deliver the private token file safely to the intended recipient.");
}
run().catch(() => { console.error("Pilot enrollment issuance failed."); process.exitCode = 1; }).finally(() => mongoose.disconnect());
