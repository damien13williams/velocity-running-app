const Team = require("../models/Team");
const { validId } = require("./trainingPlan");

// Accept both populated documents and ObjectIds, never absent references.
function sameId(left, right) {
  return left != null && right != null && String(left._id ?? left) === String(right._id ?? right).toLowerCase();
}

const ownsTeam = (team, user) => user.role === "coach" && sameId(team.coach, user._id);
const onRoster = (team, athleteId) => team.athletes.some((person) => sameId(person, athleteId));
const teamScope = (user) => {
  if (user.role === "coach") return { coach: user._id };
  if (user.role === "athlete") return { athletes: user._id };
  return { _id: { $in: [] } };
};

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
  if (!ownsTeam(team, req.user)) {
    res.status(403).json({ message: "Access denied" });
    return null;
  }
  return team;
}

// The conditional write serializes the authorization check with roster changes.
async function lockTeam(teamId, user, session, recipients = []) {
  const filter = { _id: teamId, ...teamScope(user) };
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
    _id, name, description, memberCount: athletes.length,
    coach: coach && { firstName: coach.firstName, lastName: coach.lastName },
    trainingGroups: trainingGroups.filter((group) => onRoster(group, athleteId))
      .map(({ _id, name }) => ({ _id, name })),
  };
}

const submissionStatuses = ["completed", "missed", "skipped"];

function personalAssignments(assignments, teams) {
  const memberships = new Set(teams.map(({ _id }) => String(_id)));
  return assignments.flatMap((entry) => {
    const { workout } = entry;
    if (!workout) return [];
    if (memberships.has(String(workout.team?._id ?? workout.team))) return [entry];
    // Former athletes keep their own logs, without access to the team's current plan.
    if (!submissionStatuses.includes(entry.status)) return [];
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

module.exports = { ownsTeam, onRoster, teamScope, ownedTeam, lockTeam, athleteTeam, personalAssignments, submissionStatuses };
