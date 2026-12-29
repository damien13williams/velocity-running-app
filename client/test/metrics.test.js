import test from "node:test";
import assert from "node:assert/strict";
import { mileageLabels, dashboardPath, trainingLink, coachEntries, compareWorkouts, dashboardDates, pace, distanceValue, moveDay, percent, summaries, within } from "../src/components/dashboard/metrics.js";

function entry(athleteId, status, workout = {}, fields = {}) {
  return { athleteId, status, workout: { plannedDistanceKm: 5, ...workout }, ...fields };
}

test("planned mileage counts each assignment including zero overrides, actuals use completed logs only", () => {
  const stats = summaries([
    entry("a", "completed", {}, { plannedDistanceKmOverride: 8, actualDistanceKm: 6, durationSeconds: 1800, rpe: 4 }),
    entry("a", "completed", {}, { plannedDistanceKmOverride: 0, actualDistanceKm: 2, durationSeconds: 600, rpe: 8 }),
    entry("b", "assigned"),
    entry("b", "missed", {}, { actualDistanceKm: 12, durationSeconds: 60, rpe: 10 }),
  ]);
  assert.equal(stats.planned, 18);
  assert.equal(stats.actual, 8);
  assert.equal(stats.seconds, 2400);
  assert.equal(stats.averageRpe, 6);
  assert.equal(percent(stats.completed, stats.scheduled), 50);
  assert.equal(distanceValue(1.609344, "mi"), 1);
});

test("averages include distinct assigned athletes without logs and exclude rest or unsubmitted archives", () => {
  const logged = { actualDistanceKm: 6 };
  const stats = summaries([
    entry("a", "completed", { archived: true }, logged),
    entry("a", "completed", {}, logged),
    entry("b", "assigned"),
    entry("c", "assigned", { archived: true }),
    entry("d", "completed", { type: "rest" }, logged),
    entry("a", "skipped", { archived: true }),
  ]);
  assert.equal(stats.scheduled, 4);
  assert.equal(stats.completed, 2);
  assert.equal(stats.planned, 20);
  assert.equal(stats.actual, 12);
  assert.equal(stats.averageKm, 6);
  assert.equal(summaries([]).averageKm, null);
  assert.equal(percent(0, 0), null);
});

test("viewer-local Sunday and Monday span year and daylight saving boundaries", () => {
  const sunday = dashboardDates(new Date(2027, 0, 3, 23, 59));
  assert.equal(sunday.monday, "2026-12-28");
  assert.equal(sunday.sunday, "2027-01-03");
  assert.equal(sunday.year, "2027-01-01");
  assert.equal(dashboardDates(new Date(2027, 0, 4)).monday, "2027-01-04");
  assert.equal(dashboardDates(new Date(2027, 2, 14, 23)).monday, "2027-03-08");
  assert.equal(moveDay("2028-03-01", -1), "2028-02-29");
});

test("scheduled UTC day determines inclusive range regardless of submission date", () => {
  const entries = ["07", "08", "14", "15"].map(day => entry("a", "completed",
    { scheduledDate: `2027-03-${day}T00:00:00.000Z` }, { submittedAt: "2027-03-20" }));
  assert.deepEqual(within(entries, "2027-03-08", "2027-03-14"), entries.slice(1, 3));
});

test("coach totals use the shared plan for null overrides and preserve an explicit zero", () => {
  const workout = { _id: "run", plannedDistanceKm: 8, type: "easy" };
  const rows = coachEntries({
    workouts: [workout],
    assignments: [null, 0, 4].map((plannedDistanceKmOverride, index) => ({
      workout: "run", athlete: { _id: String(index) }, plannedDistanceKmOverride, status: "assigned",
    })),
  });
  assert.deepEqual(rows.map(row => row.workout.plannedDistanceKm), [8, 0, 4]);
  assert.equal(summaries(rows).planned, 12);
  assert.equal(workout.plannedDistanceKm, 8);
});

test("former-team history retains planned and actual distance without inventing effort or pace", () => {
  const history = entry("a", "completed", { archived: true, title: "Past workout" },
    { actualDistanceKm: 5, rpe: null });
  const active = entry("a", "completed", {}, { actualDistanceKm: 5 });
  const stats = summaries([history, active]);
  assert.equal(percent(stats.actual, stats.planned), 100);
  assert.equal(stats.averageRpe, null);
  assert.equal(pace(0, 1200, "km"), "—");
  assert.equal(pace(5, 1500, "km"), "5:00 /km");
});

test("double sessions on the same calendar day sort by wall-clock time, then the next day", () => {
  const scheduledDate = "2027-03-14T00:00:00.000Z";
  const runs = [
    { scheduledDate, session: "pm", title: "Afternoon" },
    { scheduledDate: "2027-03-15", session: "am", title: "Tomorrow" },
    { scheduledDate, scheduledTime: "09:30", title: "Timed" },
    { scheduledDate, session: "am", title: "Morning" },
  ];
  assert.deepEqual(runs.sort(compareWorkouts).map(run => run.title),
    ["Morning", "Timed", "Afternoon", "Tomorrow"]);
});

test("team selection scopes coach queries without sending forbidden athlete query parameters", () => {
  const range = ["2026-12-28", "2027-01-03", "north"];
  assert.equal(dashboardPath("athlete", ...range), "/dashboard/athlete?from=2026-12-28&through=2027-01-03");
  assert.equal(dashboardPath("coach", ...range), "/dashboard/coach?from=2026-12-28&through=2027-01-03&team=north");
});

test("training links preserve active team and keep historical personal links unscoped", () => {
  assert.equal(trainingLink({ _id: "run", activeTeam: "north" }, true), "/training?assignment=run&team=north&log=1");
  assert.equal(trainingLink({ _id: "old" }), "/training?assignment=old");
});

test("mileage labels distinguish shared surnames, initials and full names without exposing IDs", () => {
  const people = ["Robin", "Taylor", "Riley", "Taylor", "Avery"].map((firstName, i) => ({
    _id: String(i), firstName, lastName: i === 4 ? "West" : "North",
  }));
  const labels = mileageLabels(people);
  assert.deepEqual(people.map(person => labels.get(person._id)), [
    "Robin North", "1 · Taylor North", "Riley North", "2 · Taylor North", "West",
  ]);
  assert.deepEqual([...mileageLabels(people.slice(0, 2)).values()], ["R. North", "T. North"]);
});
