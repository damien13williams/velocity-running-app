import { prepareRoster, canManage, roster } from "./roster.js";
import { newId, seed } from "./data.js";
import { moveDay } from "../components/dashboard/metrics.js";

const key = "vt-demo-data-v2";
const token = "vt-demo-token";
const now = () => new Date().toISOString();
function fail(message = "Unavailable in this demo.", status = 403, extra = {}) {
  throw Object.assign(new Error(message), { status, data: { message, ...extra } });
}

function persist(db) {
  try {
    sessionStorage.setItem(key, JSON.stringify(db));
  } catch {
    fail("Demo storage is full. Reset the demo to continue.", 507);
  }
}

function read() {
  const saved = sessionStorage.getItem(key);
  if (saved) return JSON.parse(saved);
  const db = prepareRoster(seed(), newId);
  persist(db);
  return db;
}

function activate(user) {
  sessionStorage.setItem(token, user._id);
  sessionStorage.setItem("vt-demo-workspaceId", user.workspaceId);
  return user;
}

function active(db) {
  const id = sessionStorage.getItem(token);
  return db.programs.flatMap(p => p.users).find(u => !u.inactive && u._id === id) ?? activate(db.programs[0].users[0]);
}

export function currentUserId() {
  return active(read())._id;
}

export function demoUsers() {
  const db = read();
  active(db);
  return db.programs.flatMap(p => p.users).filter(u => !u.inactive);
}

export function selectUser(id) {
  const user = demoUsers().find(u => u._id === id);
  if (!user) fail();
  return activate(user);
}

export function resetDemo() {
  const db = prepareRoster(seed(), newId);
  persist(db);
  return activate(db.programs[0].users[0]);
}

const byId = (rows, id) => rows.find(row => row._id === id) ?? fail("Record not found.", 404);
const pick = (row, fields) => Object.fromEntries(fields.filter(k => row[k] !== undefined).map(k => [k, row[k]]));
const person = user => pick(user, ["_id", "firstName", "lastName", "role"]);
const plan = ["type", "title", "description", "plannedDistanceKm", "estimatedDurationSeconds", "segments",
  "warmup", "mainSet", "cooldown", "recovery", "targetPace", "coachingNotes"];
const schedule = [...plan, "scheduledDate", "session", "scheduledTime"];
const overrides = ["plannedDistanceKmOverride", "estimatedDurationOverride", "instructionsOverride",
  "targetPaceOverride", "workoutSegmentsOverride"];

function records(p, athlete, self) {
  const profile = self ? pick(athlete, ["_id", "firstName", "lastName", "email", "role"]) : person(athlete);
  const { races = [], goals = [] } = p.profiles[athlete._id] || {};
  const eligible = races.filter(r => !r.archived).sort((a, b) => a.timeSeconds - b.timeSeconds ||
    b.verified - a.verified || a.date.localeCompare(b.date));
  const best = new Map();
  for (const race of eligible) {
    const event = race.event.trim().toLowerCase();
    if (!best.has(event)) best.set(event, race);
  }
  const visible = rows => rows.map(row => {
    const copy = { ...row };
    delete copy.history;
    return copy;
  });
  return { profile, races: self ? races : visible(eligible), goals: self ? goals : visible(goals.filter(g => g.status !== "archived")),
    prs: visible([...best.values()]) };
}

function writeRecord(p, user, collection, recordId, body, id) {
  const race = collection === "races";
  const fields = race ? ["event", "timeSeconds", "date", "archived"] : ["event", "targetSeconds", "targetDate", "status"];
  if (Object.keys(body).some(k => !fields.includes(k))) fail("Invalid record fields.", 400);
  const rows = p.profiles[user._id][collection];
  const record = recordId ? byId(rows, recordId) : { _id: id(), history: [], ...(race ? { verified: false, archived: false } : { status: "active" }) };
  if (recordId) record.history.push({ ...pick(record, [...fields, "verified"]), editedAt: now() });
  else rows.unshift(record);
  if (race && fields.slice(0, 3).some(k => k in body && body[k] !== record[k])) record.verified = false;
  Object.assign(record, body);
  if (!record.event?.trim() || !(record[fields[1]] > 0) || !record[fields[2]]) fail("Complete the record.", 400);
  return race ? { race: record } : { goal: record };
}

function recipients(team, body) {
  const roster = team.athletes.map(a => a._id);
  const ids = body.wholeTeam ? roster : [...new Set([...(body.athleteIds || []),
    ...(body.groupIds || []).flatMap(id => byId(team.trainingGroups, id).athletes)])];
  if (!ids.length || ids.some(id => !roster.includes(id))) fail("Select athletes on this team.", 400);
  return ids;
}

function assign(p, workout, ids, id, source) {
  if (workout.archived) fail("Restore the workout before assigning it.", 409);
  const existing = p.assignments.filter(a => a.workout === workout._id);
  const assignments = ids.filter(uid => !existing.some(a => a.athlete === uid)).map(athlete => {
    const previous = source && p.assignments.find(a => a.workout === source && a.athlete === athlete);
    return { _id: id(), workout: workout._id, athlete, status: "assigned", notes: "", submittedAt: null,
      completedAt: null, actualDistanceKm: null, durationSeconds: null, rpe: null, ...pick(previous || {}, overrides) };
  });
  p.assignments.push(...assignments);
  return { workout, assignments };
}

function copyWeek(p, body, id) {
  const { sourceTeamId, teamId, destinationWeek, sourceWeek, workoutIds, conflictPolicy = "reject" } = body;
  const ids = recipients(byId(p.teams, teamId), body);
  const conflicts = [];
  let copied = 0;
  for (const wid of new Set(workoutIds)) {
    const original = byId(p.workouts, wid);
    const offset = (Date.parse(original.scheduledDate) - Date.parse(sourceWeek)) / 86400000;
    if (original.archived || original.team !== sourceTeamId || offset < 0 || offset >= 7) fail("Check the source week.", 400);
    const workout = { ...original, team: teamId, _id: id(), scheduledDate: moveDay(destinationWeek, offset) };
    const slot = w => w.scheduledTime || w.session || "";
    if (p.workouts.some(w => !w.archived && w.team === teamId && w.title.trim().toLowerCase() === workout.title.trim().toLowerCase()
        && w.scheduledDate === workout.scheduledDate && slot(w) === slot(workout))) {
      conflicts.push(workout);
      if (conflictPolicy !== "allow") continue;
    }
    p.workouts.push(workout);
    assign(p, workout, ids, id, wid);
    copied++;
  }
  if (conflicts.length && conflictPolicy === "reject") fail("Matching sessions already exist.", 409, { conflicts });
  return { copied, skipped: workoutIds.length - copied };
}

function dispatch(db, path, method, body) {
  const user = active(db);
  const p = byId(db.programs, user.workspaceId);
  const id = () => newId(db);
  const [pathname, query] = path.split("?");
  const params = new URLSearchParams(query);
  const [, area, item, sub, target, section, noteId] = pathname.split("/");
  const get = method === "GET";
  const post = method === "POST";
  const patch = method === "PATCH";
  const role = user.workspaceRole;
  const coach = user.role === "coach";
  const owner = role === "owner";
  const teams = p.teams.filter(t => owner || (coach ? t._id === user.staffTeam : t.athletes.some(a => a._id === user._id)));
  const teamViews = teams.map(t => {
    const base = { canManageRoster: canManage(user, t), ...pick(t, ["_id", "name", "description", "workspace"]), workspaceRole: role, coach: person(t.coach) };
    if (coach) return { ...base, trainingGroups: t.trainingGroups, updatedAt: t.updatedAt,
      athletes: t.athletes.map(a => canManage(user, t) ? { ...person(a), email: a.email } : person(a)) };
    const groups = t.trainingGroups.filter(g => g.athletes.includes(user._id)).map(g => pick(g, ["_id", "name"]));
    return { ...base, memberCount: t.athletes.length, trainingGroups: groups, group: groups[0]?.name };
  });
  if (area === "users") {
    if (get && item === "me") return { user: { ...person(user), email: user.email, id: user._id } };
    if (get && item === "workspaces") return { workspaces: [{ _id: p._id, name: p.name, role,
      teamIds: teams.map(t => t._id), teams: teams.map(t => ({ team: t._id, role })) }] };
    fail("Live account and invitation actions are disabled in the demo.");
  }
  if (area === "profile") {
    if (!item && get) return records(p, user, true);
    if (!item && patch) {
      if (Object.keys(body).some(k => !["firstName", "lastName"].includes(k))) fail("Only names are editable.", 400);
      for (const key of Object.keys(body)) {
        if (!body[key]?.trim()) fail("Enter a name.", 400);
        user[key] = body[key].trim();
      }
      for (const t of p.teams) {
        const member = [t.coach, ...t.athletes].find(a => a._id === user._id);
        if (member) Object.assign(member, user);
      }
      return { profile: records(p, user, true).profile };
    }
    if (!coach && ["goals", "races"].includes(item) && (post || patch)) return writeRecord(p, user, item, sub, body, id);
    fail();
  }
  if (area === "teams" && sub === "roster") return roster(p, byId(teams, item), user, method, body, fail);
  if (!get && role === "assistant") fail("Assistant access is read only.");
  if (area === "teams" && item === "my-teams" && get) return { teams: teamViews, count: teams.length };
  const workouts = p.workouts.filter(w => teams.some(t => t._id === w.team));
  const byWorkout = new Map(workouts.map(w => [w._id, w]));
  const entries = p.assignments.filter(a => byWorkout.has(a.workout) && (coach || a.athlete === user._id));
  // Keep only the athlete's submitted history after a removal. Exclude team plans and future assignments.
  const history = [];
  if (!coach && get && (area === "dashboard" || pathname === "/workouts/my")) {
    const plans = new Map(p.workouts.map(w => [w._id, w]));
    for (const entry of p.assignments) {
      if (entry.athlete !== user._id || entry.status === "assigned" || byWorkout.has(entry.workout)) continue;
      const workout = plans.get(entry.workout);
      if (!workout) continue;
      history.push({ ...pick(entry, ["_id", "status", "notes", "durationSeconds", "rpe", "actualDistanceKm", "completedAt", "submittedAt"]),
        workout: { _id: workout._id, title: "Past workout", archived: true, scheduledDate: workout.scheduledDate,
          type: workout.type === "rest" ? "rest" : "other",
          plannedDistanceKm: entry.plannedDistanceKmOverride ?? workout.plannedDistanceKm } });
    }
  }
  const withAthlete = a => ({ ...a, athlete: person(byId(p.users, a.athlete)) });
  const withWorkout = a => ({ ...a, workout: byWorkout.get(a.workout) });
  if (area === "dashboard" && get && item === user.role) {
    const team = params.get("team");
    if (team) byId(teams, team);
    const within = date => (!params.has("from") || date >= params.get("from")) && (!params.has("through") || date <= params.get("through"));
    const sessions = workouts.filter(w => (!team || team === w.team) && within(w.scheduledDate));
    const selected = new Set(sessions.map(w => w._id));
    const targets = p.targets.filter(t => teams.some(s => s._id === t.team) && (!team || team === t.team)
      && (coach || t.athlete === user._id) && within(t.week) && t.distanceKm != null);
    return { teams: teamViews, targets, ...(coach && { workouts: sessions }),
      assignments: entries.filter(a => selected.has(a.workout)).map(coach ? withAthlete : withWorkout)
        .concat(team ? [] : history.filter(a => within(a.workout.scheduledDate))) };
  }
  if (area === "teams" && item && !sub && get) {
    const team = byId(teamViews, item);
    return { team, athleteCount: team.athletes?.length ?? team.memberCount };
  }
  if (!coach && pathname === "/workouts/my" && get) {
    return { assignments: entries.map(withWorkout).map(a => ({ ...a, workout: { ...a.workout,
      team: pick(byId(teams, a.workout.team), ["_id", "name"]) } })).concat(history).sort((a,b) => a.workout.scheduledDate.localeCompare(b.workout.scheduledDate)) };
  }
  if (area === "workouts" && item === "assignments" && patch) {
    const assignment = byId(entries, sub);
    if (byWorkout.get(assignment.workout).archived) fail("Archived workout.", 409);
    if (coach && target === "overrides") {
      if (assignment.status !== "assigned") fail("Submitted plan is locked.", 409);
      Object.assign(assignment, pick(body, overrides));
    } else if (!coach && !target) {
      if (!["completed", "missed", "skipped"].includes(body.status)) fail("Choose a status.", 400);
      Object.assign(assignment, pick(body, ["status", "notes", "actualDistanceKm", "durationSeconds", "rpe"]),
        { submittedAt: now(), completedAt: body.status === "completed" ? now() : null });
    } else fail();
    return { assignment };
  }
  if (!coach) fail();
  if (area === "teams" && sub === "athletes") {
    const team = byId(teamViews, item);
    const athlete = byId(team.athletes, target);
    if (!section && get) return { ...records(p, athlete, false), team: pick(team, ["_id", "name", "workspaceRole"]),
      assignments: entries.filter(a => a.athlete === target && byWorkout.get(a.workout).team === item).map(withWorkout) };
    if (role === "assistant" || section !== "notes") fail();
    const notes = p.notes.filter(n => n.team === item && n.athlete === target && n.author === user._id);
    if (get) return { notes };
    if (!(post || patch) || !body.text?.trim()) fail("Enter note text.", 400);
    const note = patch ? byId(notes, noteId) : { _id: id(), createdAt: now(), team: item, athlete: target, author: user._id, history: [] };
    if (patch) note.history.push({ text: note.text, editedAt: now() });
    else p.notes.unshift(note);
    Object.assign(note, { text: body.text.trim(), updatedAt: now() });
    return { note };
  }
  if (area === "workouts" && item === "team" && get) {
    byId(teams, sub);
    return { workouts: workouts.filter(w => w.team === sub).map(w => ({ ...w,
      assignments: entries.filter(a => a.workout === w._id).map(withAthlete) })).reverse() };
  }
  if (!owner && role !== "coach") fail();
  if (owner && pathname === "/teams" && post) {
    const team = { _id: id(), workspace: p._id, name: body.name, description: body.description, coach: user,
      workspaceRole: role, athletes: [], trainingGroups: [], updatedAt: now() };
    p.teams.push(team);
    return { team };
  }
  if (area === "teams" && sub === "training-groups" && method === "PUT") {
    const team = byId(teams, item);
    if (body.revision !== team.updatedAt) fail("Reopen this team before saving.", 409);
    const used = new Set();
    const names = new Set();
    team.trainingGroups = body.groups.map(g => {
      const name = g.name.trim();
      if (!name || names.has(name.toLowerCase())) fail("Use unique group names.", 400);
      names.add(name.toLowerCase());
      for (const member of g.athletes) {
        byId(team.athletes, member);
        if (used.has(member)) fail("Each athlete may join one group.", 400);
        used.add(member);
      }
      return { _id: g._id || id(), name, athletes: g.athletes };
    });
    team.updatedAt = now();
    return pick(team, ["trainingGroups", "updatedAt"]);
  }
  if (area === "workout-templates") {
    const templates = owner ? p.templates : (user.templates ??= []);
    if (get) return { templates };
    if (method === "DELETE") {
      byId(templates, item);
      templates.splice(templates.findIndex(t => t._id === item), 1);
      return { message: "Template removed." };
    }
    if (post || patch) {
      const template = patch ? byId(templates, item) : { _id: id(), tags: [] };
      Object.assign(template, pick(body, [...plan, "tags"]));
      if (post) templates.push(template);
      return { template };
    }
  }
  if (pathname === "/planner/mileage-targets" && method === "PUT") {
    const team = byId(teams, body.teamId);
    const athlete = byId(team.athletes, body.athleteId);
    let target = p.targets.find(t => t.team === team._id && t.athlete === athlete._id && t.week === body.week);
    if (!target) {
      target = { _id: id(), athlete: athlete._id, team: team._id, week: body.week };
      p.targets.push(target);
    }
    target.distanceKm = body.distanceKm;
    return { target };
  }
  if (pathname === "/planner/duplicate-week" && post) {
    byId(teams, body.sourceTeamId);
    byId(teams, body.teamId);
    return copyWeek(p, body, id);
  }
  if (pathname === "/workouts" && post) {
    const team = byId(teams, body.teamId);
    const workout = { _id: id(), team: team._id, archived: false, type: "other", ...pick(body, schedule) };
    p.workouts.push(workout);
    const ids = ["wholeTeam", "groupIds", "athleteIds"].some(k => k in body) ? recipients(team, body) : [];
    return assign(p, workout, ids, id);
  }
  if (area === "workouts" && item) {
    const workout = byId(workouts, item);
    if (post && sub === "assignments") return assign(p, workout, recipients(byId(teams, workout.team), body), id);
    if (patch && !sub) {
      const submitted = entries.some(a => a.workout === item && a.status !== "assigned");
      if (submitted && (schedule.some(k => k in body) || (body.archived && !body.confirmArchive))) fail("This workout has submissions.", 409);
      Object.assign(workout, pick(body, [...schedule, "archived"]));
      return { workout };
    }
  }
  fail();
}

// Each operation gets a fresh snapshot. Failed changes never reach browser storage.
export async function demoApi(path, { method = "GET", body = {} } = {}) {
  const db = read();
  const response = dispatch(db, path, method, body);
  if (method !== "GET") {
    persist(db);
    if (path.endsWith("/roster") && typeof window !== "undefined") {
      window.dispatchEvent(new Event("velocity:demo-roster"));
    }
  }
  return response;
}
