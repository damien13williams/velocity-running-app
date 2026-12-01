const test = require("node:test");
const assert = require("node:assert/strict");
const { Types } = require("mongoose");
const { dateRange, monday, parseDay, selectRoster, validateWorkout, validateOverrides, buildCopies, workoutKey } =
  require("../services/trainingPlan");

const id = () => new Types.ObjectId().toString();

test("validates training dates, schedule fields, estimated durations and structured plans", () => {
  assert.equal(parseDay("2026-02-30"), null);
  assert.ok(monday("2026-11-30"));
  assert.equal(monday("2026-12-01"), null);
  assert.equal(dateRange("2026-12-07", "2026-12-01"), null);
  assert.equal(dateRange("2026-11-30", "2026-12-06").$lt.toISOString(), "2026-12-07T00:00:00.000Z");
  const plan = { title: "Threshold", type: "threshold", scheduledDate: "2026-12-01", session: "pm",
    scheduledTime: "16:30", estimatedDurationSeconds: 3600, segments: [{ name: "5 × 2 km", instructions: "60s recovery" }] };
  assert.deepEqual(validateWorkout(plan).fields.segments, plan.segments);
  assert.ok(validateWorkout({ ...plan, scheduledTime: "24:00" }).error);
  assert.ok(validateWorkout({ ...plan, estimatedDurationSeconds: 1.25 }).error);
  assert.ok(validateWorkout({ ...plan, segments: [{ name: " " }] }).error);
});

test("deduplicates groups and individuals and rejects IDs from another roster", () => {
  const first = id(), second = id(), other = id(), a = id(), b = id();
  const team = { athletes: [first, second], trainingGroups: [
    { _id: a, athletes: [first, other] }, { _id: b, athletes: [first, second] },
  ] };
  assert.deepEqual(selectRoster(team, { groupIds: [a, b], athleteIds: [first] }).ids, [first, second]);
  assert.ok(selectRoster(team, { athleteIds: [other] }).error);
  assert.ok(selectRoster(team, { groupIds: [id()] }).error);
});

test("weekly copies retain weekday, timing and eligible individualized fields with clean assignments", () => {
  const athlete = id(), other = id(), sourceId = id();
  const source = { _id: sourceId, scheduledDate: new Date("2026-12-01T16:00:00Z"),
    title: "Threshold", type: "threshold", session: "pm", scheduledTime: "16:30" };
  const old = { athlete, status: "completed", actualDistanceKm: 15, durationSeconds: 5000,
    rpe: 7, completedAt: new Date(), submittedAt: new Date(), notes: "Felt good",
    estimatedDurationOverride: 4800, plannedDistanceKmOverride: 12 };
  const [{ workout, assignments }] = buildCopies([source], monday("2026-11-30"), monday("2026-12-07"),
    id(), id(), [athlete, other], new Map([[`${sourceId}:${athlete}`, old]]));
  assert.notEqual(String(workout._id), sourceId);
  assert.equal(workout.scheduledDate.toISOString(), "2026-12-08T00:00:00.000Z");
  assert.equal(workout.session, "pm");
  assert.equal(workout.scheduledTime, "16:30");
  assert.equal(assignments.length, 2);
  assert.equal(assignments[0].plannedDistanceKmOverride, 12);
  assert.equal(assignments[0].estimatedDurationOverride, 4800);
  assert.equal(assignments[1].plannedDistanceKmOverride, undefined);
  for (const assignment of assignments) {
    assert.equal(assignment.status, "assigned");
    for (const field of ["actualDistanceKm", "durationSeconds", "rpe", "notes", "completedAt", "submittedAt"]) {
      assert.equal(assignment[field], undefined);
    }
  }
  assert.equal(workoutKey(workout), workoutKey({ ...workout, title: " THRESHOLD ", session: "" }));
  assert.notEqual(workoutKey(workout), workoutKey({ ...workout, scheduledTime: "17:00" }));
});

test("validates overrides and permits explicitly resetting a field", () => {
  assert.deepEqual(validateOverrides({ plannedDistanceKmOverride: 0, targetPaceOverride: null }),
    { plannedDistanceKmOverride: 0, targetPaceOverride: null });
  assert.equal(validateOverrides({ plannedDistanceKmOverride: -1 }), null);
  assert.equal(validateOverrides({ estimatedDurationOverride: 3.5 }), null);
  assert.equal(validateOverrides({ athlete: id() }), null);
});
