const mongoose = require("mongoose");
const Team = require("../models/Team");
const Workspace = require("../models/Workspace");
const User = require("../models/User");
const Invitation = require("../models/Invitation");
const Membership = require("../models/Membership");
const { audit, code, digest } = require("./identity");

const roles = ["athlete", "assistant", "coach"];
const pending = () => ({ acceptedAt: null, revokedAt: null, expiresAt: { $gt: new Date() } });
const same = (a, b) => String(a) === String(b);

class RosterError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
function missing() {
  throw new RosterError(404, "Record not found.");
}
function forbidden() {
  throw new RosterError(403, "You cannot make this change or access this roster.");
}

// Every roster mutation, including legacy workspace actions and invite acceptance,
// writes the same team document. A concurrent write retries the entire policy check.
async function manager(workspace, teamId, actor, session, ownerOnly = false) {
  const team = await Team.findOne({ _id: teamId, workspace }).select("coach +rosterRevision").session(session);
  if (!team) missing();
  const space = await Workspace.findById(workspace).session(session);
  if (!space) missing();
  const ownerId = space.owner;
  const scope = { workspace, team: team._id };
  const owner = await Membership.exists({ workspace, user: ownerId, active: true, role: "owner", team: null }).session(session);
  if (!owner) forbidden();
  if (!same(actor, ownerId)) {
    if (ownerOnly) forbidden();
    const grant = await Membership.findOne({ ...scope, user: actor, active: true }).session(session);
    if (!grant) missing();
    if (grant.role !== "coach" || !same(team.coach, actor)) forbidden();
  }
  return { scope, team, actor, ownerId, session };
}

async function roster(workspace, teamId, actor) {
  return mongoose.connection.transaction(async session => {
    const { scope, team, ownerId } = await manager(workspace, teamId, actor, session);
    const grants = await Membership.find({ ...scope, active: true, role: { $in: roles } })
      .select("user role").session(session).lean();
    const roleById = new Map(grants.map(grant => [String(grant.user), grant.role]));
    roleById.set(String(ownerId), "owner");
    const people = await User.find({ _id: { $in: [...roleById.keys()] } })
      .select("firstName lastName email").session(session).lean();
    const members = people.map(person => ({ ...person, role: roleById.get(String(person._id)) }));
    const invitations = await Invitation.find({ ...scope, ...pending() }).select("email role").session(session).lean();
    return { revision: team.rosterRevision ?? 0, headId: team.coach, ownerId, members, invitations };
  }, { readConcern: { level: "snapshot" } });
}

async function issue({ scope, ownerId, actor, session }, { email, role }) {
  const user = await User.findOne({ email }).select("_id").session(session);
  if (user && (same(user._id, ownerId) ||
      await Membership.exists({ ...scope, user: user._id, active: true }).session(session))) {
    throw new RosterError(409, "This person is already on the roster.");
  }
  const token = code();
  const expiresAt = new Date(Date.now() + 72 * 3600000);
  await Invitation.updateMany({ ...scope, email, ...pending() }, { revokedAt: new Date() }, { session });
  const invitation = await new Invitation({
    ...scope, email, role, issuedBy: actor, tokenHash: digest(token), expiresAt,
  }).save({ session });
  await audit("invitation_issued", actor, invitation._id, session);
  return { token, invitation: { _id: invitation._id, team: scope.team, email, role, expiresAt } };
}

async function transferHead({ actor, ownerId, team, scope, session }, transition) {
  if (!same(actor, ownerId) || same(team.coach, transition.subject)) forbidden();
  if (!same(team.coach, ownerId)) {
    // Keep the outgoing head's coaching grant and personal notes intact.
    await Membership.updateOne({ ...scope, active: true, user: team.coach, role: "coach" },
      { $inc: { revision: 1 } }, { session });
    await Invitation.updateMany({ ...scope, issuedBy: team.coach, ...pending() },
      { revokedAt: new Date() }, { session });
  }
  await Team.updateOne({ _id: team._id }, { $set: { coach: transition.subject } }, { session });
  await audit("team_head_changed", actor, team._id, session, { ...transition, previousHead: team.coach });
}

async function mutateMember(context, change) {
  const { actor, ownerId, team, scope, session } = context;
  const { action, userId, role } = change;
  if (same(userId, actor) || same(userId, ownerId) || same(userId, team.coach)) forbidden();
  if (action === "head" && !same(actor, ownerId)) forbidden();
  const grant = await Membership.findOne({ ...scope, user: userId, role: { $in: roles }, active: true,
    ...(change.membershipId && { _id: change.membershipId }) }).session(session);
  if (!grant) missing();
  if (change.membershipId && change.revision !== grant.revision) {
    throw new RosterError(409, "Membership changed. Reload and review before revoking.");
  }
  grant.revision += 1;
  const transition = { subject: grant.user, previousRole: grant.role };
  const target = await User.findById(userId).select("email role +verifiedAt").session(session);
  if (target) await Invitation.updateMany({ ...scope, email: target.email, ...pending() },
    { revokedAt: new Date() }, { session });
  if (action === "remove") {
    grant.active = false;
    if (grant.role === "athlete") {
      await Team.updateOne({ _id: team._id }, { $pull: { athletes: userId } }, { session });
      await Team.updateOne({ _id: team._id, "trainingGroups.athletes": userId },
        { $pull: { "trainingGroups.$[].athletes": userId } }, { session });
    }
    await audit("membership_revoked", actor, grant._id, session, transition);
  } else {
    if (!target?.verifiedAt || target.role !== "coach" || grant.role === "athlete") {
      throw new RosterError(409, "Select an accepted coaching staff member.");
    }
    if (action === "head") {
      grant.role = "coach";
      await transferHead(context, { ...transition, nextRole: grant.role });
    } else {
      grant.role = role;
      await audit("membership_role_changed", actor, grant._id, session, { ...transition, nextRole: role });
    }
  }
  await grant.save({ session });
}

async function changeRoster(workspace, teamId, actor, change, ownerOnly = false) {
  return mongoose.connection.transaction(async session => {
    const context = await manager(workspace, teamId, actor, session, ownerOnly);
    const { team, scope } = context;
    if (!ownerOnly && change.revision !== (team.rosterRevision ?? 0)) {
      throw new RosterError(409, "The roster changed. Reload and try again.");
    }
    let result;
    if (change.action === "invite") result = await issue(context, change);
    else if (change.action === "revoke") {
      const item = await Invitation.findOneAndUpdate({ ...scope, _id: change.invitationId, ...pending() },
        { revokedAt: new Date() }, { session });
      if (!item) missing();
      await audit("invitation_revoked", actor, item._id, session);
    } else if (change.action === "reclaim") {
      await transferHead(context, { subject: context.ownerId, previousRole: "owner", nextRole: "owner" });
    } else await mutateMember(context, change);
    await Team.updateOne({ _id: team._id, workspace }, { $inc: { rosterRevision: 1 } }, { session });
    return result ?? {};
  });
}

async function acceptInvitation(user, token, selected) {
  return mongoose.connection.transaction(async session => {
    const item = await Invitation.findOne({
      email: user.email, tokenHash: digest(token), ...pending(), ...(selected && { workspace: selected }),
    }).session(session);
    if (!item) return null;
    const { workspace, team, role, issuedBy } = item;
    if (!roles.includes(role) || user.role !== (role === "athlete" ? "athlete" : "coach")) return null;
    const { ownerId } = await manager(workspace, team, issuedBy, session);
    if (same(ownerId, user._id)) return null;
    const key = { workspace, team, user: user._id };
    const previous = await Membership.findOne(key).session(session);
    if (previous?.active) return null;
    await Team.updateOne({ _id: team, workspace }, {
      $inc: { plannerRevision: 1, rosterRevision: 1 },
      ...(role === "athlete" && { $addToSet: { athletes: user._id } }),
    }, { session });
    await Membership.updateOne(key, {
      $set: { role, active: true, revision: previous ? previous.revision + 1 : 0 },
    }, { upsert: true, session });
    item.acceptedAt = new Date();
    await item.save({ session });
    await audit("invitation_accepted", user._id, item._id, session);
    return { workspace, team, role };
  });
}

module.exports = { roster, changeRoster, acceptInvitation, RosterError, roles, pending };
