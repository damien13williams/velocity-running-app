const express = require("express");
const mongoose = require("mongoose");
const protect = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");
const Team = require("../models/Team");
const Workout = require("../models/Workout");
const Assignment = require("../models/WorkoutAssignment");

const router = express.Router();
const dayMs = 86400000;

function parseDay(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(value);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value ? date : null;
}

const workoutFields = "team coach title description type scheduledDate plannedDistanceKm archived";
const assignmentFields = "workout athlete status actualDistanceKm durationSeconds rpe notes submittedAt completedAt updatedAt";

async function dashboard(req, res) {
  const { from, through, team: teamId } = req.query;
  const start = parseDay(from);
  const end = parseDay(through);
  const coach = req.user.role === "coach";

  if (!start || !end || end < start || (end - start) / dayMs > 455) {
    return res.status(400).json({ message: "Choose a valid dashboard date range of up to 456 days." });
  }
  if (teamId !== undefined && (!coach || typeof teamId !== "string" || !mongoose.isObjectIdOrHexString(teamId))) {
    return res.status(400).json({ message: "Choose a valid team." });
  }

  const teams = await Team.find(coach ? { coach: req.user._id } : { athletes: req.user._id })
    .select(coach ? "name athletes trainingGroups" : "name coach athletes trainingGroups")
    .populate(coach ? "athletes" : "coach", "firstName lastName role")
    .sort({ name: 1 })
    .lean();

  if (teamId && !teams.some((team) => String(team._id) === teamId.toLowerCase())) {
    return res.status(404).json({ message: "Team not found." });
  }

  const scheduledDate = { $gte: start, $lt: new Date(+end + dayMs) };
  if (coach) {
    const ids = teams.filter((team) => !teamId || String(team._id) === teamId.toLowerCase()).map((team) => team._id);
    const workouts = await Workout.find({ team: { $in: ids }, scheduledDate })
      .select(workoutFields).sort({ scheduledDate: 1, _id: 1 }).lean();
    const assignments = await Assignment.find({ workout: { $in: workouts.map((item) => item._id) } })
      .select(assignmentFields).populate("athlete", "firstName lastName").lean();
    return res.json({ teams, workouts, assignments });
  }

  // Match scheduled dates inside the join so only the athlete's requested history leaves MongoDB.
  const assignments = await Assignment.aggregate([
    { $match: { athlete: req.user._id } },
    { $lookup: {
      from: Workout.collection.name,
      localField: "workout",
      foreignField: "_id",
      pipeline: [{ $match: { scheduledDate } }],
      as: "workout",
    } },
    { $unwind: "$workout" },
    { $sort: { "workout.scheduledDate": 1, _id: 1 } },
    { $project: { athlete: 1, status: 1, actualDistanceKm: 1, durationSeconds: 1, rpe: 1, notes: 1,
      submittedAt: 1, completedAt: 1, updatedAt: 1,
      "workout._id": 1, "workout.team": 1, "workout.coach": 1, "workout.title": 1,
      "workout.description": 1, "workout.type": 1, "workout.scheduledDate": 1,
      "workout.plannedDistanceKm": 1, "workout.archived": 1,
    } },
  ]);
  const membership = teams.map(({ athletes, trainingGroups, ...team }) => ({
    ...team, memberCount: athletes.length,
    group: trainingGroups?.find((group) => group.athletes.some((id) => String(id) === String(req.user._id)))?.name,
  }));
  return res.json({ teams: membership, assignments });
}

for (const role of ["athlete", "coach"]) {
  router.get(`/${role}`, protect, authorizeRoles(role), dashboard);
}

router.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  console.error("Dashboard request failed", error.name);
  return res.status(500).json({ message: "Unable to load the training dashboard." });
});

module.exports = router;
