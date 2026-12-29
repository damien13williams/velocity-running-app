const Invitation = require("../models/Invitation");
const Membership = require("../models/Membership");
const { roles, RosterError, changeRoster, roster, acceptInvitation } = require("../services/roster");
const { validId } = require("../services/trainingPlan");
const { address, invalid, tokenOK } = require("../services/identity");
const mail = require("../services/mail");

const allowed = {
  reclaim: [], invite: ["email", "role"], revoke: ["invitationId"], head: ["userId"],
  role: ["userId", "role"], remove: ["userId"],
};

async function deliver(req, res, teamId, change, legacy = false) {
  if (!req.workspace) return res.status(403).json({ message: "Select a workspace." });
  if (!validId(teamId)) return invalid(res);
  if (change?.action === "invite") {
    change.email = address(change.email);
    if (!roles.includes(change.role) || !change.email || change.email === req.user.email) return invalid(res);
    if (!mail.available()) return res.status(503).json({ message: "Mail delivery unavailable." });
  }
  try {
    const workspace = req.workspace._id;
    if (!change) return res.json(await roster(workspace, teamId, req.user._id));
    const { invitation, token } = await changeRoster(workspace, teamId, req.user._id, change, legacy);
    if (invitation) {
      await mail.sendMail(invitation.email, "invite", token, invitation.expiresAt);
      return res.status(legacy ? 201 : 200).json({ invitation });
    }
    res.json({ message: "Roster updated." });
  } catch (error) {
    if (error instanceof RosterError) return res.status(error.status).json({ message: error.message });
    throw error;
  }
}

const getRoster = (req, res) => deliver(req, res, req.params.id);

function updateRoster(req, res) {
  const body = req.body;
  if (typeof body?.action !== "string" || !Object.hasOwn(allowed, body.action) ||
      !Number.isSafeInteger(body.revision) || body.revision < 0) return invalid(res);
  const fields = ["revision", "action", ...allowed[body.action]];
  if (Object.keys(body).length !== fields.length || !fields.every(key => Object.hasOwn(body, key))) return invalid(res);
  if (body.action === "role" && !["coach", "assistant"].includes(body.role)) return invalid(res);
  if (("userId" in body && !validId(body.userId)) ||
      ("invitationId" in body && !validId(body.invitationId))) return invalid(res);
  return deliver(req, res, req.params.id, { ...body, userId: body.userId?.toLowerCase() });
}

// The original workspace endpoints remain owner-only and share the same transaction.
const invite = (req, res) => deliver(req, res, req.body.teamId, { action: "invite",
  email: req.body.email, role: req.body.role }, true);

async function revokeInvitation(req, res) {
  if (!validId(req.params.id)) return invalid(res);
  const item = await Invitation.findOne({ _id: req.params.id, workspace: req.workspace._id }).select("team");
  if (!item) return res.status(404).json({ message: "Record not found." });
  return deliver(req, res, String(item.team), { action: "revoke", invitationId: req.params.id }, true);
}

async function revokeMembership(req, res) {
  if (!validId(req.params.id)) return invalid(res);
  const { revision = 0 } = req.body ?? {};
  if (!Number.isSafeInteger(revision) || revision < 0) return invalid(res);
  const grant = await Membership.findOne({ _id: req.params.id, workspace: req.workspace._id, active: true }).select("team user");
  if (!grant) return res.status(404).json({ message: "Record not found." });
  if (!grant.team) return res.status(403).json({ message: "Workspace ownership is protected." });
  return deliver(req, res, String(grant.team), { action: "remove", membershipId: grant._id, userId: grant.user, revision }, true);
}

async function accept(req, res) {
  const selected = req.headers["x-workspace-id"];
  if (!tokenOK(req.body.token) || (selected !== undefined && !validId(selected))) return invalid(res);
  try {
    const accepted = await acceptInvitation(req.user, req.body.token, selected);
    if (accepted) return res.json(accepted);
  } catch (error) {
    if (!(error instanceof RosterError)) throw error;
  }
  res.status(400).json({ message: "Invalid or expired invitation." });
}

module.exports = { getRoster, updateRoster, invite, revokeInvitation, revokeMembership, accept };
