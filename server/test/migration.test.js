const { test } = require("node:test");
const assert = require("node:assert/strict");
const { fixture } = require("../test-support/replica.cjs");
const { migrate, rollback } = require("../services/workspaceMigration");
const Workspace = require("../models/Workspace");
const Membership = require("../models/Membership");
const Team = require("../models/Team");
const Template = require("../models/WorkoutTemplate");
const Workout = require("../models/Workout");
const Assignment = require("../models/WorkoutAssignment");

test("workspace dry run, atomic migration, repeat and guarded rollback preserve history and shared athletes", async () => {
  const { coach, otherCoach, athlete, team } = await fixture("MIGRATION");
  await Team.create({ coach: otherCoach.id, athletes: [athlete.id], name: "Second", joinCode: "SECOND" });
  const template = await Template.create({ title: "Run", owner: coach.id, workspace: null });
  const workout = await Workout.create({ team: team.id, coach: coach.id, title: "Race", scheduledDate: new Date() });
  const log = await Assignment.create({ workout: workout.id, athlete: athlete.id, status: "completed", actualDistanceKm: 5 });
  const before = await Team.find().sort({ _id: 1 }).lean();
  assert.deepEqual(await migrate(), { teams: 2, templates: 1, workspaces: 2, problems: [] });
  assert.equal(await Workspace.countDocuments(), 0);
  const { manifest } = await migrate({ apply: true });
  const workspace = (await Team.findById(team.id)).workspace;
  assert.equal(await Membership.countDocuments({ role: "owner", team: null }), 2);
  assert.equal(await Membership.countDocuments({ user: athlete.id, role: "athlete" }), 2);
  assert.ok((await Template.findById(template.id)).workspace.equals(workspace));
  assert.equal((await migrate({ apply: true })).workspaces, 0);
  await rollback(manifest);
  assert.equal(await Workspace.countDocuments(), 2);
  await Workspace.updateOne({ _id: workspace }, { name: "Changed" }, { timestamps: false });
  await assert.rejects(rollback(manifest, { apply: true }), /changed/);
  await Workspace.updateOne({ _id: workspace }, { name: "Training workspace" }, { timestamps: false });
  await rollback(manifest, { apply: true });
  assert.equal(await Membership.countDocuments(), 0);
  assert.equal(await Workspace.countDocuments(), 0);
  assert.deepEqual(await Team.find().sort({ _id: 1 }).lean(), before);
  assert.equal((await Template.findById(template.id)).workspace, null);
  assert.equal((await Assignment.findById(log.id)).actualDistanceKm, 5);
  assert.ok((await Workout.findById(workout.id)).team.equals(team.id));
});

test("ambiguous ownership blocks the entire migration", async () => {
  const { coach, team } = await fixture("AMBIGUOUS");
  await Workspace.create({ owner: coach.id, name: "Already exists" });
  assert.ok((await migrate()).problems.includes("Existing workspace ownership"));
  await assert.rejects(migrate({ apply: true }), /ambiguous/);
  assert.equal((await Team.findById(team.id)).workspace, undefined);
  assert.equal(await Membership.countDocuments(), 0);
});
