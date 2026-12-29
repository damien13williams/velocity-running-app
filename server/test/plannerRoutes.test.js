const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const { IncomingMessage, ServerResponse } = require("node:http");
const { Duplex } = require("node:stream");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const app = require("../app");
const Team = require("../models/Team");
const User = require("../models/User");
const Workout = require("../models/Workout");
const Assignment = require("../models/WorkoutAssignment");
const Template = require("../models/WorkoutTemplate");
const Target = require("../models/WeeklyMileageTarget");

const id = () => new mongoose.Types.ObjectId();
const same = (a, b) => String(a ?? null) === String(b ?? null);

function matches(record, query) {
  return Object.entries(query).every(([key, expected]) => {
    const actual = record[key];
    if (expected && Object.hasOwn(expected, "$in")) return expected.$in.some((value) => same(value, actual));
    if (expected && Object.hasOwn(expected, "$ne")) return !same(actual, expected.$ne);
    if (expected && Object.hasOwn(expected, "$gte")) return actual >= expected.$gte && actual < expected.$lt;
    return same(actual, expected);
  });
}

function chain(run) {
  return {
    select() { return this; }, sort() { return this; }, session() { return this; },
    populate() { return this; },
    lean() { return Promise.resolve(run()); },
    then(accept, reject) { return Promise.resolve().then(run).then(accept, reject); },
  };
}

function request(method, path, user, body) {
  const socket = new Duplex({ read() {}, write(_chunk, _encoding, done) { done(); } });
  const req = new IncomingMessage(socket);
  req.method = method;
  req.url = "/api" + path;
  if (user) req.headers.authorization = "Bearer " + jwt.sign({ userId: user._id, version: 0 }, process.env.JWT_SECRET, { expiresIn: "1h" });
  if (body !== undefined) {
    const payload = Buffer.from(JSON.stringify(body));
    req.headers["content-type"] = "application/json";
    req.headers["content-length"] = String(payload.length);
    req.push(payload);
  }
  req.push(null);
  const res = new ServerResponse(req);
  return new Promise((resolve) => {
    res.end = (data) => resolve({ status: res.statusCode, data: JSON.parse(String(data)) });
    app.handle(req, res);
  });
}

test("planner and athlete workflow through Express with isolated model stubs", { timeout: 5000 }, async (t) => {
  const secret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = randomBytes(32).toString("hex");
  t.after(() => {
    if (secret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = secret;
  });
  const coach = { _id: id(), verifiedAt: new Date(), sessionVersion: 0, role: "coach" };
  const outsider = { _id: id(), verifiedAt: new Date(), sessionVersion: 0, role: "coach" };
  const athlete = { _id: id(), verifiedAt: new Date(), sessionVersion: 0, role: "athlete" };
  const teammate = { _id: id(), verifiedAt: new Date(), sessionVersion: 0, role: "athlete" };
  const users = [coach, outsider, athlete, teammate];
  const team = new Team({ name: "Distance", coach: coach._id, athletes: [athlete._id, teammate._id], joinCode: "fixture",
    trainingGroups: [{ name: "Threshold group", athletes: [athlete._id, teammate._id] }] });
  const [group] = team.trainingGroups;
  const workouts = [], assignments = [], templates = [], targets = [];
  t.mock.method(mongoose.connection, "transaction", async (operation) => operation({}));
  t.mock.method(Team, "findById", async (value) => same(value, team._id) ? team : null);
  t.mock.method(Team, "updateOne", async () => ({ matchedCount: 1 }));
  t.mock.method(Team, "find", (filter) => chain(() => {
    if (filter.coach && !same(filter.coach, team.coach)) return [];
    if (filter.athletes && !team.athletes.some((item) => same(item, filter.athletes))) return [];
    return [team.toObject()];
  }));
  t.mock.method(User, "findById", (value) => chain(() => users.find(({ _id }) => same(value, _id))));
  t.mock.method(User, "find", (query) => chain(() => users.filter((user) => matches(user, query))));
  t.mock.method(User, "exists", async (query) => users.find((user) => matches(user, query)));
  t.mock.method(Workout, "findById", async (value) => workouts.find(({ _id }) => same(value, _id)));
  t.mock.method(Workout, "find", (query) => chain(() => workouts.filter((workout) => matches(workout, query)).map((item) => item.toObject())));
  t.mock.method(Workout, "findOneAndUpdate", async (query) => workouts.find((value) => matches(value, query)));
  async function addWorkout(fields) {
    const workout = new Workout(fields);
    await workout.validate();
    workout.save = async () => workout.validate();
    workouts.push(workout);
    return workout;
  }
  t.mock.method(Workout, "create", (values) => Promise.all(values.map(addWorkout)));
  t.mock.method(Workout, "insertMany", (values) => Promise.all(values.map(addWorkout)));
  t.mock.method(Assignment, "insertMany", async (values) => {
    const inserted = values.map((value) => new Assignment(value));
    await Promise.all(inserted.map((value) => value.validate()));
    assignments.push(...inserted);
    return inserted;
  });
  t.mock.method(Assignment, "bulkWrite", async (updates) => {
    for (const { updateOne: { filter, update } } of updates) {
      if (!assignments.some((entry) => matches(entry, filter))) assignments.push(new Assignment({ ...filter, ...update.$setOnInsert }));
    }
  });
  t.mock.method(Assignment, "exists", (query) => chain(() => assignments.find((value) => matches(value, query))));
  t.mock.method(Assignment, "find", (query) => chain(() => assignments.filter((value) => matches(value, query)).map((item) => item.toObject())));
  t.mock.method(Assignment, "distinct", async (_field, query) => [...new Set(assignments.filter((value) => matches(value, query)).map((item) => String(item.workout)))]);
  t.mock.method(Assignment, "findById", (value) => chain(() => {
    const entry = assignments.find(({ _id }) => same(value, _id));
    return entry && { ...entry.toObject(), workout: workouts.find(({ _id }) => same(entry.workout, _id)) };
  }));
  t.mock.method(Assignment, "findOne", (query) => chain(() => assignments.find((value) => matches(value, query))));
  t.mock.method(Assignment, "findOneAndUpdate", async (query, updates) => {
    const assignment = assignments.find((value) => matches(value, query));
    if (!assignment) return null;
    assignment.set(updates.$set || updates);
    await assignment.validate();
    return assignment;
  });
  t.mock.method(Assignment, "aggregate", async (pipeline) => {
    const [{ $match }, { $lookup }] = pipeline;
    return assignments.filter((entry) => matches(entry, $match)).flatMap((entry) => {
      const workout = workouts.find((value) => same(entry.workout, value._id) && matches(value, $lookup.pipeline[0].$match));
      return workout ? [{ ...entry.toObject(), workout: workout.toObject() }] : [];
    });
  });
  t.mock.method(Template, "create", async (fields) => {
    const template = new Template(fields);
    await template.validate();
    templates.push(template);
    return template;
  });
  t.mock.method(Template, "find", (query) => chain(() => templates.filter((value) => matches(value, query))));
  t.mock.method(Template, "findOne", (query) => chain(() => templates.find((value) => matches(value, query))?.toObject()));
  function updateTemplate(query, { $set }) {
    const template = templates.find((value) => matches(value, query));
    template?.set($set);
    return template;
  }
  t.mock.method(Template, "findOneAndUpdate", async (query, updates) => updateTemplate(query, updates));
  t.mock.method(Template, "updateOne", async (query, updates) => ({ matchedCount: Number(!!updateTemplate(query, updates)) }));
  t.mock.method(Target, "findOneAndUpdate", async (query, { $set }) => {
    let target = targets.find((value) => matches(value, query));
    if (!target) {
      target = new Target(query);
      targets.push(target);
    }
    target.set($set);
    await target.validate();
    return target;
  });
  t.mock.method(Target, "find", (query) => chain(() => targets.filter((value) => matches(value, query))));

  async function check(method, path, user, expected, body) {
    const result = await request(method, path, user, body);
    assert.equal(result.status, expected, `${method} ${path}: ${result.data.message || ""}`);
    return result.data;
  }
  await check("GET", "/workout-templates", null, 401);
  await check("GET", "/workout-templates", athlete, 403);
  await check("POST", "/workout-templates", coach, 400, { title: "" });
  const { template } = await check("POST", "/workout-templates", coach, 201, {
    title: "Threshold", type: "threshold", plannedDistanceKm: 16, warmup: "3 miles",
    segments: [{ name: "5 × 2K", instructions: "60s recovery" }], tags: ["threshold", "threshold"],
  });
  assert.deepEqual(template.tags, ["threshold"]);
  assert.equal((await check("GET", "/workout-templates", outsider, 200)).templates.length, 0);
  const templatePath = "/workout-templates/" + template._id;
  await check("PATCH", templatePath, outsider, 404, { title: "No access" });
  await check("DELETE", templatePath, outsider, 404);
  assert.equal((await check("PATCH", templatePath, coach, 200, { title: "Threshold 5 × 2K" })).template.title, "Threshold 5 × 2K");

  const targetPath = "/planner/mileage-targets";
  const target = { teamId: team.id, athleteId: String(athlete._id), week: "2026-11-30", distanceKm: 120 };
  await check("PUT", targetPath, athlete, 403, target);
  await check("PUT", targetPath, outsider, 403, target);
  await check("PUT", targetPath, coach, 400, { ...target, week: "2026-12-01" });
  await check("PUT", targetPath, coach, 200, target);
  await check("PUT", targetPath, coach, 200, { ...target, athleteId: String(teammate._id), distanceKm: 90 });

  const fields = { ...template, teamId: team.id, scheduledDate: "2026-12-01", session: "pm",
    groupIds: [group.id], athleteIds: [String(athlete._id)] };
  const { workout, assignments: created } = await check("POST", "/workouts", coach, 201, fields);
  assert.equal(created.length, 2);
  assert.equal((await check("POST", "/workouts", coach, 201, { title: "Draft", teamId: team.id, scheduledDate: "2026-12-02" })).assignments.length, 0);
  await check("POST", "/workouts/" + workout._id + "/assignments", coach, 200, { groupIds: [group.id] });
  assert.equal(assignments.length, 2);
  const workoutPath = "/workouts/" + workout._id;
  await check("PATCH", workoutPath, outsider, 403, { scheduledDate: "2026-12-02" });
  assert.ok((await check("PATCH", workoutPath, coach, 200, { scheduledDate: "2026-12-02" })).workout.scheduledDate.startsWith("2026-12-02"));
  const individual = created.find((value) => same(value.athlete, athlete._id));
  const assignmentPath = "/workouts/assignments/" + individual._id;
  await check("PATCH", assignmentPath + "/overrides", athlete, 403, { plannedDistanceKmOverride: 11 });
  await check("PATCH", assignmentPath + "/overrides", coach, 200, { plannedDistanceKmOverride: 11, instructionsOverride: "Run four repetitions" });

  const dashboard = "/dashboard/athlete?from=2026-11-30&through=2026-12-13";
  const before = await check("GET", dashboard, athlete, 200);
  assert.equal(before.assignments[0].plannedDistanceKmOverride, 11);
  assert.equal(before.assignments[0].instructionsOverride, "Run four repetitions");
  assert.equal(before.targets.length, 1);
  assert.equal(before.targets[0].distanceKm, 120);
  await check("PATCH", assignmentPath, teammate, 404, { status: "completed", actualDistanceKm: 11, durationSeconds: 4000, rpe: 6 });
  await check("PATCH", assignmentPath, athlete, 200, { status: "completed", actualDistanceKm: 11, durationSeconds: 4000, rpe: 6, notes: "Good effort" });
  assert.equal((await check("GET", dashboard, athlete, 200)).assignments[0].actualDistanceKm, 11);
  await check("PATCH", workoutPath, coach, 409, { scheduledDate: "2026-12-03" });
  await check("PATCH", assignmentPath + "/overrides", coach, 409, { plannedDistanceKmOverride: 10 });

  const copy = { sourceTeamId: team.id, teamId: team.id, sourceWeek: "2026-11-30", destinationWeek: "2026-12-07",
    groupIds: [group.id], sourceGroupId: group.id, workoutIds: [workout._id] };
  await check("POST", "/planner/duplicate-week", athlete, 403, copy);
  assert.equal((await check("POST", "/planner/duplicate-week", coach, 201, copy)).copied, 1);
  assert.equal((await check("POST", "/planner/duplicate-week", coach, 409, copy)).conflicts.length, 1);
  assert.equal((await check("POST", "/planner/duplicate-week", coach, 201, { ...copy, conflictPolicy: "skip" })).skipped, 1);
  const after = await check("GET", dashboard, athlete, 200);
  const copied = after.assignments.find((item) => item.workout.scheduledDate.startsWith("2026-12-09"));
  assert.ok(copied);
  assert.equal(copied.status, "assigned");
  assert.equal(copied.workout.session, "pm");
  assert.equal(copied.plannedDistanceKmOverride, 11);
  assert.equal(copied.actualDistanceKm, null);
  assert.equal(copied.rpe, null);
  assert.equal(copied.notes, "");
  const coachDashboard = await check("GET", "/dashboard/coach?from=2026-11-30&through=2026-12-13&team=" + team.id, coach, 200);
  assert.equal(coachDashboard.assignments.find((value) => value._id === individual._id).notes, "Good effort");
  await check("PATCH", workoutPath, coach, 409, { archived: true });
  await check("PATCH", workoutPath, coach, 200, { archived: true, confirmArchive: true });
  assert.equal((await check("GET", dashboard, athlete, 200)).assignments.find((value) => value._id === individual._id).actualDistanceKm, 11);
  await check("DELETE", templatePath, coach, 200);
  assert.equal((await check("GET", "/workout-templates", coach, 200)).templates.length, 0);
});
