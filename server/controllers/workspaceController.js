const mongoose = require("mongoose");
const User = require("../models/User");
const Team = require("../models/Team");
const WorkoutTemplate = require("../models/WorkoutTemplate");
const Workspace = require("../models/Workspace");
const Membership = require("../models/Membership");
const Invitation = require("../models/Invitation");
const mail = require("../services/mail");
const { code, digest, tokenOK, nameOK, address, audit, invalid } = require("../services/identity");

const idOK = mongoose.isObjectIdOrHexString;
const missing = res => res.status(404).json({ message: "Record not found." });
const pending = () => ({ acceptedAt: null, revokedAt: null, expiresAt: { $gt: new Date() } });
const grantRoles = ["athlete", "assistant", "coach"];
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
    .select("user team role").populate("user", "firstName lastName email");
  res.json({ invitations, memberships });
}

async function invite(req, res) {
  const { role, teamId } = req.body;
  const email = address(req.body.email);
  if (!email || !grantRoles.includes(role) || !idOK(teamId) || email === req.user.email) return invalid(res);
  const workspace = req.workspace._id;
  const token = code();
  const issuedBy = req.user._id;
  const invitation = await mongoose.connection.transaction(async session => {
    const lock = await Team.updateOne({ _id: teamId, workspace },
      { $inc: { plannerRevision: 1 } }, { session, timestamps: false });
    if (!lock.matchedCount) return null;
    const recipient = { workspace, team: teamId, email };
    await Invitation.updateMany({ ...recipient, ...pending() }, { revokedAt: new Date() }, { session });
    const issued = await new Invitation({
      ...recipient, role, issuedBy, tokenHash: digest(token), expiresAt: new Date(Date.now() + 72 * 3600000),
    }).save({ session });
    await audit("invitation_issued", issuedBy, issued._id, session);
    return issued;
  });
  if (!invitation) return missing(res);
  const { _id, team, expiresAt } = invitation;
  mail.sendMail(email, "invite", token, expiresAt);
  res.status(201).json({ invitation: { _id, email, role, team, expiresAt } });
}

async function revokeInvitation(req, res) {
  if (!idOK(req.params.id)) return invalid(res);
  const item = await Invitation.findOneAndUpdate({
    workspace: req.workspace._id, _id: req.params.id, ...pending(),
  }, { revokedAt: new Date() });
  if (!item) return missing(res);
  await audit("invitation_revoked", req.user._id, item._id);
  res.json({ message: "Invitation revoked." });
}

async function accept(req, res) {
  const { token } = req.body;
  const { email, _id: user, role: account } = req.user;
  const selected = req.headers["x-workspace-id"];
  if (!tokenOK(token) || (selected !== undefined && !idOK(selected))) return invalid(res);
  const accepted = await mongoose.connection.transaction(async session => {
    const item = await Invitation.findOne({
      email, tokenHash: digest(token), ...pending(),
      ...(selected && { workspace: selected }),
    }).session(session);
    if (!item) return null;
    const { workspace, team, role, issuedBy } = item;
    if (!grantRoles.includes(role) || account !== (role === "athlete" ? "athlete" : "coach")) return null;
    if (!await Workspace.exists({ _id: workspace, owner: issuedBy }).session(session)) return null;
    const issuer = await Membership.updateOne({
      workspace, user: issuedBy, role: "owner", active: true, team: null,
    }, { $inc: { accessRevision: 1 } }, { session, timestamps: false });
    if (!issuer.matchedCount) return null;
    const key = { workspace, team, user };
    if (await Membership.exists({ ...key, active: true }).session(session)) return null;
    const roster = await Team.updateOne({ _id: team, workspace }, {
      $inc: { plannerRevision: 1 },
      ...(role === "athlete" && { $addToSet: { athletes: user } }),
    }, { session });
    if (!roster.matchedCount) return null;
    await Membership.updateOne(key, { $set: { role, active: true } }, { upsert: true, session });
    item.acceptedAt = new Date();
    await item.save({ session });
    await audit("invitation_accepted", user, item._id, session);
    return { workspace, team, role };
  });
  if (!accepted) return res.status(400).json({ message: "Invalid or expired invitation." });
  res.json(accepted);
}

async function revokeMembership(req, res) {
  if (!idOK(req.params.id)) return invalid(res);
  const workspace = req.workspace._id;
  const revoked = await mongoose.connection.transaction(async session => {
    const grant = await Membership.findOneAndUpdate({
      _id: req.params.id, workspace, role: { $in: grantRoles }, active: true,
    }, { active: false }, { session });
    if (!grant) return false;
    const { team, user, role } = grant;
    const target = await User.findById(user).select("email").session(session);
    if (target) await Invitation.updateMany({ workspace, team, email: target.email, ...pending() },
      { revokedAt: new Date() }, { session });
    await Team.updateOne({ _id: team, workspace }, {
      $inc: { plannerRevision: 1 },
      ...(role === "athlete" && { $pull: { athletes: user } }),
    }, { session });
    // Legacy teams can predate trainingGroups. Positional updates require
    // that the array exists, so skip the group write when there is none.
    if (role === "athlete") {
      await Team.updateOne({ _id: team, workspace, "trainingGroups.athletes": user },
        { $pull: { "trainingGroups.$[].athletes": user } }, { session });
    }
    await audit("membership_revoked", req.user._id, grant._id, session);
    return true;
  });
  if (!revoked) return missing(res);
  res.json({ message: "Membership revoked." });
}

module.exports = { ensureWorkspace, createWorkspace, listWorkspaces, listInvitations, ownerOnly,
  invite, revokeInvitation, accept, revokeMembership };
