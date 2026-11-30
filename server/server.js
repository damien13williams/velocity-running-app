const path = require("node:path");

require("dotenv").config({ path: path.join(__dirname, ".env"), quiet: true });

const app = require("./app");
const connectDB = require("./config/db");

const PORT = process.env.PORT || 5009;

async function start() {
  if (!process.env.MONGO_URI?.trim() || !process.env.JWT_SECRET?.trim()) {
    console.error("Velocity requires MongoDB and JWT configuration before startup.");
    process.exitCode = 1;
    return;
  }

  await connectDB();

  const server = app.listen(PORT);
  server.on("listening", () => {
    console.log(`Velocity server running on port ${PORT}`);
  });

  server.on("error", (error) => {
    if (error.code === "EADDRINUSE") {
      console.error(`Cannot start Velocity. Port ${PORT} is already in use.`);
    } else {
      console.error("Could not start the Velocity API.");
    }
    process.exit(1);
  });
}

start();
