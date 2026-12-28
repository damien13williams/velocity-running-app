const Team = require("../models/Team");
const crypto = require("crypto");
const mongoose = require("mongoose");
const { teamScope, ownsTeam, onRoster, athleteTeam } = require("../services/teamAccess");

// Generate a random team join code
const generateJoinCode = () => {
  return "VEL" + crypto.randomBytes(5).toString("hex").toUpperCase();
};

// Create a new team
// Route is POST /api/teams
// Accesss: Coach only
const createTeam = async (req, res) => {
  try {
    const { name, description } = req.body;

    // Validate the team name
    if (typeof name !== "string" || !name.trim()) {
      return res.status(400).json({
        message: "Team name is required",
      });
    }

    // Get the coach from the verified JWT
    const coachId = req.user._id;

    // Create the team in MongoDB
    const team = await Team.create({
      name: name.trim(),
      description:
        typeof description === "string" ? description.trim() : "",
      coach: coachId,
      athletes: [],
      joinCode: generateJoinCode(),
    });

    return res.status(201).json({
      message: "Team created successfully",
      team,
    });
  } catch (error) {
    console.error("Create team error:", error);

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
    const teams = role === "coach"
      ? await query.select("name description athletes trainingGroups updatedAt")
        .populate("athletes", "firstName lastName email role")
      : (await query.select("name description athletes trainingGroups coach")
        .populate("coach", "firstName lastName").lean()).map((team) => athleteTeam(team, userId));

    return res.status(200).json({
      count: teams.length,
      teams,
    });
  } catch (error) {
    console.error("Get my teams error:", error);

    return res.status(500).json({
      message: "Server error while retrieving teams",
    });
  }
};
// Join a team using a join code
// POST /api/teams/join
// Athlete only
const joinTeam = async (req, res) => {
  try {
    const { joinCode } = req.body;

    // Validate the join code
    if (typeof joinCode !== "string" || !joinCode.trim()) {
      return res.status(400).json({
        message: "Please provide a team join code",
      });
    }

    // Find the team using the provided code
    const team = await Team.findOne({
      joinCode: joinCode.trim().toUpperCase(),
    });

    if (!team) {
      return res.status(404).json({
        message: "Invalid team join code",
      });
    }

    const athleteId = req.user._id;

    // Check whether the athlete already belongs to the team
    if (onRoster(team, athleteId)) {
      return res.status(409).json({
        message: "You are already a member of this team",
      });
    }

    // Add athlete without allowing duplicate IDs
    await Team.updateOne(
      { _id: team._id },
      { $addToSet: { athletes: athleteId } }
    );

    return res.status(200).json({
      message: "Successfully joined team",
      team: {
        id: team._id,
        name: team.name,
        description: team.description,
      },
    });
  } catch (error) {
    console.error("Join team error:", error);

    return res.status(500).json({
      message: "Server error while joining team",
    });
  }
};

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
      .select("name description coach athletes trainingGroups updatedAt" + (req.user.role === "coach" ? " joinCode" : ""))
      .populate("coach", "firstName lastName");
    if (req.user.role === "coach") query.populate("athletes", "firstName lastName email role");
    const team = await query;
    if (!team) return res.status(404).json({ message: "Team not found" });

    const isCoach = ownsTeam(team, req.user);
    if (!isCoach && !(req.user.role === "athlete" && onRoster(team, req.user._id))) {
      return res.status(403).json({ message: "You do not have permission to view this team" });
    }

    const teamData = isCoach ? team : athleteTeam(team, req.user._id);
    return res.status(200).json({
      team: teamData,
      athleteCount: team.athletes.length,
    });

  } catch (error) {
    console.error("Get team by ID error:", error);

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
  const team = await Team.findOne({ _id: id, ...teamScope(req.user) })
    .populate("athletes", "role");
  if (!team) return res.status(404).json({ message: "Team not found." });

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

  const updated = await Team.findOneAndUpdate(
    { _id: team._id, ...teamScope(req.user), updatedAt: new Date(revision) },
    { $set: { trainingGroups: groups.map(({ _id, name, athletes }) => ({ ...(_id && { _id }), name, athletes })) } },
    { returnDocument: "after", runValidators: true }
  ).select("trainingGroups updatedAt");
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