const mongoose = require("mongoose");
const User = require("../models/User");
const Team = require("../models/Team");
const WorkoutTemplate = require("../models/WorkoutTemplate");
const Workspace = require("../models/Workspace");
const Membership = require("../models/Membership");
const Invitation = require("../models/Invitation");
const { nameOK, audit, invalid } = require("../services/identity");
const { pending, roles: grantRoles } = require("../services/roster");
const { pilotEnabled } = require("../config/pilot");
const deny = res => res.status(403).json({ message: "Workspace owner access required." });

function ownerOnly(req, res, next) {
  if (!req.workspace || !req.user.memberships.some(m => m.role === "owner")) return deny(res);
  next();
}

// Never manufacture a competing owner during legacy migration.
async function ensureWorkspace(user, name, session) {
  const owner = user._id;
  if (await Workspace.exists({ owner }).session(session) ||
      await Team.exists({ coach: owner, workspace: null }).session(session) ||
      await WorkoutTemplate.exists({ owner, workspace: null }).session(session)) return null;
  const workspace = await new Workspace({ owner, name }).save({ session });
  await new Membership({ user: owner, workspace: workspace._id, role: "owner" }).save({ session });
  await audit("workspace_created", owner, workspace._id, session);
  return workspace;
}

async function createWorkspace(req, res) {
  if (pilotEnabled()) return res.status(403).json({ message: "Workspace creation requires pilot enrollment." });
  if (!nameOK(req.body.name, 120)) return invalid(res);
  const workspace = await mongoose.connection.transaction(async session => {
    // Serialize concurrent owner requests without allowing multiple workspaces.
    const lock = await User.updateOne({ _id: req.user._id, role: "coach" },
      { $inc: { __v: 1 } }, { session, timestamps: false });
    if (!lock.matchedCount) return null;
    return ensureWorkspace(req.user, req.body.name, session);
  });
  if (!workspace) return res.status(409).json({ message: "Workspace creation unavailable." });
  res.status(201).json({ workspace: { _id: workspace._id, name: workspace.name, role: "owner" } });
}

async function listWorkspaces(req, res) {
  const roles = { coach: ["owner", "coach", "assistant"], athlete: ["athlete"], admin: [] };
  const grants = await Membership.find({
    user: req.user._id, active: true, role: { $in: roles[req.user.role] || [] },
  }).populate("workspace", "name owner").lean();
  const workspaces = new Map();
  for (const { workspace, team, role } of grants) {
    if (!workspace || (role === "owner" ? team || !workspace.owner.equals(req.user._id) : !team)) continue;
    const key = String(workspace._id);
    const item = workspaces.get(key) || {
      _id: workspace._id, name: workspace.name, role, teamIds: [], teams: [],
    };
    if (roles[req.user.role].indexOf(role) < roles[req.user.role].indexOf(item.role)) item.role = role;
    if (team) {
      item.teamIds.push(team);
      item.teams.push({ team, role });
    }
    workspaces.set(key, item);
  }
  res.json({ workspaces: [...workspaces.values()] });
}

async function listInvitations(req, res) {
  const workspace = req.workspace._id;
  const invitations = await Invitation.find({ workspace, ...pending() }).select("email role team expiresAt");
  const memberships = await Membership.find({ workspace, active: true, role: { $in: grantRoles } })
    .select("user team role revision").populate("user", "firstName lastName email");
  res.json({ invitations, memberships });
}

module.exports = { ensureWorkspace, createWorkspace, listWorkspaces, listInvitations, ownerOnly };
