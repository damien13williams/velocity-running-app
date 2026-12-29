const express = require("express");
const mongoose = require("mongoose");
const protect = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");
const { onRoster, ownedTeam, lockTeam } = require("../services/teamAccess");
const User = require("../models/User");
const Workout = require("../models/Workout");
const Assignment = require("../models/WorkoutAssignment");
const Target = require("../models/WeeklyMileageTarget");
const { resolveAthletes } = require("../controllers/workoutController");
const { validId, monday, validNumber, dayMs, buildCopies, workoutKey, overrides } = require("../services/trainingPlan");

const router = express.Router();
router.use(protect, authorizeRoles("coach"));

router.put("/mileage-targets", async (req, res) => {
  const { teamId, athleteId, week: day, distanceKm } = req.body ?? {};
  const week = monday(day);
  if (!week || !validId(athleteId) || !validNumber(distanceKm)) {
    return res.status(400).json({ message: "Choose an athlete, a Monday, and a nonnegative mileage target." });
  }
  const team = await ownedTeam(req, res, teamId);
  if (!team) return;
  if (!onRoster(team, athleteId) || !(await User.exists({ _id: athleteId, role: "athlete" }))) {
    return res.status(404).json({ message: "Athlete is not on this team's roster." });
  }
  const target = await mongoose.connection.transaction(async (session) => {
    await lockTeam(team._id, req.user, session, [athleteId]);
    return Target.findOneAndUpdate({ team: team._id, athlete: athleteId, week },
      { $set: { distanceKm } }, { upsert: true, returnDocument: "after", runValidators: true, session });
  });
  return res.json({ target });
});

router.post("/duplicate-week", async (req, res) => {
  const { sourceTeamId, teamId, sourceWeek: source, destinationWeek: destination, workoutIds,
    conflictPolicy = "reject", sourceGroupId } = req.body ?? {};
  const sourceWeek = monday(source);
  const destinationWeek = monday(destination);
  if (!sourceWeek || !destinationWeek || !Array.isArray(workoutIds) || !workoutIds.length || workoutIds.length > 100 ||
      workoutIds.some((id) => !validId(id)) || (sourceGroupId !== undefined && !validId(sourceGroupId)) ||
      !["reject", "skip", "allow"].includes(conflictPolicy)) {
    return res.status(400).json({ message: "Choose two Mondays and up to 100 source workouts." });
  }
  const sourceTeam = await ownedTeam(req, res, sourceTeamId);
  if (!sourceTeam) return;
  const team = await ownedTeam(req, res, teamId);
  if (!team) return;
  const athletes = await resolveAthletes(req, res, team);
  if (!athletes) return;

  const ids = [...new Set(workoutIds.map((id) => id.toLowerCase()))];
  const start = { $gte: sourceWeek, $lt: new Date(+sourceWeek + 7 * dayMs) };
  const workouts = await Workout.find({ _id: { $in: ids }, team: sourceTeam._id,
    scheduledDate: start, archived: { $ne: true } }).lean();
  if (workouts.length !== ids.length) return res.status(400).json({ message: "Select active workouts from the source week." });
  if (sourceGroupId) {
    const group = sourceTeam.trainingGroups.id(sourceGroupId);
    const members = group?.athletes.filter((id) => onRoster(sourceTeam, id));
    const matches = members && await Assignment.distinct("workout", { workout: { $in: ids }, athlete: { $in: members } });
    if (!matches || matches.length !== ids.length) {
      return res.status(400).json({ message: "Select workouts assigned to the source group's current members." });
    }
  }
  const sharedAthletes = athletes.filter((id) => onRoster(sourceTeam, id));
  const settings = await Assignment.find({ workout: { $in: ids }, athlete: { $in: sharedAthletes } })
    .select(["workout", "athlete", ...Object.keys(overrides)].join(" ")).lean();
  const bySource = new Map(settings.map((item) => [`${item.workout}:${item.athlete}`, item]));
  const copies = buildCopies(workouts, sourceWeek, destinationWeek, team._id, req.user._id, athletes, bySource);

  try {
    const result = await mongoose.connection.transaction(async (session) => {
      // Serialize copies into the same team so conflict checks see earlier successful copies.
      if (!sourceTeam._id.equals(team._id)) {
        await lockTeam(sourceTeam._id, req.user, session, sharedAthletes);
      }
      await lockTeam(team._id, req.user, session, athletes);
      const existing = await Workout.find({ team: team._id, archived: { $ne: true },
        scheduledDate: { $gte: destinationWeek, $lt: new Date(+destinationWeek + 7 * dayMs) } })
        .select("title scheduledDate session scheduledTime").session(session).lean();
      const seen = new Set(existing.map(workoutKey));
      const conflicts = [];
      const chosen = copies.filter(({ workout }) => {
        const key = workoutKey(workout);
        if (seen.has(key)) {
          conflicts.push({ title: workout.title, scheduledDate: workout.scheduledDate, session: workout.session, scheduledTime: workout.scheduledTime });
          return conflictPolicy === "allow";
        }
        seen.add(key);
        return true;
      });
      if (conflicts.length && conflictPolicy === "reject") {
        throw Object.assign(new Error("Potential duplicates found. Skip conflicts or explicitly keep both."), { status: 409, conflicts });
      }
      if (chosen.length) {
        await Workout.insertMany(chosen.map(({ workout }) => workout), { session });
        await Assignment.insertMany(chosen.flatMap(({ assignments }) => assignments), { session });
      }
      return { copied: chosen.length, skipped: copies.length - chosen.length };
    });
    return res.status(201).json(result);
  } catch (error) {
    if (error.status === 409) return res.status(409).json({ message: error.message, conflicts: error.conflicts });
    throw error;
  }
});

router.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if ([404, 409].includes(error.status)) return res.status(error.status).json({ message: error.message });
  console.error("Planner request failed", error.name);
  return res.status(500).json({ message: "Could not save planning changes." });
});
module.exports = router;
