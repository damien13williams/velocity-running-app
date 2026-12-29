const { test } = require("node:test");
const assert = require("node:assert/strict");
const { request, fixture } = require("../test-support/replica.cjs");
const Team = require("../models/Team");
const User = require("../models/User");
const Race = require("../models/Race");
const Goal = require("../models/Goal");
const { personalRecords } = require("../services/personalRecords");

const race = { event: "5K", date: "2025-09-01", timeSeconds: 1099.125 };
const goal = { event: "5K", targetDate: "2027-05-01", targetSeconds: 1000, status: "active" };
const detail = (team, athlete) => `/teams/${team.id}/athletes/${athlete.id}`;
const get = (user, path = "/profile", status = 200) => request(user, "GET", path, status);
const post = (user, path, body, status = 201) => request(user, "POST", path, status, body);
const patch = (user, path, body, status = 200) => request(user, "PATCH", path, status, body);

test("equal race times favor verification then the earlier date regardless of input order", () => {
  const winner = { ...race, verified: true };
  const results = [winner, { ...winner, date: "2025-11-13" },
    { ...race, verified: false, date: "2025-05-01" }];
  assert.deepEqual(personalRecords(results), [winner]);
  assert.deepEqual(personalRecords(results.toReversed()), [winner]);
});

test("self profiles allow names only and cannot change account identity or privileges", async () => {
  const { coach, athlete, peer } = await fixture("NAMES");
  await get(null, "/profile", 401);
  for (const owner of [coach, athlete]) {
    for (const fields of [{ role: "admin" }, { email: peer.email }, { password: "new" },
      { _id: peer.id }, { firstName: " " }, { lastName: "x".repeat(61) }]) {
      await patch(owner, "/profile", { firstName: "Attempt", ...fields }, 400);
    }
    const unchanged = await User.findById(owner.id).select("+password");
    for (const field of ["email", "password", "role", "firstName"]) assert.equal(unchanged[field], owner[field]);
    const names = { firstName: "Ada", lastName: "Lane" };
    const { profile } = await patch(owner, "/profile", names);
    assert.deepEqual(profile, { ...names, _id: owner.id, role: owner.role, email: owner.email });
    assert.deepEqual((await get(owner)).profile, profile);
  }
  await User.updateOne({ _id: peer.id }, { role: "admin" });
  await get(peer, "/profile", 403);
});

test("personal records derive from active performances and verified results lose verification on correction", async () => {
  const { athlete, coach, peer, team } = await fixture("RACES");
  const path = "/profile/races";
  await post(coach, path, race, 403);
  for (const fields of [{ verified: true }, { athlete: peer.id }, { timeSeconds: 0 },
    { timeSeconds: 0.1234 }, { event: " " }, { date: "2025-02-29" }, { date: "2099-01-01" }]) {
    await post(athlete, path, { ...race, ...fields }, 400);
  }
  const first = (await post(athlete, path, race)).race;
  assert.equal(first.verified, false);
  const second = (await post(athlete, path, { ...race, event: " 5k ", timeSeconds: 1040 })).race;
  const mile = (await post(athlete, path, { ...race, event: "Mile", timeSeconds: 311 })).race;
  const best = async () => (await get(athlete)).prs.map((item) => item._id).sort();
  assert.deepEqual(await best(), [second._id, mile._id].sort());
  const url = path + "/" + second._id;
  await patch(peer, url, { timeSeconds: 1200 }, 404);
  await patch(coach, url, { timeSeconds: 1200 }, 403);
  await patch(athlete, url, { verified: true }, 400);
  await Race.updateOne({ _id: second._id }, { verified: true });
  assert.equal((await get(coach, detail(team, athlete))).prs.find((r) => r._id === second._id).verified, true);
  const correction = await patch(athlete, url, { timeSeconds: 1150 });
  assert.equal(correction.race.verified, false);
  assert.equal(correction.race.history, undefined);
  const [prior] = (await Race.findById(second._id)).history;
  assert.equal(prior.timeSeconds, 1040);
  assert.equal(prior.verified, true);
  assert.ok(prior.editedAt instanceof Date);
  assert.equal((await get(athlete)).races.find((r) => r._id === second._id).history[0].verified, true);
  assert.ok((await get(coach, detail(team, athlete))).races.every((r) => r.history === undefined));
  assert.deepEqual(await best(), [first._id, mile._id].sort());
  await patch(athlete, path + "/" + first._id, { archived: true });
  assert.deepEqual(await best(), [second._id, mile._id].sort());
  assert.equal((await get(athlete)).races.find((r) => r._id === first._id).archived, true);
  assert.equal((await get(coach, detail(team, athlete))).races.length, 2);
  assert.deepEqual((await get(peer)).races, []);
});

test("personal goals belong to the athlete and stay independent of weekly mileage targets", async () => {
  const { athlete, coach, peer, team } = await fixture("GOALS");
  const path = "/profile/goals";
  await post(coach, path, goal, 403);
  for (const fields of [{ athlete: peer.id }, { targetSeconds: -1 }, { targetDate: "2027-04-31" },
    { status: "invalid" }, { event: "" }]) {
    await post(athlete, path, { ...goal, ...fields }, 400);
  }
  const created = (await post(athlete, path, goal)).goal;
  const url = path + "/" + created._id;
  await patch(peer, url, { status: "completed" }, 404);
  await patch(coach, url, { status: "completed" }, 403);
  await request(coach, "PUT", "/planner/mileage-targets", 200, {
    teamId: team.id, athleteId: athlete.id, week: "2026-11-30", distanceKm: 80,
  });
  assert.deepEqual((await get(coach, detail(team, athlete))).goals, [created]);
  assert.deepEqual((await get(peer)).goals, []);
  await patch(athlete, url, { targetSeconds: 900, status: "completed" });
  const [completed] = (await get(athlete)).goals;
  assert.equal(completed.status, "completed");
  assert.equal(completed.targetSeconds, 900);
  assert.equal(completed.history[0].targetSeconds, 1000);
  assert.equal((await get(coach, detail(team, athlete))).goals[0].history, undefined);
  await patch(athlete, url, { status: "archived" });
  const { history } = await Goal.findById(created._id);
  assert.deepEqual(history.map((item) => [item.status, item.targetSeconds]),
    [["active", 1000], ["completed", 900]]);
  assert.equal((await get(athlete)).goals[0].status, "archived");
  assert.deepEqual((await get(coach, detail(team, athlete))).goals, []);
  const dashboard = await get(athlete, "/dashboard/athlete?from=2026-11-30&through=2026-12-06");
  assert.equal(dashboard.targets[0].distanceKm, 80);
});

test("coach detail limits training to the selected roster and revokes profile access on removal", async () => {
  const { team, athlete, peer, coach, otherCoach, plan } = await fixture("DETAIL");
  const other = await Team.create({ coach: otherCoach.id, athletes: [athlete.id], name: "Other", joinCode: "OTHER" });
  const path = detail(team, athlete);
  await get(null, path, 401);
  await get(peer, path, 403);
  await get(otherCoach, path, 404);
  await get(otherCoach, detail(other, peer), 404);
  await post(athlete, "/profile/races", race);
  await post(athlete, "/profile/goals", goal);
  await post(otherCoach, "/workouts", { ...plan, teamId: other.id, title: "Other session" });
  const { assignments } = await post(coach, "/workouts", plan);
  const own = assignments.find((item) => item.athlete === athlete.id);
  await patch(athlete, "/workouts/assignments/" + own._id,
    { status: "completed", actualDistanceKm: 4, durationSeconds: 1000, rpe: 5 });
  const data = await get(coach, path);
  assert.deepEqual(data.team, { _id: team.id, name: team.name });
  assert.equal(data.profile._id, athlete.id);
  assert.equal(data.profile.email, undefined);
  assert.equal(data.profile.password, undefined);
  assert.deepEqual(data.assignments.map((item) => item._id), [own._id]);
  assert.equal(data.assignments[0].actualDistanceKm, 4);
  assert.equal(data.assignments[0].workout.title, plan.title);
  assert.equal(data.goals.length, 1);
  assert.equal(data.races.length, 1);
  await Team.updateOne({ _id: team.id }, { $pull: { athletes: athlete._id } });
  await get(coach, path, 404);
  assert.equal((await get(otherCoach, detail(other, athlete))).assignments.length, 1);
  assert.equal((await get(athlete)).races.length, 1);
});

test("private notes require authorship and current authorization and retain the edit trail", async () => {
  const { athlete, coach, team, peer, otherCoach } = await fixture("NOTES");
  const other = await Team.create({ coach: otherCoach.id, athletes: [athlete.id], name: "Second", joinCode: "SECOND" });
  const path = detail(team, athlete) + "/notes";
  const otherPath = detail(other, athlete) + "/notes";
  const original = { text: "Confidential-original" };
  const edited = { text: "Confidential-revised" };
  await post(coach, path, { text: " " }, 400);
  await post(coach, path, { text: "x".repeat(4001) }, 400);
  await post(coach, path, { ...original, author: otherCoach.id }, 400);
  const { note } = await post(coach, path, original);
  const suffix = "/" + note._id;
  assert.ok(Number.isFinite(Date.parse(note.createdAt)));
  for (const [user, code] of [[athlete, 403], [peer, 403], [otherCoach, 404]]) {
    await get(user, path, code);
    await post(user, path, edited, code);
    await patch(user, path + suffix, edited, code);
  }
  await patch(otherCoach, otherPath + suffix, edited, 404);
  await patch(coach, detail(team, peer) + "/notes" + suffix, edited, 404);
  assert.deepEqual((await get(otherCoach, otherPath)).notes, []);
  await patch(coach, path + suffix, edited);
  await request(coach, "DELETE", path + suffix, 404);
  const [saved] = (await get(coach, path)).notes;
  assert.equal(saved.text, edited.text);
  assert.equal(saved.history[0].text, original.text);
  assert.ok(Number.isFinite(Date.parse(saved.history[0].editedAt)));
  assert.ok(Date.parse(saved.updatedAt) >= Date.parse(saved.createdAt));
  for (const response of [await get(coach, detail(team, athlete)), await get(athlete),
    await get(athlete, "/teams/" + team.id), await get(athlete, "/workouts/my"),
    await get(athlete, "/dashboard/athlete?from=2026-11-30&through=2026-12-06")]) {
    assert.doesNotMatch(JSON.stringify(response), /Confidential-/);
  }
  await Team.updateOne({ _id: team.id }, { coach: otherCoach.id });
  await get(coach, path, 404);
  await patch(coach, path + suffix, original, 404);
  assert.deepEqual((await get(otherCoach, path)).notes, []);
  await patch(otherCoach, path + suffix, original, 404);
  await Team.updateOne({ _id: team.id }, { coach: coach.id, $pull: { athletes: athlete._id } });
  await get(coach, path, 404);
  await post(coach, path, original, 404);
  await patch(coach, path + suffix, original, 404);
  await Team.updateOne({ _id: team.id }, { $addToSet: { athletes: athlete._id } });
  assert.deepEqual((await get(coach, path)).notes, [saved]);
});
