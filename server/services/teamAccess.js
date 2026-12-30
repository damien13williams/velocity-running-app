const Membership = require("../models/Membership");
const Team = require("../models/Team");
const { validId } = require("./trainingPlan");
const { pilotEnabled } = require("../config/pilot");

// Accept both populated documents and ObjectIds, never absent references.
function sameId(left, right) {
  return left != null && right != null && String(left._id ?? left) === String(right._id ?? right).toLowerCase();
}

const onRoster = (team, athleteId) => team.athletes.some((person) => sameId(person, athleteId));

function teamRole(team, user) {
  if (!team.workspace && !user.workspaceId) {
    if (pilotEnabled()) return null;
    if (user.role === "coach" && sameId(team.coach, user._id)) return "coach";
    if (user.role === "athlete" && onRoster(team, user._id)) return "athlete";
    return null;
  }
  if (!sameId(team.workspace, user.workspaceId)) return null;
  const grant = user.memberships.find((m) => m.role === "owner") ||
    user.memberships.find((m) => sameId(m.team, team._id));
  if (grant?.role === "athlete" && !onRoster(team, user._id)) return null;
  return grant?.role;
}

function teamScope(user, write = false) {
  if (!user.workspaceId) {
    if (pilotEnabled()) return { $and: [{ _id: { $in: [] } }] };
    if (user.role === "coach") return { workspace: null, coach: user._id };
    if (user.role === "athlete") return { workspace: null, athletes: user._id };
    return { $and: [{ _id: { $in: [] } }] };
  }
  const scope = { workspace: user.workspaceId };
  if (user.memberships.some((m) => m.role === "owner")) return scope;
  const grants = user.memberships.filter((m) => !write || m.role !== "assistant");
  // Keep explicit route IDs separate from the allowed team set.
  scope.$and = [{ _id: { $in: grants.map((m) => m.team) } }];
  if (user.role === "athlete") scope.athletes = user._id;
  return scope;
}

async function currentRoster(team) {
  if (!team.workspace) return team;
  const active = await Membership.distinct("user", {
    workspace: team.workspace, team: team._id, active: true, role: "athlete",
  });
  const ids = new Set(active.map(String));
  const current = (person) => ids.has(String(person._id ?? person));
  team.athletes = team.athletes.filter(current);
  for (const group of team.trainingGroups || []) group.athletes = group.athletes.filter(current);
  return team;
}

async function ownedTeam(req, res, teamId, readOnly = false, message = "Team not found") {
  if (!validId(teamId)) {
    res.status(400).json({ message: "Invalid team ID" });
    return null;
  }
  const team = await Team.findById(teamId);
  if (!team) {
    res.status(404).json({ message });
    return null;
  }
  const role = teamRole(team, req.user);
  if (!["owner", "coach"].includes(role) && !(readOnly && role === "assistant")) {
    if (pilotEnabled() || req.workspace || team.workspace) res.status(404).json({ message });
    else res.status(403).json({ message: "Access denied" });
    return null;
  }
  return currentRoster(team);
}

// The conditional write serializes the authorization check with roster changes.
async function lockTeam(teamId, user, session, recipients = []) {
  if (user.workspaceId) {
    const grant = user.memberships.find((m) => m.role === "owner") ||
      user.memberships.find((m) => sameId(m.team, teamId) && m.role !== "assistant");
    const lock = grant && await Membership.updateOne({
      _id: grant._id, workspace: user.workspaceId, user: user._id, role: grant.role, team: grant.team, active: true,
    }, { $inc: { accessRevision: 1 } }, { session, timestamps: false });
    if (!lock?.matchedCount) throw Object.assign(new Error("Record not found."), { status: 404 });
    if (recipients.length) {
      const roster = await Membership.updateMany({
        workspace: user.workspaceId, team: teamId, role: "athlete", active: true, user: { $in: recipients },
      }, { $inc: { accessRevision: 1 } }, { session, timestamps: false });
      if (roster.matchedCount !== recipients.length) {
        throw Object.assign(new Error("The team roster changed."), { status: 409 });
      }
    }
  }
  const filter = { _id: teamId, ...teamScope(user, true) };
  if (user.role === "coach" && recipients.length) filter.athletes = { $all: recipients };
  const lock = await Team.updateOne(filter, { $inc: { plannerRevision: 1 } }, { timestamps: false, session });
  if (!lock.matchedCount) {
    if (user.role === "athlete") throw Object.assign(new Error("Assignment not found."), { status: 404 });
    throw Object.assign(new Error("The team roster changed. Reload and try again."), { status: 409 });
  }
}

function athleteTeam(team, athleteId) {
  const { _id, name, description, coach, athletes, trainingGroups = [] } = team;
  return {
    _id, name, description, workspace: team.workspace, workspaceRole: "athlete", memberCount: athletes.length,
    coach: coach && { firstName: coach.firstName, lastName: coach.lastName },
    trainingGroups: trainingGroups.filter((group) => onRoster(group, athleteId))
      .map(({ _id, name }) => ({ _id, name })),
  };
}

const submissionStatuses = ["completed", "missed", "skipped"];

function personalAssignments(assignments, teams, selectedWorkspace) {
  const memberships = new Set(teams.map(({ _id }) => String(_id)));
  return assignments.flatMap((entry) => {
    const { workout } = entry;
    if (!workout) return [];
    if (memberships.has(String(workout.team?._id ?? workout.team))) return [entry];
    // Former athletes keep their own logs, without access to the team's current plan.
    if (selectedWorkspace || !submissionStatuses.includes(entry.status)) return [];
    const { _id, status, actualDistanceKm, durationSeconds, rpe, notes, completedAt, submittedAt, updatedAt } = entry;
    return [{
      _id, status, actualDistanceKm, durationSeconds, rpe, notes, completedAt, submittedAt, updatedAt,
      workout: { _id: workout._id, scheduledDate: workout.scheduledDate, archived: true,
        // Submitted plans and overrides are immutable. Keep the personal mileage denominator.
        plannedDistanceKm: entry.plannedDistanceKmOverride ?? workout.plannedDistanceKm,
        title: "Past workout", type: workout.type === "rest" ? "rest" : "other" },
    }];
  });
}

module.exports = { teamRole, currentRoster, onRoster, teamScope, ownedTeam, lockTeam, athleteTeam, personalAssignments, submissionStatuses };
