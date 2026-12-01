import { kmPerMile, durationSeconds } from "../../training.js";

export const control = "w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600";
export const coachingFields = {
  warmup: "Warm-up", mainSet: "Main workout", recovery: "Recovery", cooldown: "Cooldown",
  targetPace: "Target pace or range", coachingNotes: "Coaching notes",
};
export const distanceInput = (value) => value == null ? "" : Number((value / kmPerMile).toFixed(6));
export const readDistance = (value) => value === "" ? null : Number(value) * kmPerMile;
export const eligible = (team) => team.athletes.filter((athlete) => athlete.role === "athlete");
export const athleteName = (athlete) => [athlete.firstName, athlete.lastName].join(" ");

export function readAudience(form, allowDraft = false) {
  const wholeTeam = form.has("wholeTeam");
  const groupIds = form.getAll("groupIds");
  const athleteIds = form.getAll("athleteIds");
  return allowDraft && !wholeTeam && !groupIds.length && !athleteIds.length ? {} : { wholeTeam, groupIds, athleteIds };
}

export const timeFields = ["Hours", "Minutes", "Seconds"];
export const readTime = (form, prefix = "estimate") => durationSeconds(timeFields.map((name) => form.get(prefix + name)));
