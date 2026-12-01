const mongoose = require("mongoose");
const Team = require("../models/Team");
const User = require("../models/User");
const Workout = require("../models/Workout");
const WorkoutAssignment = require("../models/WorkoutAssignment");

const { validId, validNumber, validateWorkout, validateOverrides, selectRoster } = require("../services/trainingPlan");
const submissionStatuses = ["completed", "missed", "skipped"];
const requestError = (status, message) => Object.assign(new Error(message), { status });

async function lockWorkout(id, session) {
  const workout = await Workout.findOneAndUpdate({ _id: id }, { $inc: { plannerRevision: 1 } },
    { new: true, timestamps: false, session });
  if (!workout) throw requestError(404, "Workout not found.");
  return workout;
}

async function ownedTeam(req, res, teamId) {
  if (!validId(teamId)) {
    res.status(400).json({ message: "Invalid team ID" });
    return null;
  }
  const team = await Team.findById(teamId);
  if (!team) {
    res.status(404).json({ message: "Team not found" });
    return null;
  }
  if (!team.coach.equals(req.user._id)) {
    res.status(403).json({ message: "Access denied" });
    return null;
  }
  return team;
}

async function resolveAthletes(req, res, team) {
  const selection = selectRoster(team, req.body ?? {});
  if (selection.error) {
    res.status(400).json({ message: selection.error });
    return null;
  }

  const athletes = await User.find({ _id: { $in: selection.ids }, role: "athlete" }).select("_id").lean();
  if (!athletes.length) {
    res.status(400).json({ message: "Select at least one eligible athlete" });
    return null;
  }
  return athletes.map((athlete) => athlete._id);
}

const createWorkout = async (req, res) => {
  const { error, fields } = validateWorkout(req.body ?? {});
  if (error) return res.status(400).json({ message: error });

  const team = await ownedTeam(req, res, req.body?.teamId);
  if (!team) return;
  const hasSelection = Object.hasOwn(req.body, "athleteIds") || Object.hasOwn(req.body, "wholeTeam") || Object.hasOwn(req.body, "groupIds");
  const athletes = hasSelection ? await resolveAthletes(req, res, team) : [];
  if (!athletes) return;

  const definition = { ...fields, team: team._id, coach: req.user._id };
  const result = await mongoose.connection.transaction(async (session) => {
    // Coordinate destination writes with whole-week copies.
    const lock = await Team.updateOne({ _id: team._id, coach: req.user._id, ...(athletes.length && { athletes: { $all: athletes } }) },
      { $inc: { plannerRevision: 1 } }, { timestamps: false, session });
    if (!lock.matchedCount) throw requestError(409, "The team roster changed. Reload and try again.");
    const [workout] = await Workout.create([definition], { session });
    const assignments = athletes.length ? await WorkoutAssignment.insertMany(
      athletes.map((athlete) => ({ workout: workout._id, athlete })), { session }
    ) : [];
    return { workout, assignments };
  });
  return res.status(201).json({ message: athletes.length ? "Workout assigned successfully" : "Workout created successfully", ...result });
};

async function ownedWorkout(req, res) {
  if (!validId(req.params.id)) {
    res.status(400).json({ message: "Invalid workout ID" });
    return null;
  }
  const workout = await Workout.findById(req.params.id);
  if (!workout) {
    res.status(404).json({ message: "Workout not found" });
    return null;
  }
  const team = await ownedTeam(req, res, String(workout.team));
  return team ? { workout, team } : null;
}

const updateWorkout = async (req, res) => {
  const owned = await ownedWorkout(req, res);
  if (!owned) return;
  const { workout } = owned;
  const { archived, confirmArchive, ...changes } = req.body ?? {};
  if (archived !== undefined && typeof archived !== "boolean") {
    return res.status(400).json({ message: "Invalid archive status" });
  }
  const result = await mongoose.connection.transaction(async (session) => {
    const current = await lockWorkout(workout._id, session);
    const { error, fields } = validateWorkout({
      ...current.toObject(),
      scheduledDate: current.scheduledDate.toISOString(),
      ...changes,
    });
    if (error) throw requestError(400, error);
    const updates = Object.fromEntries(Object.entries(fields).filter(([key]) => Object.hasOwn(changes, key)));
    const historical = await WorkoutAssignment.exists({ workout: workout._id, status: { $ne: "assigned" } }).session(session);
    if (historical && Object.keys(updates).length) {
      throw requestError(409, "This workout has submissions. Duplicate it to change the plan.");
    }
    if (historical && archived === true && confirmArchive !== true) {
      throw requestError(409, "Confirm cancellation of this workout with submissions.");
    }
    if (archived !== undefined) updates.archived = archived;
    current.set(updates);
    await current.save({ session });
    return current;
  });
  return res.json({ workout: result });
};

const assignWorkout = async (req, res) => {
  const owned = await ownedWorkout(req, res);
  if (!owned) return;
  const { workout, team } = owned;
  if (workout.archived) return res.status(409).json({ message: "Restore this workout before assigning it" });

  const athletes = await resolveAthletes(req, res, team);
  if (!athletes) return;
  await mongoose.connection.transaction(async (session) => {
    const current = await lockWorkout(workout._id, session);
    if (current.archived) throw requestError(409, "Restore this workout before assigning it.");
    const now = new Date();
    await WorkoutAssignment.bulkWrite(athletes.map((athlete) => ({ updateOne: {
      filter: { workout: workout._id, athlete },
      update: { $setOnInsert: { status: "assigned", createdAt: now, updatedAt: now } },
      upsert: true, timestamps: false,
    } })), { session });
  });
  return res.json({ message: "Workout assigned" });
};

const submitWorkout = async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ message: "Invalid assignment ID" });

  const { status, actualDistanceKm = null, durationSeconds = null, rpe = null, notes = "" } = req.body ?? {};
  if (!submissionStatuses.includes(status) || !validNumber(actualDistanceKm) ||
      !validNumber(durationSeconds) || (durationSeconds !== null && !Number.isInteger(durationSeconds)) ||
      !validNumber(rpe, 1, 10) || typeof notes !== "string") {
    return res.status(400).json({ message: "Enter a valid status, distance, duration in whole seconds, RPE from 1 to 10, and notes" });
  }
  if (status === "completed" && [actualDistanceKm, durationSeconds, rpe].includes(null)) {
    return res.status(400).json({ message: "Distance, duration, and RPE are required for completed workouts" });
  }

  const filter = { _id: req.params.id, athlete: req.user._id };
  const existing = await WorkoutAssignment.findOne(filter).select("workout").lean();
  if (!existing) return res.status(404).json({ message: "Assignment not found" });

  const assignment = await mongoose.connection.transaction(async (session) => {
    // Taking the same lock as plan edits prevents a save from moving a workout as its first log arrives.
    const workout = await lockWorkout(existing.workout, session);
    if (workout.archived) throw requestError(409, "This workout is archived.");
    const previous = await WorkoutAssignment.findOne(filter).session(session).lean();
    if (!previous) throw requestError(404, "Assignment not found.");
    const now = new Date();
    return WorkoutAssignment.findOneAndUpdate(
      filter,
      { status, actualDistanceKm, durationSeconds, rpe, notes: notes.trim(),
        submittedAt: now, completedAt: status === "completed" ? previous.completedAt || now : null },
      { new: true, runValidators: true, session }
    );
  });
  return res.json({ assignment });
};

// Coach retrieves workouts for one of their teams
const getTeamWorkouts = async (req, res) => {
  try {
    const { teamId } = req.params;
    if (!(await ownedTeam(req, res, teamId))) return;

    const workouts = await Workout.find({ team: teamId })
      .sort({ scheduledDate: -1 })
      .lean();

    const assignments = await WorkoutAssignment.find({
      workout: { $in: workouts.map((w) => w._id) },
    })
      .populate("athlete", "firstName lastName email")
      .lean();

    const assignmentsByWorkout = new Map();

    for (const assignment of assignments) {
      const key = assignment.workout.toString();
      if (!assignmentsByWorkout.has(key)) {
        assignmentsByWorkout.set(key, []);
      }
      assignmentsByWorkout.get(key).push(assignment);
    }

    const results = workouts.map((workout) => ({
      ...workout,
      assignments:
        assignmentsByWorkout.get(workout._id.toString()) || [],
    }));

    return res.status(200).json({ workouts: results });
  } catch (error) {
    console.error("Get team workouts error:", error.name);
    return res.status(500).json({
      message: "Failed to retrieve team workouts",
    });
  }
};

// Athlete retrieves their own assigned workouts
const getMyWorkouts = async (req, res) => {
  try {
    const assignments = await WorkoutAssignment.find({
      athlete: req.user._id,
    })
      .populate({
        path: "workout",
        populate: [
          { path: "team", select: "name" },
          { path: "coach", select: "firstName lastName" },
        ],
      })
      .lean();

    const results = assignments
      .filter((assignment) => assignment.workout)
      .sort((a, b) => {
        const time = (workout) => workout.scheduledTime || ({ am: "00:00", pm: "12:00" })[workout.session] || "24:00";
        return a.workout.scheduledDate.toISOString().slice(0, 10).localeCompare(b.workout.scheduledDate.toISOString().slice(0, 10)) ||
          time(a.workout).localeCompare(time(b.workout));
      });

    return res.status(200).json({
      assignments: results,
    });
  } catch (error) {
    console.error("Get my workouts error:", error.name);
    return res.status(500).json({
      message: "Failed to retrieve assigned workouts",
    });
  }
};

async function updateOverrides(req, res) {
  const { id } = req.params;
  const updates = validateOverrides(req.body ?? {});
  if (!validId(id) || !updates) return res.status(400).json({ message: "Invalid assignment overrides." });
  const entry = await WorkoutAssignment.findById(id).populate("workout");
  if (!entry?.workout) return res.status(404).json({ message: "Assignment not found." });
  const team = await ownedTeam(req, res, String(entry.workout.team));
  if (!team) return;
  if (!team.athletes.some((athlete) => athlete.equals(entry.athlete))) {
    return res.status(404).json({ message: "Athlete is no longer on this team." });
  }
  if (entry.workout.archived) return res.status(409).json({ message: "Restore the workout before editing assignments." });
  const assignment = await mongoose.connection.transaction(async (session) => {
    const current = await lockWorkout(entry.workout._id, session);
    if (current.archived) throw requestError(409, "Restore the workout before editing assignments.");
    const updated = await WorkoutAssignment.findOneAndUpdate({ _id: id, status: "assigned" },
      { $set: updates }, { new: true, runValidators: true, session });
    if (!updated) throw requestError(409, "Submitted workouts cannot be individualized.");
    return updated;
  });
  return res.json({ assignment });
}

module.exports = {
  createWorkout,
  getTeamWorkouts,
  getMyWorkouts,
  updateWorkout,
  assignWorkout,
  submitWorkout,
  updateOverrides,
  ownedTeam,
  resolveAthletes,
};
