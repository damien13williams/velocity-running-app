import { coachEntries, moveDay } from "../dashboard/metrics.js";

export function mondayOf(day) {
  return moveDay(day, -((new Date(day).getUTCDay() + 6) % 7));
}

export function moveMonth(day, amount) {
  const date = new Date(`${day.slice(0, 7)}-01`);
  date.setUTCMonth(date.getUTCMonth() + amount);
  return date.toISOString().slice(0, 10);
}

export function calendarDays(day, monthly) {
  const first = monthly ? `${day.slice(0, 7)}-01` : day;
  const start = mondayOf(first);
  const end = monthly ? mondayOf(moveDay(moveMonth(first, 1), -1)) : start;
  const result = [];
  for (let cursor = start; cursor <= end; cursor = moveDay(cursor, 7)) {
    result.push(...Array.from({ length: 7 }, (_, index) => moveDay(cursor, index)));
  }
  return result;
}

export function scopedEntries(data, teamId, group, athlete) {
  const team = data.teams.find((item) => item._id === teamId);
  const ids = team?.trainingGroups?.find((item) => item._id === group)?.athletes;
  return coachEntries(data).filter((entry) => (!athlete || entry.athleteId === athlete) && (!ids || ids.includes(entry.athleteId)));
}
