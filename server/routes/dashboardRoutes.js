const express = require("express");
const protect = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");
const Team = require("../models/Team");
const { teamRole, currentRoster, teamScope, athleteTeam, personalAssignments } = require("../services/teamAccess");
const Workout = require("../models/Workout");
const Assignment = require("../models/WorkoutAssignment");

const router = express.Router();
const Target = require("../models/WeeklyMileageTarget");
const { planKeys, overrideKeys, workoutFields, assignmentFields, dateRange, validId } = require("../services/trainingPlan");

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

  const teams = await Team.find(teamScope(req.user))
    .select(coach ? "workspace name athletes trainingGroups" : "workspace name coach athletes trainingGroups")
    .populate(coach ? "athletes" : "coach", "firstName lastName role")
    .sort({ name: 1 })
    .lean();

  if (req.workspace) await Promise.all(teams.map(async (team) => {
    await currentRoster(team);
    team.workspaceRole = teamRole(team, req.user);
  }));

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
      Target.find({ team: { $in: ids }, week: scheduledDate, distanceKm: { $ne: null } }).select("team week athlete distanceKm").lean(),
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
      "workout._id": 1, "workout.team": 1,
      "workout.scheduledDate": 1, "workout.archived": 1,
      ...Object.fromEntries(planKeys.map((key) => [`workout.${key}`, 1])),
      ...Object.fromEntries(overrideKeys.map((key) => [key, 1])),
    } },
  ]);
  const membership = teams.map((team) => {
    const { _id, name, coach, memberCount, trainingGroups } = athleteTeam(team, req.user._id);
    return { _id, name, coach, workspace: team.workspace, workspaceRole: team.workspaceRole, memberCount, group: trainingGroups[0]?.name };
  });
  const targets = await Target.find({ team: { $in: teams.map(({ _id }) => _id) },
    athlete: req.user._id, week: scheduledDate, distanceKm: { $ne: null } }).select("team week athlete distanceKm").lean();
  return res.json({ teams: membership, assignments: personalAssignments(assignments, teams, req.workspace), targets });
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
