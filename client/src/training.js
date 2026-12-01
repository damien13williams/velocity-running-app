export const kmPerMile = 1.609344;
export const miles = (km) => (km / kmPerMile).toLocaleString(undefined, { maximumFractionDigits: 2 });
export const label = (value) => value.replaceAll("_", " ").replace(/^./, (letter) => letter.toUpperCase());

export function formatDate(date) {
  return new Date(date).toLocaleDateString([], { dateStyle: "medium", timeZone: "UTC" });
}

export function dayKey(date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function weekDays(today) {
  const monday = new Date(today);
  monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(monday);
    date.setDate(date.getDate() + index);
    return { key: dayKey(date), label: date.toLocaleDateString([], { weekday: "short" }) };
  });
}

export function durationParts(total) {
  return total == null ? ["", "", ""] : [
    Math.floor(total / 3600),
    Math.floor(total / 60) % 60,
    total % 60,
  ];
}

export function durationSeconds(parts) {
  if (parts.every((part) => part === "")) return null;
  const amounts = parts.map(Number);
  const [hours, minutes, seconds] = amounts;
  const total = hours * 3600 + minutes * 60 + seconds;
  if (amounts.some((amount) => !Number.isSafeInteger(amount) || amount < 0) ||
      minutes > 59 || seconds > 59 || !Number.isSafeInteger(total)) {
    throw new RangeError("Enter whole hours and use 0–59 for minutes and seconds.");
  }
  return total;
}

export function formatElapsedTime(total) {
  if (total == null) return "—";
  const [hours, minutes, seconds] = durationParts(total);
  const pad = (value) => String(value).padStart(2, "0");
  return hours ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
}

export const workoutTypes = ["easy", "long_run", "tempo", "threshold", "intervals", "vo2_max", "speed", "recovery",
  "race", "cross_training", "strength", "rest", "other"];

export function sessionLabel(workout) {
  if (workout.scheduledTime) {
    const [hour, minute] = workout.scheduledTime.split(":").map(Number);
    return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
  }
  return workout.session?.toUpperCase() || "";
}

export function personalizedWorkout(assignment) {
  const workout = assignment.workout;
  return {
    ...workout,
    plannedDistanceKm: assignment.plannedDistanceKmOverride ?? workout.plannedDistanceKm,
    estimatedDurationSeconds: assignment.estimatedDurationOverride ?? workout.estimatedDurationSeconds,
    description: assignment.instructionsOverride ?? workout.description,
    targetPace: assignment.targetPaceOverride ?? workout.targetPace,
    segments: assignment.workoutSegmentsOverride ?? workout.segments,
  };
}
