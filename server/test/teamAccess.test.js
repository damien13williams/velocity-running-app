const { before, after, test } = require("node:test");
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const { once } = require("node:events");
const { MongoMemoryReplSet } = require("mongodb-memory-server-core");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const app = require("../app");
const User = require("../models/User");
const Team = require("../models/Team");
const Workout = require("../models/Workout");
const Assignment = require("../models/WorkoutAssignment");

let replica, server;
const originalSecret = process.env.JWT_SECRET;

before(async () => {
  process.env.JWT_SECRET = randomBytes(32).toString("hex");
  replica = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(replica.getUri("team_access"));
  await Promise.all(mongoose.modelNames().map((name) => mongoose.model(name).init()));
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
});

after(async () => {
  if (originalSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = originalSecret;
  if (server) await new Promise((resolve) => server.close(resolve));
  try {
    await mongoose.disconnect();
  } finally {
    await replica?.stop();
  }
});

async function request(user, method, path, expected, body) {
  const token = jwt.sign({ userId: user.id }, process.env.JWT_SECRET);
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api${path}`, {
    method,
    headers: { authorization: "Bearer " + token, "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  const data = await response.json();
  assert.equal(response.status, expected, `${method} ${path}: ${response.status} ${data.message || ""}`);
  return data;
}

async function fixture(prefix) {
  const [coach, otherCoach, athlete, peer] = await User.create(
    ["coach", "coach", "athlete", "athlete"].map((role, index) => ({
      firstName: prefix, lastName: String(index), role,
      email: `${prefix}${index}@example.invalid`, password: "unused",
    }))
  );
  const team = await Team.create({
    name: prefix, coach: coach.id, athletes: [athlete.id, peer.id], joinCode: prefix,
    trainingGroups: [{ name: "Peers only", athletes: [peer.id] }],
  });
  const plan = { teamId: team.id, title: "Intervals", scheduledDate: "2026-12-01", wholeTeam: true };
  return { coach, otherCoach, athlete, peer, team, plan };
}

const range = "?from=2026-11-30&through=2026-12-13";
const log = { status: "completed", actualDistanceKm: 10, durationSeconds: 3000, rpe: 6, notes: "Steady" };

test("team and workout endpoints enforce ownership and keep teammate data private", async () => {
  const { coach, otherCoach, athlete, peer, team, plan } = await fixture("ACCESS");
  const path = "/teams/" + team.id;
  await request(otherCoach, "GET", path, 403);
  await request(otherCoach, "PUT", path + "/training-groups", 404, { revision: team.updatedAt, groups: [] });
  await request(otherCoach, "GET", "/dashboard/coach" + range + "&team=" + team.id, 404);
  await request(otherCoach, "GET", "/workouts/team/" + team.id, 403);
  await request(otherCoach, "POST", "/workouts", 403, plan);
  const details = await request(athlete, "GET", path, 200);
  const list = await request(athlete, "GET", "/teams/my-teams", 200);
  for (const item of [details.team, list.teams[0]]) {
    assert.equal(item._id, team.id);
    assert.equal(item.athletes, undefined);
    assert.equal(item.joinCode, undefined);
    assert.equal(item.coach.email, undefined);
    assert.ok(!JSON.stringify(item).includes(peer.id));
    assert.ok(!JSON.stringify(item).includes("Peers only"));
  }
  assert.equal((await request(coach, "GET", path, 200)).team.joinCode, team.joinCode);
  const { assignments } = await request(coach, "POST", "/workouts", 201, plan);
  const own = assignments.find((entry) => entry.athlete === athlete.id);
  const assignmentPath = "/workouts/assignments/" + own._id;
  await request(peer, "PATCH", assignmentPath, 404, log);
  await request(otherCoach, "PATCH", assignmentPath + "/overrides", 403, { plannedDistanceKmOverride: 12 });
  assert.equal((await Assignment.findById(own._id)).status, "assigned");
  await request(athlete, "PATCH", assignmentPath, 200, log);
  for (const endpoint of ["/workouts/my", "/dashboard/athlete" + range]) {
    const data = await request(peer, "GET", endpoint, 200);
    assert.deepEqual(data.assignments.map((entry) => entry.athlete), [peer.id]);
    assert.ok(!JSON.stringify(data).includes(log.notes));
  }
});

test("leaving one team preserves only personal submissions and keeps the other team usable", async () => {
  const { coach, otherCoach, athlete, team, plan } = await fixture("HISTORY");
  const current = await Team.create({ name: "Current", coach: otherCoach.id, athletes: [athlete.id], joinCode: "CURRENT" });
  const schedule = async (owner, teamId, title) => {
    const { assignments } = await request(owner, "POST", "/workouts", 201, { ...plan, teamId, title });
    return assignments.find((entry) => entry.athlete === athlete.id);
  };
  const previous = await schedule(coach, team.id, "Former workout");
  const pending = await schedule(coach, team.id, "Pending workout");
  const active = await schedule(otherCoach, current.id, "Active workout");
  const path = "/workouts/assignments/";
  await request(coach, "PATCH", path + previous._id + "/overrides", 200, { instructionsOverride: "Private plan", plannedDistanceKmOverride: 10 });
  await request(athlete, "PATCH", path + previous._id, 200, log);
  await request(coach, "PUT", "/planner/mileage-targets", 200, {
    teamId: team.id, athleteId: athlete.id, week: "2026-11-30", distanceKm: 90,
  });
  const dashboard = "/dashboard/athlete" + range;
  const before = await request(athlete, "GET", dashboard, 200);
  assert.equal(before.assignments.length, 3);
  assert.equal(before.targets.length, 1);
  await Team.updateOne({ _id: team.id }, { $pull: { athletes: athlete._id } });
  await request(athlete, "GET", "/teams/" + team.id, 403);
  for (const entry of [previous, pending]) {
    await request(athlete, "PATCH", path + entry._id, 404, { ...log, notes: "Changed" });
  }
  await request(coach, "PATCH", path + pending._id + "/overrides", 404, { plannedDistanceKmOverride: 5 });
  for (const endpoint of ["/workouts/my", dashboard]) {
    const data = await request(athlete, "GET", endpoint, 200);
    if (endpoint === dashboard) {
      assert.deepEqual(data.teams.map((item) => item._id), [current.id]);
      assert.deepEqual(data.targets, []);
    }
    assert.equal(data.assignments.length, 2);
    const history = data.assignments.find((item) => item._id === previous._id);
    assert.equal(history.notes, log.notes);
    assert.equal(history.actualDistanceKm, log.actualDistanceKm);
    assert.equal(history.instructionsOverride, undefined);
    assert.deepEqual(history.workout, {
      _id: previous.workout, scheduledDate: "2026-12-01T00:00:00.000Z", archived: true,
      title: "Past workout", type: "other", plannedDistanceKm: 10,
    });
    assert.equal(data.assignments.find((item) => item._id === active._id).workout.title, "Active workout");
  }
  await request(athlete, "PATCH", path + active._id, 200, log);
  assert.equal((await Assignment.findById(active._id)).status, "completed");
  assert.equal((await Assignment.findById(pending._id)).status, "assigned");
});

async function assertRollback({ team, coach, peer }, path, body) {
  const db = mongoose.connection.db;
  const revision = async () => (await Team.findById(team.id).select("+plannerRevision")).plannerRevision;
  const initialRevision = await revision();
  const initialCount = await Assignment.countDocuments();
  const initialWorkouts = await Workout.countDocuments({ team: team.id });
  // Reject one recipient in MongoDB after the team lock and workout write, without mocking transactions.
  const collMod = Assignment.collection.name;
  await db.command({ collMod, validator: { athlete: { $ne: peer._id } } });
  try {
    await request(coach, "POST", path, 500, body);
  } finally {
    await db.command({ collMod, validator: {} });
  }
  assert.equal(await revision(), initialRevision);
  assert.equal(await Workout.countDocuments({ team: team.id }), initialWorkouts);
  assert.equal(await Assignment.countDocuments(), initialCount);
  const result = await request(coach, "POST", path, 201, body);
  assert.equal(await revision(), (initialRevision ?? 0) + 1);
  assert.equal(await Workout.countDocuments({ team: team.id }), initialWorkouts + 1);
  return result;
}

test("assignment rejection rolls back the workout and roster revision before retry", async () => {
  const context = await fixture("ROLLBACK");
  const { workout } = await assertRollback(context, "/workouts", context.plan);
  assert.equal(await Assignment.countDocuments({ workout: workout._id }), 2);
});

test("week duplication rolls back on assignment rejection and retries without copying logs", async () => {
  const context = await fixture("COPY");
  const { coach, athlete, team, plan, otherCoach } = context;
  const { workout, assignments } = await request(coach, "POST", "/workouts", 201, plan);
  const original = assignments.find((entry) => entry.athlete === athlete.id);
  await request(athlete, "PATCH", "/workouts/assignments/" + original._id, 200, log);
  const body = {
    sourceTeamId: team.id, teamId: team.id, sourceWeek: "2026-11-30", destinationWeek: "2026-12-07",
    workoutIds: [workout._id], wholeTeam: true,
  };
  const path = "/planner/duplicate-week";
  await request(otherCoach, "POST", path, 403, body);
  const result = await assertRollback(context, path, body);
  assert.equal(result.copied, 1);
  const copy = await Workout.findOne({ team: team.id, scheduledDate: new Date("2026-12-08") });
  const recipients = await Assignment.find({ workout: copy._id });
  assert.equal(recipients.length, 2);
  for (const entry of recipients) {
    assert.equal(entry.status, "assigned");
    assert.equal(entry.notes, "");
    assert.equal(entry.submittedAt, null);
  }
  assert.equal((await Assignment.findById(original._id)).notes, log.notes);
});

test("cross-team copies transfer overrides only for athletes currently on both rosters", async () => {
  const { coach, athlete, peer, team, plan, otherCoach } = await fixture("SHARED");
  const destination = await Team.create({
    name: "Destination", coach: coach.id, athletes: [athlete.id, peer.id], joinCode: "DESTINATION",
  });
  const { workout, assignments } = await request(coach, "POST", "/workouts", 201, plan);
  for (const entry of assignments) {
    await request(coach, "PATCH", "/workouts/assignments/" + entry._id + "/overrides", 200,
      { plannedDistanceKmOverride: entry.athlete === athlete.id ? 7 : 9 });
  }
  await Team.updateOne({ _id: team.id }, { $pull: { athletes: peer._id } });
  const body = {
    sourceTeamId: team.id, teamId: destination.id, sourceWeek: "2026-11-30", destinationWeek: "2026-12-07",
    workoutIds: [workout._id], wholeTeam: true,
  };
  await request(coach, "POST", "/planner/duplicate-week", 201, body);
  const copy = await Workout.findOne({ team: destination.id });
  const recipients = await Assignment.find({ workout: copy.id });
  assert.equal(recipients.length, 2);
  assert.equal(recipients.find(row => row.athlete.equals(athlete._id)).plannedDistanceKmOverride, 7);
  assert.equal(recipients.find(row => row.athlete.equals(peer._id)).plannedDistanceKmOverride, undefined);
  await Team.updateOne({ _id: destination.id }, { $set: { coach: otherCoach._id } });
  for (const actor of [coach, otherCoach]) {
    await request(actor, "POST", "/planner/duplicate-week", 403, body);
  }
});

test("coach templates and roster writes stay scoped when the caller knows another team's IDs", async () => {
  const { coach, otherCoach, athlete, team } = await fixture("SCOPES");
  const path = "/workout-templates";
  const { template } = await request(coach, "POST", path, 201, { title: "Private template" });
  await request(athlete, "GET", path, 403);
  await request(athlete, "GET", "/dashboard/coach" + range, 403);
  await request(coach, "GET", "/workouts/my", 403);
  assert.deepEqual((await request(otherCoach, "GET", path, 200)).templates, []);
  await request(otherCoach, "PATCH", path + "/" + template._id, 404, { title: "Edited" });
  await request(otherCoach, "DELETE", path + "/" + template._id, 404);
  const owned = await request(coach, "GET", path, 200);
  assert.equal(owned.templates[0].title, "Private template");
  await request(otherCoach, "PUT", "/planner/mileage-targets", 403, {
    teamId: team.id, athleteId: athlete.id, week: "2026-11-30", distanceKm: 15,
  });
  await request(athlete, "PUT", "/teams/" + team.id + "/training-groups", 403, {
    revision: team.updatedAt, groups: [],
  });
});
