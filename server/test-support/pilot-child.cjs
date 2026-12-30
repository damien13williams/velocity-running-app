// Test helper only. Parent supplies synthetic replica URI and generated test key.
const mongoose = require("mongoose");
const { once } = require("node:events");
async function start() {
  if (process.env.NODE_ENV !== "test" || !process.send || !process.env.PILOT_TEST_URI?.startsWith("mongodb://127.0.0.1:")) process.exit(1);
  const app = require("../app");
  await mongoose.connect(process.env.PILOT_TEST_URI);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  process.send({ port: server.address().port });
  process.on("message", async (command) => {
    if (command === "disconnect") { await mongoose.disconnect(); process.send({ disconnected: true }); }
    if (command === "stop") { await new Promise(resolve => server.close(resolve)); await mongoose.disconnect(); process.exit(0); }
  });
}
start().catch(() => process.exit(1));
