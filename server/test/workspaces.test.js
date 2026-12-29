const { test } = require("node:test");
const assert = require("node:assert/strict");
const { request, fixture } = require("../test-support/replica.cjs");
const Workspace = require("../models/Workspace");
const Membership = require("../models/Membership");
const Assignment = require("../models/WorkoutAssignment");
const Invitation = require("../models/Invitation");
const { takeMail } = require("../services/mail");

async function program(name, owner) {
  const workspace = await Workspace.create({ name, owner: owner.id });
  await Membership.create({ workspace, user: owner, role: "owner" });
  const call = (user, method, path, status = 200, body) => request(user, method, path, status, body, workspace.id);
  const { team } = await call(owner, "POST", "/teams", 201, { name });
  assert.equal(team.joinCode, undefined);
  const grant = (user, role) => Membership.create({ workspace, user, team: team._id, role });
  const invite = async (user, role) => {
    await call(owner, "POST", "/users/invitations", 201, { email: user.email, role, teamId: team._id });
    return takeMail(user.email, "invite").token;
  };
  return { call, grant, invite, id: workspace.id, team: team._id };
}

const accept = (user, token, status = 200, workspace) =>
  request(user, "POST", "/users/invitations/accept", status, { token }, workspace);
const range = "?from=2026-11-30&through=2026-12-13";

test("workspace lists, direct IDs, planner mutations and assignments stay within the selected program", async () => {
  const { coach, otherCoach, athlete, plan } = await fixture("Matrix");
  const a = await program("North", coach);
  const b = await program("South", otherCoach);
  await accept(athlete, await a.invite(athlete, "athlete"));
  await accept(athlete, await b.invite(athlete, "athlete"));
  const workout = { ...plan, teamId: a.team };
  const { assignments, workout: session } = await a.call(coach, "POST", "/workouts", 201, workout);
  assert.equal(assignments.length, 1);
  const assignment = "/workouts/assignments/" + assignments[0]._id;
  const log = { status: "completed", actualDistanceKm: 6, durationSeconds: 1800, rpe: 5 };
  await b.call(athlete, "PATCH", assignment, 404, log);
  await a.call(athlete, "PATCH", assignment, 200, log);
  await a.call(otherCoach, "GET", "/teams/my-teams", 403);
  await request(coach, "GET", "/teams/" + a.team, 404);
  for (const user of [otherCoach, athlete]) {
    const { teams } = await b.call(user, "GET", "/teams/my-teams");
    assert.deepEqual(teams.map(t => t._id), [b.team]);
    await b.call(user, "GET", "/teams/" + a.team, 404);
  }
  for (const path of ["/workouts/team/" + a.team, "/dashboard/coach" + range + "&team=" + a.team,
    "/teams/" + a.team + "/athletes/" + athlete.id, "/teams/" + a.team + "/athletes/" + athlete.id + "/notes"]) {
    await b.call(otherCoach, "GET", path, 404);
  }
  await b.call(otherCoach, "PUT", "/teams/" + a.team + "/training-groups", 404,
    { revision: new Date(), groups: [] });
  await b.call(otherCoach, "POST", "/workouts", 404, workout);
  await b.call(otherCoach, "PATCH", assignment + "/overrides", 404, { plannedDistanceKmOverride: 12 });
  await b.call(otherCoach, "PUT", "/planner/mileage-targets", 404,
    { teamId: a.team, athleteId: athlete.id, week: "2026-11-30", distanceKm: 10 });
  await b.call(otherCoach, "POST", "/planner/duplicate-week", 404, {
    sourceTeamId: a.team, teamId: b.team, sourceWeek: "2026-11-30", destinationWeek: "2026-12-07",
    workoutIds: [session._id],
  });
  for (const endpoint of ["/workouts/my", "/dashboard/athlete" + range]) {
    assert.ok(!JSON.stringify(await b.call(athlete, "GET", endpoint)).includes(assignments[0]._id));
  }
  await b.grant(coach, "coach");
  const { template } = await a.call(coach, "POST", "/workout-templates", 201, { title: "Private" });
  assert.deepEqual((await b.call(coach, "GET", "/workout-templates")).templates, []);
  await b.call(coach, "DELETE", "/workout-templates/" + template._id, 404);
  const grant = await Membership.findOne({ workspace: a.id, user: athlete.id });
  await a.call(coach, "POST", "/users/memberships/" + grant.id + "/revoke", 200, {});
  await a.call(athlete, "PATCH", assignment, 403, log);
  await a.call(coach, "GET", "/teams/" + a.team + "/athletes/" + athlete.id, 404);
  assert.equal((await Assignment.findById(assignments[0]._id)).actualDistanceKm, 6);
  await b.call(athlete, "GET", "/teams/" + b.team);
});

test("assistant scope is read-only, owner cannot read or edit another coach's notes", async () => {
  const { coach, otherCoach, athlete, plan } = await fixture("Privacy");
  const { coach: assistant } = await fixture("Assistant");
  const a = await program("Private", coach);
  await accept(athlete, await a.invite(athlete, "athlete"));
  await accept(otherCoach, await a.invite(otherCoach, "coach"));
  await accept(assistant, await a.invite(assistant, "assistant"));
  const { team } = await a.call(coach, "POST", "/teams", 201, { name: "Outside" });
  const detail = "/teams/" + a.team + "/athletes/" + athlete.id;
  const notes = detail + "/notes";
  const { note } = await a.call(otherCoach, "POST", notes, 201, { text: "Confidential" });
  assert.deepEqual((await a.call(coach, "GET", notes)).notes, []);
  await a.call(coach, "PATCH", notes + "/" + note._id, 404, { text: "Overwrite" });
  await a.call(assistant, "GET", detail);
  await a.call(assistant, "GET", notes, 403);
  await a.call(assistant, "GET", "/teams/" + team._id, 404);
  await a.call(assistant, "POST", "/workouts", 404, { ...plan, teamId: a.team });
  await a.call(assistant, "GET", "/workout-templates", 403);
  await a.call(assistant, "GET", "/users/invitations", 403);
  await a.call(otherCoach, "POST", "/teams", 403, { name: "Forbidden" });
  const grant = await Membership.findOne({ user: otherCoach.id, workspace: a.id });
  await a.call(coach, "POST", "/users/memberships/" + grant.id + "/revoke", 200, {});
  await a.call(otherCoach, "GET", notes, 403);
});

test("personal invitations reject elevation, wrong scope, recipient, expiry, revocation and replay", async () => {
  const { coach, otherCoach, athlete, peer, team } = await fixture("Invite");
  const a = await program("First", coach);
  const b = await program("Second", otherCoach);
  await request(athlete, "POST", "/teams/join", 403, { joinCode: team.joinCode });
  for (const role of ["owner", "admin"]) {
    await a.call(coach, "POST", "/users/invitations", 400, { email: athlete.email, teamId: a.team, role });
  }
  await a.call(coach, "POST", "/users/invitations", 404, { email: athlete.email, teamId: b.team, role: "athlete" });
  const token = await a.invite(athlete, "athlete");
  const pending = await Invitation.findOne({ email: athlete.email }).select("+tokenHash");
  assert.ok(pending.tokenHash && pending.tokenHash !== token);
  await accept(peer, token, 400);
  await accept(athlete, token, 400, b.id);
  await a.call(coach, "POST", "/users/invitations/" + pending.id + "/revoke", 200, {});
  await accept(athlete, token, 400);
  const expired = await a.invite(peer, "athlete");
  await Invitation.updateOne({ email: peer.email }, { expiresAt: new Date(0) });
  await accept(peer, expired, 400);
  const fresh = await a.invite(athlete, "athlete");
  await accept(athlete, fresh);
  await accept(athlete, fresh, 400);
  assert.equal(await Membership.countDocuments({ workspace: a.id, user: athlete.id }), 1);
});

test("one coach with mixed grants cannot extend writes or roster emails to the assistant team", async () => {
  const { coach, otherCoach, athlete, plan } = await fixture("Mixed");
  const a = await program("Read", coach);
  await accept(athlete, await a.invite(athlete, "athlete"));
  await accept(otherCoach, await a.invite(otherCoach, "assistant"));
  const { team } = await a.call(coach, "POST", "/teams", 201, { name: "Write" });
  await Membership.create({ user: otherCoach, team: team._id, workspace: a.id, role: "coach" });
  const list = await a.call(otherCoach, "GET", "/teams/my-teams");
  assert.equal(list.teams.length, 2);
  assert.ok(!JSON.stringify(list).includes(athlete.email));
  const detail = await a.call(otherCoach, "GET", "/teams/" + a.team);
  assert.equal(detail.team.workspaceRole, "assistant");
  assert.ok(!JSON.stringify(detail).includes(athlete.email));
  await a.call(otherCoach, "POST", "/workouts", 404, { ...plan, teamId: a.team });
  await a.call(otherCoach, "GET", "/teams/" + a.team + "/athletes/" + athlete.id + "/notes", 403);
  for (const [id, revision, expected] of [[team._id, list.teams.find(t => t._id === team._id).updatedAt, 200],
    [a.team, detail.team.updatedAt, 404]]) {
    await a.call(otherCoach, "PUT", "/teams/" + id + "/training-groups", expected, {
      revision, groups: [{ name: "Changed", athletes: [] }],
    });
  }
});
