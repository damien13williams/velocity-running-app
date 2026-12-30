const path = require("node:path");

require("dotenv").config({ path: path.join(__dirname, ".env"), quiet: true });

const { validateHosted, pilotEnabled, listenHost } = require("./config/pilot");
const { readyForPilot } = require("./services/pilotReadiness");
const mail = require("./services/mail");
const connectDB = require("./config/db");

const PORT = process.env.PORT || 5009;

async function start() {
  if (!process.env.MONGO_URI?.trim() || !process.env.JWT_SECRET?.trim()) {
    console.error("Velocity requires MongoDB and JWT configuration before startup.");
    process.exitCode = 1;
    return;
  }

  let app;
  try {
    validateHosted();
    if (pilotEnabled() && !mail.available()) throw new Error("Pilot mail delivery is unavailable.");
    app = require("./app");
  } catch {
    console.error("Velocity pilot configuration is incomplete. Check the deployment checklist.");
    process.exitCode = 1;
    return;
  }
  await connectDB();
  if (pilotEnabled() && !(await readyForPilot())) {
    console.error("Velocity pilot database readiness or migration check failed.");
    await require("mongoose").disconnect();
    process.exitCode = 1;
    return;
  }
  const server = app.listen(PORT, listenHost());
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
