import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { coachEntries, dashboardDates, dashboardPath, moveDay, summaries } from "../src/components/dashboard/metrics.js";
import { demoApi, demoUsers, selectUser, resetDemo } from "../src/demo/adapter.js";

// Keep today's pending run stable even when CI runs on the Sunday rest day.
const now = new Date(2026, 11, 29, 12);
const dates = dashboardDates(now);
const dashboard = (role = "coach", from = moveDay(dates.monday, -56), through = dates.sunday) =>
  demoApi(dashboardPath(role, from, through));
const denied = (response) => assert.rejects(response, error => [403, 404].includes(error.status));
const active = async () => (await demoApi("/users/me")).user;

beforeEach(t => {
  t.mock.timers.enable({ apis: ["Date"], now: now.getTime() });
  const values = new Map([["token", "ordinary-session"], ["workspaceId", "ordinary-workspace"]]);
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key),
  } });
  const network = t.mock.method(globalThis, "fetch", () => { throw new Error("Unexpected network call"); });
  t.after(() => {
    delete globalThis.sessionStorage;
    assert.equal(network.mock.callCount(), 0);
    assert.equal(values.get("token"), "ordinary-session");
    assert.equal(values.get("workspaceId"), "ordinary-workspace");
  });
  resetDemo();
});

test("fictional programs have independent rosters, groups, race history and current plans", async () => {
  const owners = demoUsers().filter(user => user.workspaceRole === "owner");
  assert.ok(owners.length >= 2);
  const athletes = new Set();
  const teams = new Set();
  for (const owner of owners) {
    selectUser(owner._id);
    const data = await dashboard();
    assert.equal(data.teams.length, 1);
    const [team] = data.teams;
    assert.ok(!teams.has(team._id));
    for (const previous of teams) await denied(demoApi("/teams/" + previous));
    teams.add(team._id);
    const roster = team.athletes.map(person => person._id);
    for (const id of roster) {
      assert.ok(!athletes.has(id));
      athletes.add(id);
    }
    assert.ok(team.trainingGroups.length > 0);
    for (const group of team.trainingGroups) {
      assert.ok(group.athletes.length > 0 && group.athletes.every(id => roster.includes(id)));
    }
    assert.ok(data.workouts.every(workout => workout.team === team._id));
    assert.ok(data.assignments.every(entry => roster.includes(entry.athlete._id)));
    const days = data.workouts.map(workout => workout.scheduledDate.slice(0, 10));
    assert.ok(days.every(day => day >= moveDay(dates.monday, -56) && day <= dates.sunday));
    for (let week = 0; week <= 8; week++) assert.ok(days.some(day =>
      day >= moveDay(dates.monday, -week * 7) && day <= moveDay(dates.sunday, -week * 7)));
    const detail = await demoApi("/teams/" + team._id);
    for (const person of detail.team.athletes) assert.match(person.email, /@example\.invalid$/);
    selectUser(roster[0]);
    const profile = await demoApi("/profile");
    assert.ok(profile.races.length && profile.prs.length && profile.goals.length);
  }
  assert.ok(athletes.size >= 14);
});

test("dashboard totals reconcile with individual assignments and completed logs across eight weeks", async () => {
  const data = await dashboard("coach", moveDay(dates.monday, -56), moveDay(dates.monday, -1));
  const entries = coachEntries(data);
  assert.equal(entries.length, data.assignments.length);
  const keys = new Set(data.assignments.map(a => a.workout + ":" + a.athlete._id));
  assert.equal(keys.size, entries.length);
  const totals = summaries(entries);
  assert.deepEqual([totals.scheduled, totals.completed, totals.planned, Math.round(totals.actual * 10)],
    [384, 350, 2868, 26113]);
  const plans = new Map(data.workouts.map(workout => [workout._id, workout]));
  const eligible = data.assignments.filter(a => plans.get(a.workout).type !== "rest");
  const logs = eligible.filter(a => a.status === "completed");
  assert.ok(logs.length > 0 && logs.length < eligible.length);
  const actual = logs.reduce((sum, a) => sum + a.actualDistanceKm, 0);
  const planned = eligible.reduce((sum, a) => sum + (a.plannedDistanceKmOverride ?? plans.get(a.workout).plannedDistanceKm), 0);
  assert.equal(totals.scheduled, eligible.length);
  assert.equal(totals.completed, logs.length);
  assert.equal(totals.actual, actual);
  assert.equal(totals.planned, planned);
  assert.equal(totals.seconds, logs.reduce((sum, a) => sum + a.durationSeconds, 0));
  assert.equal(totals.averageKm, actual / new Set(eligible.map(a => a.athlete._id)).size);
});

test("athlete submissions update the coach view and reset restores the original plan", async () => {
  const coach = await active();
  const athlete = demoUsers().find(user => user.role === "athlete");
  const original = await dashboard("coach", dates.today, dates.today);
  const before = summaries(coachEntries(original));
  selectUser(athlete._id);
  assert.equal((await active())._id, athlete._id);
  const { assignments } = await dashboard("athlete", dates.today, dates.today);
  const pending = assignments.find(a => a.status === "assigned" && a.workout.type !== "rest");
  assert.ok(pending);
  const url = "/workouts/assignments/";
  const options = { method: "PATCH", body: {
    status: "completed", actualDistanceKm: 6, durationSeconds: 1800, rpe: 5, notes: "Synthetic QA log",
  } };
  const peer = original.assignments.find(a => a.athlete._id !== athlete._id);
  await denied(demoApi(url + peer._id, options));
  await demoApi(url + pending._id, options);
  selectUser(coach._id);
  const updated = await dashboard("coach", dates.today, dates.today);
  const after = summaries(coachEntries(updated));
  assert.equal(after.completed, before.completed + 1);
  assert.ok(Math.abs(after.actual - before.actual - 6) < 1e-8);
  assert.equal(after.planned, before.planned);
  assert.equal(updated.assignments.find(a => a._id === pending._id).notes, options.body.notes);
  selectUser(athlete._id);
  resetDemo();
  assert.equal((await active())._id, coach._id);
  assert.deepEqual(summaries(coachEntries(await dashboard("coach", dates.today, dates.today))), before);
});

test("coach creates an individual workout while assistants and athletes cannot write plans", async () => {
  const [team] = (await dashboard()).teams;
  const athlete = team.athletes[0]._id;
  const options = { method: "POST", body: {
    teamId: team._id, title: "Synthetic QA session", type: "easy", plannedDistanceKm: 7,
    scheduledDate: dates.sunday, athleteIds: [athlete],
  } };
  const { workout } = await demoApi("/workouts", options);
  const data = await dashboard();
  assert.deepEqual(data.assignments.filter(a => a.workout === workout._id).map(a => a.athlete._id), [athlete]);
  selectUser(demoUsers().find(user => user.workspaceRole === "assistant")._id);
  await denied(demoApi("/workouts", options));
  selectUser(athlete);
  await denied(demoApi("/workouts", options));
  assert.ok((await dashboard("athlete")).assignments.some(a => a.workout._id === workout._id));
  resetDemo();
  assert.ok(!(await dashboard()).workouts.some(item => item.title === options.body.title));
});

test("account, invitation and recovery endpoints never contact a server", async () => {
  for (const action of ["login", "register", "forgot-password", "reset-password", "invitations", "invitations/accept"]) {
    await denied(demoApi("/users/" + action, { method: "POST", body: {} }));
  }
});

test("private notes remain separate from the assistant and athlete views after role changes", async () => {
  const coach = await active();
  const [team] = (await dashboard()).teams;
  const athlete = team.athletes[0]._id;
  const detail = "/teams/" + team._id + "/athletes/" + athlete;
  const notes = detail + "/notes";
  const body = { text: "Fictional coach-only observation" };
  await demoApi(notes, { method: "POST", body });
  selectUser(demoUsers().find(user => user.workspaceRole === "assistant")._id);
  await denied(demoApi(notes));
  assert.ok(!JSON.stringify(await demoApi(detail)).includes(body.text));
  assert.ok((await dashboard()).teams[0].athletes.every(person => !person.email));
  selectUser(athlete);
  await denied(demoApi(notes));
  assert.ok(!JSON.stringify(await demoApi("/profile")).includes(body.text));
  assert.ok(!JSON.stringify(await dashboard("athlete")).includes(body.text));
  selectUser(coach._id);
  assert.ok((await demoApi(notes)).notes.some(note => note.text === body.text));
  resetDemo();
  assert.ok(!(await demoApi(notes)).notes.some(note => note.text === body.text));
});

test("week copies keep individual targets, clear logs and reject duplicate sessions", async () => {
  const sourceWeek = moveDay(dates.monday, -7);
  const destinationWeek = moveDay(dates.monday, 14);
  const data = await dashboard("coach", sourceWeek, moveDay(sourceWeek, 6));
  const entry = data.assignments.find(a => a.plannedDistanceKmOverride && a.status === "completed");
  const teamId = data.teams[0]._id;
  const body = { sourceWeek, destinationWeek, sourceTeamId: teamId, teamId,
    workoutIds: [entry.workout], athleteIds: [entry.athlete._id] };
  const copy = () => demoApi("/planner/duplicate-week", { method: "POST", body });
  assert.equal((await copy()).copied, 1);
  await assert.rejects(copy(), { status: 409 });
  const { assignments } = await dashboard("coach", destinationWeek, moveDay(destinationWeek, 6));
  assert.equal(assignments.length, 1);
  assert.equal(assignments[0].plannedDistanceKmOverride, entry.plannedDistanceKmOverride);
  assert.equal(assignments[0].status, "assigned");
  assert.equal(assignments[0].actualDistanceKm, null);
  assert.equal(assignments[0].notes, "");
});

test("athlete corrections recalculate PRs and preserve race and goal history", async () => {
  selectUser(demoUsers().find(user => user.role === "athlete")._id);
  const { prs: [best], goals: [goal] } = await demoApi("/profile");
  await demoApi("/profile/races/" + best._id, { method: "PATCH", body: { timeSeconds: best.timeSeconds + 120 } });
  await demoApi("/profile/goals/" + goal._id, { method: "PATCH", body: { status: "completed" } });
  const result = await demoApi("/profile");
  const corrected = result.races.find(race => race._id === best._id);
  assert.equal(corrected.verified, false);
  assert.equal(corrected.history[0].timeSeconds, best.timeSeconds);
  assert.notEqual(result.prs[0]._id, best._id);
  assert.equal(result.goals[0].status, "completed");
  assert.equal(result.goals[0].history[0].status, goal.status);
});

test("simulated roster protects leadership, rejects stale edits and preserves personal submissions", async () => {
  const owner = await active();
  const [team] = (await dashboard()).teams;
  const path = "/teams/" + team._id + "/roster";
  const read = () => demoApi(path);
  const change = (revision, action, userId, role) => demoApi(path, { method: "POST", body: { revision, action, userId, role } });
  const initial = await read();
  const helper = initial.members.find(u => u.role === "assistant")._id;
  const runner = initial.members.find(u => u.role === "athlete")._id;
  const newCoach = initial.candidates.find(u => u.role === "coach")._id;
  await denied(change(0, "role", helper, "owner"));
  await change(0, "add", newCoach, "coach");
  await assert.rejects(change(0, "head", helper), { status: 409 });
  await change(1, "head", helper);
  await denied(change(2, "remove", helper));
  selectUser(helper);
  await denied(change(2, "head", newCoach));
  await denied(change(2, "remove", owner._id));
  await change(2, "role", newCoach, "assistant");
  await change(3, "remove", runner);
  selectUser(runner);
  const history = (await demoApi("/workouts/my")).assignments;
  assert.ok(history.length && history.every(a => a.workout.archived && !a.workout.team && a.status !== "assigned"));
  await denied(read());
  selectUser(owner._id);
  await change(4, "head", newCoach);
  selectUser(helper);
  await denied(read());
  await denied(change(5, "reclaim"));
  selectUser(owner._id);
  await change(5, "reclaim");
  assert.equal((await read()).headId, owner._id);
  await change(6, "remove", newCoach);
  resetDemo();
  assert.deepEqual(await read(), initial);
});
