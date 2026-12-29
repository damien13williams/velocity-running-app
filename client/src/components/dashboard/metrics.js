import { dayKey, kmPerMile, personalizedWorkout, sessionLabel, weekDays } from "../../training.js";

export function moveDay(day, amount) {
  const date = new Date(day);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

export const getDay = (entry) => entry.workout.scheduledDate.slice(0, 10);
export const isActive = (entry) => !entry.workout.archived;
export const submitted = (entry) => entry.status !== "assigned";
export const submissionDate = (entry) => entry.submittedAt || entry.completedAt || entry.updatedAt;
export const pending = (entry) => isActive(entry) && entry.workout.type !== "rest" && !submitted(entry);
export const within = (entries, from, to) => entries.filter((entry) => getDay(entry) >= from && getDay(entry) <= to);
export const fullName = (person) => person ? `${person.firstName} ${person.lastName}` : "Former athlete";
const number = (value) => Number.isFinite(value) && value >= 0 ? value : 0;

export function summaries(entries) {
  const summary = { planned: 0, actual: 0, scheduled: 0, completed: 0, seconds: 0, effort: 0, efforts: 0 };
  const athletes = new Set();
  for (const entry of entries) {
    const { workout } = entry;
    if (workout.type === "rest" || (workout.archived && !submitted(entry))) continue;
    if (entry.athleteId) athletes.add(entry.athleteId);
    summary.planned += number(entry.plannedDistanceKmOverride ?? workout.plannedDistanceKm);
    summary.scheduled++;
    if (entry.status !== "completed") continue;
    summary.actual += number(entry.actualDistanceKm);
    summary.seconds += number(entry.durationSeconds);
    summary.completed++;
    if (Number.isFinite(entry.rpe) && entry.rpe >= 1 && entry.rpe <= 10) {
      summary.effort += entry.rpe;
      summary.efforts++;
    }
  }
  return { ...summary,
    averageKm: athletes.size ? summary.actual / athletes.size : null,
    averageRpe: summary.efforts ? summary.effort / summary.efforts : null };
}

export const percent = (actual, planned) => planned > 0 ? Math.round(actual / planned * 100) : null;
export const showPercent = (value) => value == null ? "—" : `${value}%`;
export const distanceValue = (km, unit) => km / (unit === "km" ? 1 : kmPerMile);
export const decimal = (value) => value == null ? "—" : value.toLocaleString(undefined, { maximumFractionDigits: 1 });
export const distance = (km, unit) => km == null ? "—" : `${decimal(distanceValue(km, unit))} ${unit}`;

export function duration(seconds) {
  if (seconds == null || !Number.isFinite(seconds)) return "—";
  const minutes = Math.floor(seconds / 60);
  if (!minutes) return `${seconds}s`;
  return minutes < 60 ? `${minutes}m${seconds % 60 ? ` ${seconds % 60}s` : ""}`
    : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

export function pace(km, seconds, unit) {
  if (!(km > 0) || !(seconds > 0)) return "—";
  const total = Math.round(seconds / distanceValue(km, unit));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")} /${unit}`;
}

export function dashboardDates(now = new Date()) {
  const today = dayKey(now);
  const monday = weekDays(now)[0].key;
  const year = `${today.slice(0, 4)}-01-01`;
  const trendStart = moveDay(monday, -77);
  return { today, monday, sunday: moveDay(monday, 6), year, month: `${today.slice(0, 7)}-01`,
    from: year < trendStart ? year : trendStart, through: moveDay(monday, 55) };
}

export const dashboardPath = (role, from, through, team) =>
  `/dashboard/${role}?${new URLSearchParams({ from, through, ...(role === "coach" && team && { team }) })}`;

export const workoutLink = (workout, options = {}) =>
  `/workouts?${new URLSearchParams({ team: workout.team, workout: workout._id, ...options })}`;
export const trainingLink = (entry, edit = false) =>
  `/training?${new URLSearchParams({ assignment: entry._id, ...(entry.activeTeam && { team: entry.activeTeam }), ...(edit && { log: "1" }) })}`;

export function coachEntries(data) {
  const workouts = new Map(data.workouts.map((workout) => [workout._id, workout]));
  return data.assignments.flatMap((entry) => {
    const workout = workouts.get(entry.workout);
    return workout ? [{ ...entry, athleteId: entry.athlete?._id, workout: personalizedWorkout({ ...entry, workout }) }] : [];
  });
}

export function groupEntries(entries) {
  const grouped = new Map();
  for (const entry of entries) {
    const id = entry.workout._id;
    if (!grouped.has(id)) grouped.set(id, { workout: entry.workout, entries: [] });
    grouped.get(id).entries.push(entry);
  }
  return [...grouped.values()].sort((a, b) => compareWorkouts(a.workout, b.workout));
}

export function assignedGroups(team, entries) {
  const assignedIds = new Set(entries.map((entry) => entry.athleteId));
  return (team?.trainingGroups || []).filter((group) => group.athletes.some((id) => assignedIds.has(id)))
    .map((group) => group.name);
}

export function compareWorkouts(a, b) {
  return a.scheduledDate.slice(0, 10).localeCompare(b.scheduledDate.slice(0, 10)) ||
    sessionOrder(a) - sessionOrder(b) || a.title.localeCompare(b.title);
}

function sessionOrder(workout) {
  if (workout.scheduledTime) {
    const [hour, minute] = workout.scheduledTime.split(":").map(Number);
    return hour * 60 + minute;
  }
  const session = sessionLabel(workout);
  return session === "AM" ? 0 : session === "PM" ? 720 : 1440;
}

// Resolve collisions before sorting or paging so labels stay stable across pages.
export function mileageLabels(people) {
  const labels = new Map();
  const surnames = Map.groupBy(people, person => person.lastName.trim().toLowerCase());
  for (const group of surnames.values()) {
    const byInitial = Map.groupBy(group, person => Array.from(person.firstName.trim())[0]?.toUpperCase());
    const byName = Map.groupBy(group, person => fullName(person).toLowerCase());
    for (const [initial, matches] of byInitial) {
      for (const person of matches) {
        const namesakes = byName.get(fullName(person).toLowerCase());
        let label = person.lastName;
        if (group.length > 1) label = initial + ". " + person.lastName;
        if (matches.length > 1) label = fullName(person);
        if (namesakes.length > 1) label = (namesakes.indexOf(person) + 1) + " · " + label;
        labels.set(person._id, label);
      }
    }
  }
  return labels;
}
