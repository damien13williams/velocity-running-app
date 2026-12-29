const { test } = require("node:test");
const assert = require("node:assert/strict");
const { fixture, request } = require("../test-support/replica.cjs");
const Team = require("../models/Team");
const Workspace = require("../models/Workspace");
const Membership = require("../models/Membership");
const SecurityEvent = require("../models/SecurityEvent");
const { takeMail } = require("../services/mail");

async function setup(name) {
  const { coach: owner, otherCoach: staff, athlete } = await fixture(name);
  const workspace = await Workspace.create({ owner, name });
  const team = await Team.create({ workspace, coach: owner, name, joinCode: name + "Scoped" });
  await Membership.create({ workspace, user: owner, role: "owner" });
  const grant = await Membership.create({ workspace, team, user: staff, role: "coach" });
  const roster = "/teams/" + team.id + "/roster";
  const read = () => request(owner, "GET", roster, 200, undefined, workspace.id);
  const act = async (user, fields, expected = 200) => request(user, "POST", roster, expected,
    { revision: (await read()).revision, ...fields }, workspace.id);
  return { owner, staff, athlete, team, workspace, grant, read, act };
}

test("only the owner can reclaim head duties without losing the outgoing coach or retaining their invitations", async () => {
  const { owner, staff, athlete, team, workspace, grant, read, act } = await setup("Reclaim");
  await act(owner, { action: "head", userId: staff.id });
  const { revision } = await read();
  await act(staff, { action: "reclaim" }, 403);
  await act(staff, { action: "invite", role: "athlete", email: athlete.email });
  const { token } = takeMail(athlete.email, "invite");
  await act(owner, { action: "reclaim", revision }, 409);
  await act(owner, { action: "reclaim", userId: staff.id }, 400);
  await act(owner, { action: "reclaim" });
  const roster = await read();
  assert.equal(roster.ownerId, owner.id);
  assert.equal(roster.headId, owner.id);
  assert.deepEqual(roster.invitations, []);
  assert.ok(await Membership.exists({ _id: grant.id, active: true, role: "coach" }));
  assert.equal(await Membership.countDocuments({ workspace, user: owner }), 1);
  assert.ok(await SecurityEvent.exists({ event: "team_head_changed", actor: owner.id, resource: team.id,
    previousHead: staff.id, subject: owner.id }));
  await act(staff, { action: "remove", userId: owner.id }, 403);
  await request(athlete, "POST", "/users/invitations/accept", 400, { token });
});

test("stale workspace revocation cannot remove a rejoined member or override a new role", async () => {
  const { owner, staff, grant, workspace, act } = await setup("Rejoin");
  const revoke = (body, status) => request(owner, "POST", "/users/memberships/" + grant.id + "/revoke",
    status, body, workspace.id);
  const current = async () => (await request(owner, "GET", "/users/invitations", 200, undefined, workspace.id)).memberships[0];
  const original = await current();
  await revoke({ revision: original.revision }, 200);
  await act(owner, { action: "invite", role: "coach", email: staff.email });
  const { token } = takeMail(staff.email, "invite");
  await request(staff, "POST", "/users/invitations/accept", 200, { token });
  const rejoined = await current();
  assert.equal(rejoined._id, original._id);
  assert.ok(rejoined.revision > original.revision);
  await revoke({}, 409);
  await revoke({ revision: original.revision }, 409);
  await act(owner, { action: "role", role: "assistant", userId: staff.id });
  await revoke({ revision: rejoined.revision }, 409);
  const latest = await current();
  assert.equal(latest.role, "assistant");
  await revoke({ revision: latest.revision }, 200);
});
