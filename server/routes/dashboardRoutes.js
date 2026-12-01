const express = require("express");
const protect = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");
const Team = require("../models/Team");
const Workout = require("../models/Workout");
const Assignment = require("../models/WorkoutAssignment");

const router = express.Router();
const Target = require("../models/WeeklyMileageTarget");
const { planFields, scheduleFields, overrides, dateRange, validId } = require("../services/trainingPlan");
const planKeys = [...Object.keys(planFields), ...Object.keys(scheduleFields)];
const overrideKeys = Object.keys(overrides);
const workoutFields = ["team", "coach", "scheduledDate", "archived", ...planKeys].join(" ");
const assignmentFields = ["workout athlete status actualDistanceKm durationSeconds rpe notes submittedAt completedAt updatedAt", ...overrideKeys].join(" ");

async function dashboard(req, res) {
  const { from, through, team: teamId } = req.query;
  const scheduledDate = dateRange(from, through);
  const coach = req.user.role === "coach";

  if (!scheduledDate) {
    return res.status(400).json({ message: "Choose a valid dashboard date range of up to 456 days." });
  }
  if (teamId !== undefined && (!coach || !validId(teamId))) {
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

  if (coach) {
    const ids = teams.filter((team) => !teamId || String(team._id) === teamId.toLowerCase()).map((team) => team._id);
    const workouts = await Workout.find({ team: { $in: ids }, scheduledDate })
      .select(workoutFields).sort({ scheduledDate: 1, _id: 1 }).lean();
    const [assignments, targets] = await Promise.all([
      Assignment.find({ workout: { $in: workouts.map((item) => item._id) } })
        .select(assignmentFields).populate("athlete", "firstName lastName").lean(),
      Target.find({ team: { $in: ids }, week: scheduledDate, distanceKm: { $ne: null } }).lean(),
    ]);
    return res.json({ teams, workouts, assignments, targets });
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
      "workout._id": 1, "workout.team": 1, "workout.coach": 1,
      "workout.scheduledDate": 1, "workout.archived": 1,
      ...Object.fromEntries(planKeys.map((key) => [`workout.${key}`, 1])),
      ...Object.fromEntries(overrideKeys.map((key) => [key, 1])),
    } },
  ]);
  const membership = teams.map(({ athletes, trainingGroups, ...team }) => ({
    ...team, memberCount: athletes.length,
    group: trainingGroups?.find((group) => group.athletes.some((id) => String(id) === String(req.user._id)))?.name,
  }));
  const targets = await Target.find({ team: { $in: teams.map(({ _id }) => _id) },
    athlete: req.user._id, week: scheduledDate, distanceKm: { $ne: null } }).lean();
  return res.json({ teams: membership, assignments, targets });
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
