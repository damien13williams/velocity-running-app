const { test } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { request, fixture } = require("../test-support/replica.cjs");
const Workspace = require("../models/Workspace");
const Team = require("../models/Team");
const User = require("../models/User");
const Membership = require("../models/Membership");
const SecurityEvent = require("../models/SecurityEvent");
const Assignment = require("../models/WorkoutAssignment");
const { takeMail } = require("../services/mail");

async function setup(prefix) {
  const { coach: owner, otherCoach: coach, athlete, peer } = await fixture(prefix);
  const { coach: assistant, otherCoach: outsider } = await fixture(prefix + "Staff");
  const space = await Workspace.create({ name: prefix, owner: owner.id });
  const team = await Team.create({
    name: prefix, coach: owner.id, joinCode: prefix + "New", workspace: space.id,
    athletes: [athlete.id], trainingGroups: [{ name: "Group", athletes: [athlete.id] }],
  });
  await Membership.create([
    { workspace: space.id, role: "owner", user: owner.id },
    ...[[athlete, "athlete"], [assistant, "assistant"], [coach, "coach"]].map(([user, role]) =>
      ({ workspace: space.id, team: team.id, role, user: user.id })),
  ]);
  const path = "/teams/" + team.id + "/roster";
  const call = (user, method, url, status = 200, body) => request(user, method, url, status, body, space.id);
  const read = (user = owner, status) => call(user, "GET", path, status);
  const change = async (user, fields, status = 200) => {
    const { revision } = await read();
    return call(user, "POST", path, status, { revision, ...fields });
  };
  const promote = user => change(owner, { action: "head", userId: user.id });
  return { owner, coach, athlete, peer, assistant, outsider, team, space, path, call, read, change, promote };
}

const accept = (user, token, status = 200) =>
  request(user, "POST", "/users/invitations/accept", status, { token });
const invite = (user, role = "athlete") => ({ action: "invite", email: user.email, role });

test("roster reads and writes require team management rights and reject privilege injection", async () => {
  const { owner, coach, athlete, assistant, outsider, team, space, peer, path, call, read, change } = await setup("Rights");
  const before = await read();
  assert.equal(before.ownerId, owner.id);
  assert.equal(before.headId, owner.id);
  assert.equal(before.members.find(m => m._id === athlete.id).email, athlete.email);
  assert.doesNotMatch(JSON.stringify(before), /password|tokenHash|sessionVersion|joinCode/);
  await read(null, 401);
  for (const user of [coach, athlete, assistant, outsider]) {
    await read(user, 403);
    await change(user, invite(peer), 403);
  }
  for (const user of [assistant, athlete]) {
    for (const url of ["/teams/my-teams", "/teams/" + team.id]) {
      assert.ok(!JSON.stringify(await call(user, "GET", url)).includes("@example.invalid"));
    }
  }
  await request(owner, "GET", path, [403, 404]);
  const foreign = await Workspace.create({ owner: outsider.id, name: "Other" });
  await Membership.create({ workspace: foreign.id, user: outsider.id, role: "owner" });
  await request(outsider, "GET", path, 404, undefined, foreign.id);
  await request(outsider, "POST", path, 404, { revision: before.revision, ...invite(peer) }, foreign.id);
  for (const role of ["admin", "owner", "head"]) {
    await change(owner, invite(peer, role), 400);
    await change(owner, { action: "role", userId: assistant.id, role }, 400);
  }
  await change(owner, { ...invite(peer), workspace: space.id }, 400);
  await change(owner, { action: "head", userId: "bad-id" }, 400);
  await change(owner, { action: "role", userId: athlete.id, role: "coach" }, 409);
  await change(owner, { action: "remove", userId: outsider.id }, 404);
  await change(owner, { action: "head", userId: outsider.id }, 404);
  await change(owner, { action: "remove", userId: owner.id }, 403);
  assert.deepEqual(await read(), before);
});

test("a head manages only their own team, can change staff roles, and cannot replace the owner or head", async () => {
  const { owner, coach, assistant, team, space, read, change, promote, call } = await setup("Staff");
  await promote(assistant);
  const roster = await read(assistant);
  assert.equal(roster.headId, assistant.id);
  assert.equal(roster.ownerId, owner.id);
  const grant = await Membership.findOne({ workspace: space.id, user: assistant.id });
  assert.equal(grant.role, "coach");
  assert.ok((await Workspace.findById(space.id)).owner.equals(owner.id));
  assert.equal(await Membership.countDocuments({ workspace: space.id, role: "owner" }), 1);
  await call(owner, "POST", "/users/memberships/" + grant.id + "/revoke", 403, {});
  await change(owner, { action: "remove", userId: assistant.id.toUpperCase() }, [400, 403]);
  await call(assistant, "GET", "/users/invitations", 403);
  await change(assistant, { action: "head", userId: coach.id }, 403);
  for (const userId of [owner.id, assistant.id]) {
    await change(assistant, { action: "remove", userId }, 403);
    await change(assistant, { action: "role", userId, role: "assistant" }, 403);
  }
  const other = (await call(owner, "POST", "/teams", 201, { name: "Other" })).team;
  const sibling = "/teams/" + other._id + "/roster";
  await call(assistant, "GET", sibling, 404);
  await call(assistant, "POST", sibling, 404, { action: "remove", userId: owner.id, revision: 0 });
  const plan = { title: "Easy", scheduledDate: "2026-12-15", teamId: team.id };
  await change(assistant, { action: "role", userId: coach.id, role: "assistant" });
  await call(coach, "POST", "/workouts", 404, plan);
  await change(assistant, { action: "role", userId: coach.id, role: "coach" });
  await call(coach, "POST", "/workouts", 201, plan);
  await change(assistant, { action: "remove", userId: coach.id });
  await call(coach, "GET", "/teams/my-teams", 403);
});

test("a verified staff invitation grants access only to the issuing head's team", async () => {
  const { coach, outsider, team, call, read, change, promote } = await setup("Scoped");
  await promote(coach);
  await change(coach, invite(outsider, "assistant"));
  const token = takeMail(outsider.email, "invite").token;
  await read(outsider, 403);
  await accept(outsider, token);
  await accept(outsider, token, 400);
  assert.equal((await read()).members.find(m => m._id === outsider.id).role, "assistant");
  const { teams } = await call(outsider, "GET", "/teams/my-teams");
  assert.deepEqual(teams.map(t => t._id), [team.id]);
  await read(outsider, 403);
  await call(outsider, "GET", "/users/invitations", 403);
});

test("head reassignment revokes outgoing invitations and roster powers without transferring private notes", async () => {
  const { owner, coach, assistant, athlete, peer, team, call, read, change, promote } = await setup("Handoff");
  await promote(coach);
  const notes = "/teams/" + team.id + "/athletes/" + athlete.id + "/notes";
  const { note } = await call(coach, "POST", notes, 201, { text: "Private synthetic observation" });
  await change(coach, invite(peer));
  const { token } = takeMail(peer.email, "invite");
  await promote(assistant);
  const updated = await read(assistant);
  assert.equal(updated.members.find(member => member._id === coach.id).role, "coach");
  assert.equal(updated.invitations.length, 0);
  await accept(peer, token, 400);
  await read(coach, 403);
  await change(coach, invite(peer), 403);
  await call(coach, "POST", "/workouts", 201, { title: "Recovery", teamId: team.id, scheduledDate: "2026-12-15" });
  for (const user of [assistant, owner]) {
    assert.deepEqual((await call(user, "GET", notes)).notes, []);
    await call(user, "PATCH", notes + "/" + note._id, 404, { text: "Rewrite" });
  }
  assert.equal((await call(coach, "GET", notes)).notes[0].text, note.text);
  await change(owner, { action: "remove", userId: coach.id });
  await call(coach, "GET", notes, 403);
});

test("replacement, cancellation and acceptance each invalidate earlier invitations and revisions", async () => {
  const { owner, peer, team, read, change } = await setup("Invites");
  await change(owner, invite(peer));
  const original = takeMail(peer.email, "invite").token;
  await change(owner, invite(peer));
  const latest = takeMail(peer.email, "invite").token;
  await accept(peer, original, 400);
  const pending = await read();
  assert.equal(pending.invitations.length, 1);
  assert.doesNotMatch(JSON.stringify(pending), /tokenHash/);
  await change(owner, { action: "revoke", invitationId: pending.invitations[0]._id });
  await accept(peer, latest, 400);
  await change(owner, invite(peer));
  const { revision } = await read();
  const token = takeMail(peer.email, "invite").token;
  await accept(peer, token);
  await accept(peer, token, 400);
  await change(owner, { action: "remove", userId: peer.id, revision }, 409);
  assert.equal((await Team.findById(team.id)).athletes.filter(id => id.equals(peer.id)).length, 1);
});

test("athlete removal clears groups and live access while preserving submitted personal history", async () => {
  const { owner, athlete, team, call, change } = await setup("History");
  const { assignments } = await call(owner, "POST", "/workouts", 201, {
    title: "Tempo", teamId: team.id, scheduledDate: "2026-12-15", wholeTeam: true,
  });
  const log = { status: "completed", actualDistanceKm: 6, durationSeconds: 1800, rpe: 5 };
  const assignment = assignments[0]._id;
  await call(athlete, "PATCH", "/workouts/assignments/" + assignment, 200, log);
  await change(owner, { action: "remove", userId: athlete.id });
  const updated = await Team.findById(team.id);
  assert.equal(updated.athletes.length, 0);
  assert.equal(updated.trainingGroups[0].athletes.length, 0);
  await call(athlete, "PATCH", "/workouts/assignments/" + assignment, 403, log);
  await call(owner, "GET", "/teams/" + team.id + "/athletes/" + athlete.id, 404);
  assert.ok(await User.exists({ _id: athlete.id }));
  assert.equal((await Assignment.findById(assignment)).actualDistanceKm, 6);
  const history = await request(athlete, "GET", "/workouts/my", 200);
  const entry = history.assignments.find(item => item._id === assignment);
  assert.equal(entry.actualDistanceKm, 6);
  assert.equal(entry.workout.archived, true);
  assert.equal(entry.workout.team, undefined);
});

test("competing head changes commit once and stale requests cannot overwrite the winner", async () => {
  const { owner, coach, assistant, team, path, call, read } = await setup("Conflict");
  const { revision } = await read();
  await Promise.all([coach, assistant].map(user =>
    call(owner, "POST", path, [200, 409], { action: "head", userId: user.id, revision })));
  const result = await read();
  assert.ok([coach.id, assistant.id].includes(result.headId));
  assert.equal(result.revision, revision + 1);
  assert.equal(await SecurityEvent.countDocuments({ event: "team_head_changed", actor: owner.id, resource: team.id }), 1);
  assert.equal((await Team.findById(team.id)).coach.toString(), result.headId);
});

test("audit failure rolls back both head assignment and staff promotion", async () => {
  const { assistant, owner, read, change } = await setup("Rollback");
  const before = await read();
  const db = mongoose.connection.db;
  const collMod = SecurityEvent.collection.name;
  await db.command({ collMod, validator: { event: { $ne: "team_head_changed" } } });
  try {
    await change(owner, { action: "head", userId: assistant.id }, 500);
  } finally {
    await db.command({ collMod, validator: {} });
  }
  assert.deepEqual(await read(), before);
});

test("concurrent assignment and athlete removal preserve the roster boundary", async () => {
  const { owner, athlete, team, path, call, read } = await setup("AssignmentRemoval");
  const { revision } = await read();
  const plan = { title: "Concurrent synthetic plan", teamId: team.id, scheduledDate: "2026-12-15", wholeTeam: true };
  const [assigned, removed] = await Promise.all([
    call(owner, "POST", "/workouts", [201, 400, 409], plan),
    call(owner, "POST", path, 200, { action: "remove", userId: athlete.id, revision }),
  ]);
  assert.ok(removed.message);
  assert.equal((await Team.findById(team.id)).athletes.length, 0);
  const roster = await read();
  assert.ok(!roster.members.some(member => member._id === athlete.id));
  await call(owner, "POST", "/workouts", 400, plan);
  if (assigned.assignments?.length) {
    assert.equal(assigned.assignments.length, 1);
    await call(athlete, "PATCH", "/workouts/assignments/" + assigned.assignments[0]._id, 403, {
      status: "completed", actualDistanceKm: 5, durationSeconds: 1500, rpe: 5,
    });
  }
});
