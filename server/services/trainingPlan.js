const mongoose = require("mongoose");

const types = ["easy", "long_run", "tempo", "threshold", "intervals", "vo2_max", "speed", "recovery",
  "race", "cross_training", "strength", "rest", "other"];
const textFields = ["warmup", "mainSet", "cooldown", "recovery", "targetPace", "coachingNotes"];
const segment = new mongoose.Schema({
  name: { type: String, required: true, maxlength: 120 },
  instructions: { type: String, default: "", maxlength: 1000 },
}, { _id: false });
const detailFields = {
  estimatedDurationSeconds: { type: Number, min: 0, default: null },
  segments: { type: [segment], default: undefined },
  ...Object.fromEntries(textFields.map((name) => [name, { type: String, maxlength: 4000 }])),
};
const planFields = {
  title: { type: String, required: true, trim: true, maxlength: 160 },
  description: { type: String, default: "", trim: true, maxlength: 8000 },
  type: { type: String, enum: types, default: "other" },
  plannedDistanceKm: { type: Number, min: 0, default: null },
  ...detailFields,
};
const scheduleFields = {
  session: { type: String, enum: ["", "am", "pm"], default: "" },
  scheduledTime: { type: String, default: "" },
};
const validId = (value) => typeof value === "string" && mongoose.isObjectIdOrHexString(value);
const copyFields = (source, fields) => Object.fromEntries(Object.keys(fields)
  .filter((key) => source[key] !== undefined).map((key) => [key, source[key]]));
const dayMs = 86400000;
function parseDay(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(value);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value ? date : null;
}
function dateRange(from, through, maxDays = 455) {
  const first = parseDay(from);
  const last = parseDay(through);
  if (!first || !last || last < first || last - first > maxDays * dayMs) return null;
  return { $gte: first, $lt: new Date(+last + dayMs) };
}
function monday(value) {
  const date = parseDay(value);
  return date?.getUTCDay() === 1 ? date : null;
}
const validNumber = (value, min = 0, max = Infinity) =>
  value === null || (Number.isFinite(value) && value >= min && value <= max);
const validDuration = (value) => value === null || (Number.isSafeInteger(value) && value >= 0);
const validText = (value, max) => typeof value === "string" && value.length <= max;
const validSegments = (value) => Array.isArray(value) && value.length <= 30 && value.every((item) =>
  validText(item?.name, 120) && item.name.trim() && validText(item.instructions ?? "", 1000));

function validatePlan(body) {
  const { title, description = "", type = "other", plannedDistanceKm = null, estimatedDurationSeconds = null } = body;
  if (!validText(title, 160) || !title.trim()) return { error: "Enter a workout title of up to 160 characters." };
  if (!validText(description, 8000) || !types.includes(type)) return { error: "Invalid workout type or description." };
  if (!validNumber(plannedDistanceKm) || !validDuration(estimatedDurationSeconds)) {
    return { error: "Enter a valid planned distance and estimated duration." };
  }
  if (textFields.some((key) => body[key] !== undefined && !validText(body[key], 4000)) ||
      (body.segments !== undefined && !validSegments(body.segments))) {
    return { error: "Check the coaching instructions and workout segments (up to 30)." };
  }
  return { fields: {
    ...copyFields(body, detailFields), title: title.trim(), description, type, plannedDistanceKm, estimatedDurationSeconds,
    ...(body.segments && { segments: body.segments.map(({ name, instructions = "" }) => ({ name: name.trim(), instructions })) }),
  } };
}

function validateWorkout(body) {
  const plan = validatePlan(body);
  if (plan.error) return plan;
  const { scheduledDate, session = "", scheduledTime = "" } = body;
  const date = parseDay(scheduledDate) ||
    (typeof scheduledDate === "string" && scheduledDate.includes("T") && parseDay(scheduledDate.slice(0, 10)) &&
      Number.isFinite(Date.parse(scheduledDate)) && new Date(scheduledDate));
  if (!date) return { error: "A valid workout date is required." };
  if (!["", "am", "pm"].includes(session) || typeof scheduledTime !== "string" ||
      (scheduledTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(scheduledTime))) {
    return { error: "Choose AM, PM, or a valid local time." };
  }
  return { fields: { ...plan.fields, scheduledDate: date, session, scheduledTime } };
}

function selectRoster(team, { athleteIds = [], groupIds = [], wholeTeam = false }) {
  if (typeof wholeTeam !== "boolean" || !Array.isArray(athleteIds) || !Array.isArray(groupIds) ||
      [...athleteIds, ...groupIds].some((id) => !validId(id))) {
    return { error: "Invalid athlete or group selection." };
  }
  const roster = new Set(team.athletes.map(String));
  const groups = new Map((team.trainingGroups || []).map((group) => [String(group._id), group.athletes.map(String)]));
  const people = athleteIds.map((id) => id.toLowerCase());
  const selectedGroups = groupIds.map((id) => id.toLowerCase());
  if (people.some((id) => !roster.has(id)) || selectedGroups.some((id) => !groups.has(id))) {
    return { error: "Select athletes and groups from this team." };
  }
  return { ids: wholeTeam ? [...roster] : [...new Set([...people, ...selectedGroups.flatMap((id) => groups.get(id))])]
    .filter((id) => roster.has(id)) };
}

function buildCopies(source, sourceWeek, destinationWeek, team, coach, athletes, sourceOverrides = new Map()) {
  return source.map((item) => {
    const sourceDay = parseDay(new Date(item.scheduledDate).toISOString().slice(0, 10));
    const workout = {
      ...copyFields(item, planFields), ...copyFields(item, scheduleFields),
      _id: new mongoose.Types.ObjectId(), team, coach,
      scheduledDate: new Date(+destinationWeek + (+sourceDay - +sourceWeek)),
    };
    return { workout, assignments: athletes.map((athlete) => ({
      ...copyFields(sourceOverrides.get(`${item._id}:${athlete}`) || {}, overrides),
      workout: workout._id, athlete, status: "assigned",
    })) };
  });
}

function workoutKey(workout) {
  return JSON.stringify([new Date(workout.scheduledDate).toISOString().slice(0, 10), workout.title.trim().toLowerCase(),
    workout.scheduledTime || workout.session || ""]);
}

const overrides = {
  plannedDistanceKmOverride: { type: Number, min: 0 },
  estimatedDurationOverride: { type: Number, min: 0 },
  instructionsOverride: { type: String, maxlength: 8000 },
  targetPaceOverride: { type: String, maxlength: 4000 },
  workoutSegmentsOverride: { type: [segment], default: undefined },
};
// Public training data shared by the dashboard and workout list projections.
const planKeys = [...Object.keys(planFields), ...Object.keys(scheduleFields)];
const overrideKeys = Object.keys(overrides);
const workoutFields = ["team scheduledDate archived", ...planKeys].join(" ");
const assignmentFields = ["workout athlete status actualDistanceKm durationSeconds rpe notes submittedAt completedAt updatedAt", ...overrideKeys].join(" ");

function validateOverrides(body) {
  const values = copyFields(body, overrides);
  if (!Object.keys(values).length || Object.entries(values).some(([key, value]) => value !== null &&
      !(key === "plannedDistanceKmOverride" ? validNumber(value) :
        key === "estimatedDurationOverride" ? validDuration(value) :
        key === "workoutSegmentsOverride" ? validSegments(value) :
        validText(value, key === "instructionsOverride" ? 8000 : 4000)))) return null;
  return values;
}

module.exports = { planFields, scheduleFields, overrides, validId, validNumber, parseDay, dateRange, monday, dayMs,
  planKeys, overrideKeys, workoutFields, assignmentFields,
  copyFields, validatePlan, validateWorkout, validateOverrides, selectRoster, buildCopies, workoutKey };
