const express = require("express");
const cors = require("cors");

const userRoutes = require("./routes/userRoutes");
const teamRoutes = require("./routes/teamRoutes");
const workoutRoutes = require("./routes/workoutRoutes");

const app = express();

// Middleware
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

module.exports = app;