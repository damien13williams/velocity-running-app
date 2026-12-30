const express = require("express");
const cors = require("cors");

const userRoutes = require("./routes/userRoutes");
const teamRoutes = require("./routes/teamRoutes");
const workoutRoutes = require("./routes/workoutRoutes");

const app = express();
const { isHosted, pilotEnabled, trustedProxies } = require("./config/pilot");
const { readyForPilot } = require("./services/pilotReadiness");
app.set("trust proxy", trustedProxies());

app.disable("x-powered-by");
app.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
app.get("/health/live", (req, res) => res.sendStatus(200));
app.get("/health/ready", async (req, res) => {
  const connection = require("mongoose").connection;
  if (connection.readyState !== 1) return res.sendStatus(503);
  try {
    const hello = await connection.db.admin().command({ hello: 1 }, { timeoutMS: 2500 });
    if (!hello.setName || !hello.isWritablePrimary) return res.sendStatus(503);
    if (pilotEnabled() && !(await readyForPilot())) return res.sendStatus(503);
    return res.sendStatus(200);
  } catch {
    return res.sendStatus(503);
  }
});
app.use("/api", (req, res, next) => {
  if (isHosted() && !req.secure) return res.status(403).json({ message: "HTTPS required." });
  next();
});
app.use(cors(require("./config/cors")()));
app.use(express.json());

// Test route
app.get("/", (req, res) => {
  res.json({
    message: "Velocity API is running",
  });
});

// User routes
app.use("/api/users", userRoutes);

// Team routes
app.use("/api/teams", teamRoutes);
app.use("/api", require("./routes/profileRoutes"));

app.use("/api/workouts", workoutRoutes);

app.use("/api/dashboard", require("./routes/dashboardRoutes"));

app.use("/api/planner", require("./routes/plannerRoutes"));
app.use("/api/workout-templates", require("./routes/workoutTemplateRoutes"));

// Parser errors may contain credentials or token-bearing input.
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status = [400, 413, 415].includes(error.status) ? error.status : 500;
  res.status(status).json({ message: status === 500 ? "Request failed." : "Invalid request." });
});

module.exports = app;
