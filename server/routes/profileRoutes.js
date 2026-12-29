const express = require("express");
const mongoose = require("mongoose");
const protect = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");
const User = require("../models/User");
const Team = require("../models/Team");
const Race = require("../models/Race");
const Goal = require("../models/Goal");
const CoachNote = require("../models/CoachNote");
const Workout = require("../models/Workout");
const Assignment = require("../models/WorkoutAssignment");
const Membership = require("../models/Membership");
const { teamRole, teamScope, lockTeam } = require("../services/teamAccess");
const { assignmentFields, workoutFields, validId } = require("../services/trainingPlan");
const { validateFields, cleanText, validateRecord, personalRecords } = require("../services/personalRecords");

const router = express.Router();
const athlete = authorizeRoles("athlete");
const raceFields = ["event", "date", "timeSeconds", "verified", "archived"];
const goalFields = ["event", "targetDate", "targetSeconds", "status"];
const noteFields = ["text", "history", "createdAt", "updatedAt"];
const view = (doc, fields) => Object.fromEntries(["_id", ...fields].map((key) => [key, doc[key]]));
const missing = (res) => res.status(404).json({ message: "Record not found." });

async function records(athleteId, self) {
  const history = self ? " history" : "";
  const [races, goals] = await Promise.all([
    Race.find({ athlete: athleteId, ...(!self && { archived: false }) })
      .select(raceFields.join(" ") + history).sort({ date: -1, _id: 1 }).lean(),
    Goal.find({ athlete: athleteId, ...(!self && { status: { $ne: "archived" } }) })
      .select(goalFields.join(" ") + history).sort({ targetDate: 1, _id: 1 }).lean(),
  ]);
  return { races, goals, prs: personalRecords(races).map((race) => view(race, raceFields)) };
}

router.use("/profile", protect, authorizeRoles("athlete", "coach"));
router.get("/profile", async (req, res) => {
  const own = req.user.role === "athlete" ? await records(req.user._id, true) : { races: [], goals: [], prs: [] };
  res.json({ profile: view(req.user, ["firstName", "lastName", "email", "role"]), ...own });
});

router.patch("/profile", async (req, res) => {
  const changes = validateFields(req.body, ["firstName", "lastName"]);
  for (const key of Object.keys(changes)) changes[key] = cleanText(changes[key], 60);
  const profile = await User.findByIdAndUpdate(req.user._id, { $set: changes }, { returnDocument: "after", runValidators: true })
    .select("firstName lastName email role");
  if (!profile) return missing(res);
  res.json({ profile });
});

for (const [key, Model, fields] of [["race", Race, raceFields], ["goal", Goal, goalFields]]) {
  const path = "/profile/" + key + "s";
  router.post(path, athlete, async (req, res) => {
    const values = validateRecord(req.body, Model === Race, true);
    const record = await Model.create({ ...values, athlete: req.user._id });
    res.status(201).json({ [key]: view(record, fields) });
  });

  router.patch(path + "/:id", athlete, async (req, res) => {
    if (!validId(req.params.id)) return res.status(400).json({ message: "Invalid record ID." });
    const changes = validateRecord(req.body, Model === Race, false);
    const record = await Model.findOne({ _id: req.params.id, athlete: req.user._id });
    if (!record) return missing(res);
    const previous = view(record, fields);
    record.set(changes);
    if (record.isModified()) {
      if (Model === Race && record.isModified(["date", "event", "timeSeconds"])) record.verified = false;
      record.history.push({ ...previous, editedAt: new Date() });
      await record.save();
    }
    res.json({ [key]: view(record, fields) });
  });
}

const detail = "/teams/:teamId/athletes/:athleteId";
router.use(detail, protect, authorizeRoles("coach"), async (req, res, next) => {
  const { teamId, athleteId } = req.params;
  if (![teamId, athleteId].every(validId)) return res.status(400).json({ message: "Invalid team or athlete ID." });
  const team = await Team.findOne({ _id: teamId, ...teamScope(req.user), athletes: athleteId }).select("workspace name coach").lean();
  if (!team) return missing(res);
  if (req.workspace) {
    if (teamRole(team, req.user) === "assistant" && req.path !== "/") {
      return res.status(403).json({ message: "Private notes require coaching access." });
    }
    if (!(await Membership.exists({ workspace: team.workspace, team: teamId, active: true, role: "athlete", user: athleteId }))) {
      return missing(res);
    }
  }
  const profile = await User.findOne({ _id: athleteId, role: "athlete" }).select("firstName lastName role").lean();
  if (!profile) return missing(res);
  res.locals.team = { _id: team._id, name: team.name, ...(req.workspace && { workspaceRole: teamRole(team, req.user) }) };
  res.locals.profile = profile;
  res.locals.noteScope = { author: req.user._id, team: teamId, athlete: athleteId };
  next();
});

router.get(detail, async (req, res) => {
  const { profile } = res.locals;
  const workoutIds = await Workout.distinct("_id", { team: req.params.teamId });
  const assignments = await Assignment.find({ athlete: profile._id, workout: { $in: workoutIds } })
    .select(assignmentFields)
    .populate({ path: "workout", match: { team: req.params.teamId }, select: workoutFields })
    .lean();
  const history = assignments.filter((entry) => entry.workout)
    .sort((a, b) => b.workout.scheduledDate - a.workout.scheduledDate);
  res.json({ profile, team: res.locals.team, assignments: history, ...await records(profile._id, false) });
});

router.get(detail + "/notes", async (_req, res) => {
  const notes = await CoachNote.find(res.locals.noteScope).select(noteFields.join(" ")).sort({ updatedAt: -1 }).lean();
  res.json({ notes });
});

async function writeNote(req, res) {
  const { noteScope } = res.locals;
  const { id } = req.params;
  if (id && !validId(id)) return res.status(400).json({ message: "Invalid note ID." });
  const text = cleanText(validateFields(req.body, ["text"]).text, 4000);
  const note = await mongoose.connection.transaction(async (session) => {
    await lockTeam(noteScope.team, req.user, session, [noteScope.athlete]);
    if (!id) return new CoachNote({ ...noteScope, text }).save({ session });
    const existing = await CoachNote.findOne({ _id: id, ...noteScope }).session(session);
    if (!existing) return null;
    if (text !== existing.text) {
      existing.history.push({ text: existing.text, editedAt: new Date() });
      existing.text = text;
      await existing.save({ session });
    }
    return existing;
  });
  if (!note) return missing(res);
  res.status(id ? 200 : 201).json({ note: view(note, noteFields) });
}
router.post(detail + "/notes", writeNote);
router.patch(detail + "/notes/:id", writeNote);

router.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error.status === 404) return missing(res);
  if (error.status === 400) return res.status(400).json({ message: error.message });
  if (error.status === 409 || error.name === "VersionError") {
    return res.status(409).json({ message: "This record or roster changed. Reload and try again." });
  }
  res.status(500).json({ message: "Unable to process this profile request." });
});

module.exports = router;
