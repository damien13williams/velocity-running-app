const { parseDay } = require("./trainingPlan");

function invalid(message) {
  throw Object.assign(new Error(message), { status: 400 });
}

function validateFields(body, allowed, required = []) {
  if (!body || typeof body !== "object" || Array.isArray(body) || !Object.keys(body).length ||
      Object.keys(body).some((key) => !allowed.includes(key)) ||
      required.some((key) => !Object.hasOwn(body, key))) {
    invalid("Check the required and permitted fields.");
  }
  return { ...body };
}

function cleanText(value, limit) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > limit) {
    invalid(`Enter between 1 and ${limit} characters.`);
  }
  return value.trim();
}

function validateRecord(body, race, creating) {
  const date = race ? "date" : "targetDate";
  const seconds = race ? "timeSeconds" : "targetSeconds";
  const common = ["event", date, seconds];
  const fields = validateFields(body, [...common, race ? "archived" : "status"], creating ? common : []);
  if ("event" in fields) fields.event = cleanText(fields.event, 60);
  if (date in fields && !parseDay(fields[date])) invalid("Enter a valid calendar date.");
  // Results have local calendar dates. Allow today even in the furthest-ahead time zone.
  if (race && fields.date && fields.date > new Date(Date.now() + 14 * 3600000).toISOString().slice(0, 10)) {
    invalid("Race results cannot be in the future.");
  }
  if (seconds in fields) {
    const value = fields[seconds];
    if (!Number.isFinite(value) || value <= 0 || !Number.isSafeInteger(Math.round(value * 1000)) ||
        Math.round(value * 1000) / 1000 !== value) invalid("Enter a positive time in seconds with up to three decimal places.");
  }
  if ("archived" in fields && typeof fields.archived !== "boolean") invalid("Invalid archive setting.");
  if ("status" in fields && !["active", "completed", "archived"].includes(fields.status)) invalid("Invalid goal status.");
  return fields;
}

// Fastest eligible time per event. Prefer verified results, then earliest date on ties.
function personalRecords(races) {
  const best = new Map();
  for (const race of races) {
    if (race.archived) continue;
    const key = race.event.trim().toLowerCase();
    const previous = best.get(key);
    if (!previous || race.timeSeconds < previous.timeSeconds ||
        (race.timeSeconds === previous.timeSeconds && (race.verified !== previous.verified
          ? race.verified : race.date < previous.date))) best.set(key, race);
  }
  return [...best.values()];
}

module.exports = { validateFields, cleanText, validateRecord, personalRecords };
