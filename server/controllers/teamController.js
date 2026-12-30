const Team = require("../models/Team");
const crypto = require("crypto");
const mongoose = require("mongoose");
const { pilotEnabled } = require("../config/pilot");
const { teamScope, teamRole, currentRoster, athleteTeam, lockTeam } = require("../services/teamAccess");

// Keep the legacy unique index populated. Join codes cannot grant membership.
const generateJoinCode = () => {
  return "VEL" + crypto.randomBytes(5).toString("hex").toUpperCase();
};

// Create a new team
// Route is POST /api/teams
// Access: Active workspace owner only
const createTeam = async (req, res) => {
  try {
    if (!req.workspace || !req.user.memberships.some((m) => m.role === "owner")) {
      return res.status(403).json({ message: "Select a workspace you own." });
    }
    const { name, description } = req.body ?? {};

    // Validate the team name
    if (typeof name !== "string" || !name.trim() || name.length > 100 ||
        (description !== undefined && (typeof description !== "string" || description.length > 2000))) {
      return res.status(400).json({
        message: "Use a team name of 1–100 characters and a description of up to 2000 characters.",
      });
    }

    // Get the coach from the verified JWT
    const coachId = req.user._id;

    // Create the team in MongoDB
    const team = await Team.create({
      name: name.trim(),
      workspace: req.workspace._id,
      description:
        typeof description === "string" ? description.trim() : "",
      coach: coachId,
      athletes: [],
      joinCode: generateJoinCode(),
    });

    return res.status(201).json({
      message: "Team created successfully",
      team: { _id: team._id, name: team.name, description: team.description, workspace: team.workspace, workspaceRole: "owner" },
    });
  } catch (error) {
    console.error("Create team error:", error.name);

    return res.status(500).json({
      message: "Server error while creating team",
    });
  }
};

const getMyTeams = async (req, res) => {
  try {
    const userId = req.user._id;
    const role = req.user.role;

    const query = Team.find(teamScope(req.user)).sort({ createdAt: -1 });
    const records = await query.select("workspace name description athletes trainingGroups coach updatedAt")
      .populate(role === "coach" ? "athletes" : "coach", role === "coach" ? "firstName lastName email role" : "firstName lastName")
      .lean();
    const teams = await Promise.all(records.map(async (team) => {
      await currentRoster(team);
      if (role === "athlete") return athleteTeam(team, userId);
      team.workspaceRole = teamRole(team, req.user);
      if (team.workspaceRole === "assistant") team.athletes.forEach((person) => delete person.email);
      return team;
    }));

    return res.status(200).json({
      count: teams.length,
      teams,
    });
  } catch (error) {
    console.error("Get my teams error:", error.name);

    return res.status(500).json({
      message: "Server error while retrieving teams",
    });
  }
};
const joinTeam = (_req, res) => res.status(403).json({ message: "Use a personal workspace invitation." });

const getTeamById = async (req, res) => {
  try {
    const { id } = req.params;

    // 1. Validate the MongoDB ObjectId
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        message: "Invalid team ID",
      });
    }

    const query = Team.findById(id)
      .select("workspace name description coach athletes trainingGroups updatedAt" +
        (!req.workspace && req.user.role === "coach" ? " joinCode" : ""))
      .populate("coach", "firstName lastName");
    if (req.user.role === "coach") query.populate("athletes", "firstName lastName email role");
    const team = await query.lean();
    if (!team) return res.status(404).json({ message: "Team not found" });

    const role = teamRole(team, req.user);
    if (!role && (pilotEnabled() || req.workspace || team.workspace)) return res.status(404).json({ message: "Team not found" });
    if (!role) return res.status(403).json({ message: "You do not have permission to view this team" });
    await currentRoster(team);
    team.workspaceRole = role;
    if (role === "assistant") team.athletes.forEach((person) => delete person.email);
    const teamData = role === "athlete" ? athleteTeam(team, req.user._id) : team;
    teamData.canManageRoster = Boolean(req.workspace && (role === "owner" ||
      (role === "coach" && String(team.coach?._id) === String(req.user._id))));
    return res.status(200).json({
      team: teamData,
      athleteCount: team.athletes.length,
    });

  } catch (error) {
    console.error("Get team by ID error:", error.name);

    return res.status(500).json({
      message: "Server error while retrieving team",
    });
  }
};

const saveTrainingGroups = async (req, res) => {
  const { id } = req.params;
  const { groups, revision } = req.body ?? {};
  if (!mongoose.isObjectIdOrHexString(id) || !Array.isArray(groups) || groups.length > 50 ||
      typeof revision !== "string" || !Number.isFinite(Date.parse(revision))) {
    return res.status(400).json({ message: "Invalid training group request." });
  }
  const team = await Team.findOne({ _id: id, ...teamScope(req.user, true) })
    .populate("athletes", "role");
  if (!team) return res.status(404).json({ message: "Team not found." });

  await currentRoster(team);
  const roster = new Set(team.athletes.filter((athlete) => athlete.role === "athlete").map(({ _id }) => String(_id)));
  const names = new Set();
  const members = new Set();
  const groupIds = new Set(team.trainingGroups.map(({ _id }) => String(_id)));
  const usedIds = new Set();
  for (const group of groups) {
    const name = typeof group?.name === "string" ? group.name.trim() : "";
    if (!name || name.length > 60 || names.has(name.toLowerCase()) || !Array.isArray(group.athletes) ||
        (group._id !== undefined && (!groupIds.has(group._id) || usedIds.has(group._id)))) {
      return res.status(400).json({ message: "Use a unique name of 1–60 characters for each group." });
    }
    names.add(name.toLowerCase());
    usedIds.add(group._id);
    for (const athlete of group.athletes) {
      if (!roster.has(athlete) || members.has(athlete)) {
        return res.status(400).json({ message: "Each group member must be a current athlete in only one group." });
      }
      members.add(athlete);
    }
  }

  const updated = await mongoose.connection.transaction(async (session) => {
    await lockTeam(team._id, req.user, session, [...members]);
    return Team.findOneAndUpdate(
      { _id: team._id, ...teamScope(req.user, true), updatedAt: new Date(revision) },
      { $set: { trainingGroups: groups.map(({ _id, name, athletes }) => ({ ...(_id && { _id }), name, athletes })) } },
      { returnDocument: "after", runValidators: true, session }
    ).select("trainingGroups updatedAt");
  });
  if (!updated) return res.status(409).json({ message: "The team changed. Reopen it before saving groups again." });
  return res.json(updated);
};

module.exports = {
  createTeam,
  getMyTeams,
  joinTeam,
  getTeamById,
  saveTrainingGroups
};