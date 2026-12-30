const { test } = require("node:test");
const assert = require("node:assert/strict");
const { fixture } = require("../test-support/replica.cjs");
const { migrate, rollback } = require("../services/workspaceMigration");
const { readyForPilot } = require("../services/pilotReadiness");
const Workspace = require("../models/Workspace");
const Membership = require("../models/Membership");
const Team = require("../models/Team");
const Template = require("../models/WorkoutTemplate");
const Workout = require("../models/Workout");
const Assignment = require("../models/WorkoutAssignment");

test("workspace dry run, atomic migration, repeat and guarded rollback preserve history and shared athletes", async () => {
  assert.equal(await readyForPilot(), true);
  const { coach, otherCoach, athlete, team } = await fixture("MIGRATION");
  await Team.create({ coach: otherCoach.id, athletes: [athlete.id], name: "Second", joinCode: "SECOND" });
  const template = await Template.create({ title: "Run", owner: coach.id, workspace: null });
  const workout = await Workout.create({ team: team.id, coach: coach.id, title: "Race", scheduledDate: new Date() });
  const log = await Assignment.create({ workout: workout.id, athlete: athlete.id, status: "completed", actualDistanceKm: 5 });
  const before = await Team.find().sort({ _id: 1 }).lean();
  assert.deepEqual(await migrate(), { teams: 2, templates: 1, workspaces: 2, problems: [] });
  assert.equal(await Workspace.countDocuments(), 0);
  assert.equal(await readyForPilot(), false);
  const { manifest } = await migrate({ apply: true });
  assert.equal(await readyForPilot(), true);
  const workspace = (await Team.findById(team.id)).workspace;
  const ownerGrant = { workspace, role: "owner", user: coach.id };
  await Membership.updateOne(ownerGrant, { active: false }, { timestamps: false });
  assert.equal(await readyForPilot(), false);
  await Membership.updateOne(ownerGrant, { active: true }, { timestamps: false });
  await Template.updateOne({ _id: template.id }, { workspace: template._id }, { timestamps: false });
  assert.equal(await readyForPilot(), false);
  await Template.updateOne({ _id: template.id }, { workspace }, { timestamps: false });
  assert.equal(await readyForPilot(), true);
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
  assert.equal(await readyForPilot(), false);
  await assert.rejects(rollback(manifest, { apply: true }), /Unknown migration receipt/);
  assert.equal(await Membership.countDocuments(), 0);
  assert.equal(await Workspace.countDocuments(), 0);
  assert.deepEqual(await Team.find().sort({ _id: 1 }).lean(), before);
  assert.equal((await Template.findById(template.id)).workspace, null);
  assert.equal((await Assignment.findById(log.id)).actualDistanceKm, 5);
  assert.ok((await Workout.findById(workout.id)).team.equals(team.id));
});

test("malformed legacy references are reported without casting IDs or granting access", async () => {
  const { coach, team } = await fixture("MALFORMED");
  await Team.collection.updateOne({ _id: team._id }, { $set: { coach: coach.id, athletes: null } });
  const { problems } = await migrate();
  assert.ok(problems.includes("Missing or invalid coach"));
  assert.ok(problems.includes("Ambiguous roster"));
  await assert.rejects(migrate({ apply: true }), /ambiguous/);
  assert.equal(await Workspace.countDocuments(), 0);
  assert.equal(await Membership.countDocuments(), 0);
});

test("ambiguous ownership blocks the entire migration", async () => {
  const { coach, team } = await fixture("AMBIGUOUS");
  await Workspace.create({ owner: coach.id, name: "Already exists" });
  assert.ok((await migrate()).problems.includes("Existing workspace ownership"));
  await assert.rejects(migrate({ apply: true }), /ambiguous/);
  assert.equal((await Team.findById(team.id)).workspace, undefined);
  assert.equal(await Membership.countDocuments(), 0);
});

test("quiescent synthetic snapshot restores records and indexes to a separate replica", async () => {
  const mongoose = require("mongoose");
  const { MongoMemoryReplSet } = require("mongodb-memory-server-core");
  const { BSON, MongoClient } = mongoose.mongo;
  const source = mongoose.connection.db;
  assert.equal(mongoose.connection.host, "127.0.0.1");
  assert.equal(source.databaseName, "team_access");
  const { team, coach, athlete } = await fixture("RESTORE");
  const run = await Workout.create({ team: team.id, coach: coach.id, title: "Tempo", scheduledDate: new Date() });
  await Assignment.create({ workout: run.id, athlete: athlete.id, status: "completed", actualDistanceKm: 8 });
  const backup = [];
  for (const { name } of await source.listCollections().toArray()) {
    const collection = source.collection(name);
    const rows = await collection.find().sort({ _id: 1 }).toArray();
    backup.push({ name, rows: rows.map(row => BSON.serialize(row)), indexes: await collection.indexes() });
  }
  assert.ok(backup.find(item => item.name === Assignment.collection.name).rows.length);
  const target = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  const client = new MongoClient(target.getUri("restore_check"));
  try {
    const db = client.db();
    for (const { name, rows, indexes } of backup) {
      const collection = await db.createCollection(name);
      for (const { key, v, ns, ...options } of indexes) {
        if (options.name !== "_id_") await collection.createIndex(key, options);
      }
      if (rows.length) await collection.insertMany(rows.map(row => BSON.deserialize(row)));
      const restored = await collection.find().sort({ _id: 1 }).toArray();
      assert.deepEqual(restored.map(row => BSON.serialize(row)), rows, name);
      assert.deepEqual(await collection.indexes(), indexes, name);
    }
  } finally {
    await client.close();
    await target.stop();
  }
});
