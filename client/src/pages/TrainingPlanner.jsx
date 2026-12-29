import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, useResource } from "../api";
import { Feedback } from "../components/Workspace";
import { dayKey, formatDate, label, workoutTypes } from "../training";
import { buttonClass, Empty, Panel, Skeleton } from "../components/dashboard/DashboardUI";
import { assignedGroups, compareWorkouts, dashboardPath, moveDay, within } from "../components/dashboard/metrics";
import PlannerCalendar, { PlannerHeader } from "../components/planner/PlannerCalendar";
import { athleteName, control } from "../components/planner/plannerFields";
import { Dialog, Field, PlanForm } from "../components/planner/PlannerForms";
import { DuplicateWeek, MileageTargets, TemplateLibrary, WeeklySnapshot, WorkoutInspector } from "../components/planner/PlannerTools";
import { calendarDays, mondayOf, moveMonth, scopedEntries } from "../components/planner/plannerDates";

function statusOf(workout) {
  if (workout.archived) return "cancelled";
  const assignments = workout.visibleAssignments;
  if (!assignments.length) return "draft";
  if (assignments.every((entry) => entry.status === "completed")) return "completed";
  if (assignments.every((entry) => entry.status !== "assigned")) return "submitted";
  return "scheduled";
}

export default function TrainingPlanner() {
  const [params, setParams] = useSearchParams();
  const today = dayKey(new Date());
  const requestedDay = params.get("date");
  const [cursor, setCursor] = useState(() => requestedDay && /^\d{4}-\d{2}-\d{2}$/.test(requestedDay) && Number.isFinite(Date.parse(requestedDay)) ? requestedDay : today);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [monthly, setMonthly] = useState(false);
  const [group, setGroup] = useState("");
  const [athlete, setAthlete] = useState("");
  const [type, setType] = useState("");
  const [status, setStatus] = useState("active");
  const [dialog, setDialog] = useState(() => params.has("templates") ? { mode: "library" } : params.has("create") ? { mode: "create", day: cursor } : null);
  const [notice, setNotice] = useState({});
  const [busy, setBusy] = useState(false);
  const [localTargets, setLocalTargets] = useState({});
  const roster = useResource("/teams/my-teams");
  const teams = roster.data?.teams.filter(team => team.workspaceRole !== "assistant") || [];
  const team = teams.find((item) => item._id === params.get("team")) || teams[0];
  const days = calendarDays(cursor, monthly);
  const resource = useResource(team ? dashboardPath("coach", days[0], days.at(-1), team._id) : null);
  const data = resource.data;
  const entries = data && team ? scopedEntries(data, team._id, group, athlete) : [];
  const week = mondayOf(cursor);
  const targets = new Map((data?.targets || []).map((item) => [item._id, item]));
  Object.values(localTargets).filter((item) => item.team === team?._id).forEach((item) => {
    if (item.distanceKm == null) targets.delete(item._id);
    else targets.set(item._id, item);
  });

  const visible = Map.groupBy(entries, (entry) => entry.workout._id);
  const all = Map.groupBy((data || resource.previousData)?.assignments || [], (entry) => entry.workout);
  const unfiltered = ((data || resource.previousData)?.workouts || []).map((workout) => {
    const visibleAssignments = visible.get(workout._id) || [];
    const assignments = all.get(workout._id) || [];
    const names = visibleAssignments.map((entry) => entry.athlete && athleteName(entry.athlete)).filter(Boolean);
    const groups = assignedGroups(team, visibleAssignments);
    const audience = groups.length ? groups : names.length > 3 ? [`${names.length} athletes`] : names;
    return { ...workout, assignments, visibleAssignments, audience, locked: assignments.some((entry) => entry.status !== "assigned") };
  });
  const workouts = unfiltered.sort(compareWorkouts).filter((workout) => (!(group || athlete) || workout.visibleAssignments.length > 0)
    && (!type || workout.type === type) && (status === "all" || (status === "active" ? !workout.archived : statusOf(workout) === status)));

  const groupMembers = team?.trainingGroups?.find((item) => item._id === group)?.athletes;
  const show = (mode, extra = {}) => { setNotice({}); setDialog({ mode, ...extra }); };
  const close = () => {
    if (busy) return;
    setNotice({});
    setDialog(null);
    if (params.has("templates") || params.has("create")) setParams(team ? { team: team._id } : {});
  };
  const create = (day, value) => show("create", { day, workout: value });
  const currentWorkout = dialog?.workout && (unfiltered.find((item) => item._id === dialog.workout._id) || dialog.workout);

  async function save(path, method, body, message, options = {}) {
    setNotice({});
    setBusy(true);
    try {
      const result = await api(path, { method, body });
      if (options.onSuccess) options.onSuccess(result);
      else setDialog(null);
      setNotice({ message: typeof message === "function" ? message(result) : message });
      if (options.reload !== false) resource.reload();
    } catch (error) {
      setNotice({ error: error.message, conflicts: error.data?.conflicts });
    } finally {
      setBusy(false);
    }
  }

  function move(workout, day) {
    if (day === workout.scheduledDate.slice(0, 10) || workout.locked || workout.archived) return;
    save(`/workouts/${workout._id}`, "PATCH", { scheduledDate: day }, `Moved to ${formatDate(day)}.`);
  }

  const initial = { teams, teamId: team?._id, group, athlete, busy };
  const titles = { create: "Schedule workout", edit: "Edit workout", copy: "Duplicate workout", template: "Save workout as template",
    library: "Workout templates", inspect: currentWorkout?.title, targets: "Weekly mileage targets", duplicate: "Duplicate training week" };
  const feedback = <><Feedback error={notice.error} />
    {notice.message && <p role="status" className="my-2 text-sm font-semibold text-emerald-800">{notice.message}</p>}
    {notice.conflicts?.length > 0 && <ul className="mb-3 list-disc pl-5 text-sm text-red-800">
      {notice.conflicts.map((item, index) => <li key={index}>{item.title} · {formatDate(item.scheduledDate)}</li>)}
    </ul>}
  </>;

  return <div className="mx-auto max-w-screen-2xl space-y-4 p-4 text-slate-950 sm:p-6">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="text-3xl font-bold tracking-tight">Training Planner</h1>
        <p className="mt-1 text-sm text-slate-600">Schedule team sessions and individual training.</p></div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={buttonClass} onClick={() => show("library")}>Workout templates</button>
        {team && <>
          <button type="button" className={buttonClass} disabled={!data || busy} onClick={() => show("targets")}>Mileage targets</button>
          <button type="button" className={buttonClass} disabled={busy} onClick={() => show("duplicate")}>Duplicate week</button>
        </>}
      </div>
    </div>
    <Feedback {...roster} />
    {!!roster.data && !team && <Empty>Create a team from <Link className="font-semibold underline" to="/teams">Teams</Link> to schedule workouts.</Empty>}
    {!dialog && feedback}
    {team && <>
      <section aria-label="Schedule filters" className="rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
        <button type="button" className="flex w-full items-center justify-between gap-2 text-sm font-semibold sm:hidden"
          aria-controls="schedule-filters" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)}>
          <span className="truncate">{team.name}</span>
          <span className="shrink-0 text-emerald-800">{filtersOpen ? "Hide filters" : "Team & filters"} {filtersOpen ? "−" : "+"}</span>
        </button>
        <div id="schedule-filters" className={`${filtersOpen ? "grid" : "hidden"} gap-2 sm:grid sm:grid-cols-3 2xl:grid-cols-6`}>
          <Field title="Team"><select className={control} value={team._id} onChange={(event) => {
            setParams({ team: event.target.value }); setGroup(""); setAthlete("");
          }}>{teams.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}</select></Field>
          <Field title="Training group"><select className={control} value={group} onChange={(event) => { setGroup(event.target.value); setAthlete(""); }}>
            <option value="">All groups</option>{(team.trainingGroups || []).map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}
          </select></Field>
          <Field title="Athlete"><select className={control} value={athlete} onChange={(event) => setAthlete(event.target.value)}>
            <option value="">All athletes</option>{team.athletes.filter((item) => item.role === "athlete" && (!groupMembers || groupMembers.includes(item._id)))
              .map((item) => <option key={item._id} value={item._id}>{athleteName(item)}</option>)}
          </select></Field>
          <Field title="Workout type"><select className={control} value={type} onChange={(event) => setType(event.target.value)}>
            <option value="">All types</option>{workoutTypes.map((item) => <option key={item} value={item}>{label(item)}</option>)}
          </select></Field>
          <Field title="Status"><select className={control} value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="active">Active workouts</option><option value="all">All statuses</option>
            {["draft", "scheduled", "completed", "submitted", "cancelled"].map((item) => <option key={item} value={item}>{label(item)}</option>)}
          </select></Field>
          <Field title="Go to date"><input className={control} type="date" value={cursor}
            onChange={(event) => { if (event.target.value) setCursor(event.target.value); }} /></Field>
        </div>
      </section>
      <PlannerHeader monthly={monthly} cursor={cursor} days={days} today={today} change={(view) => setMonthly(view === "month")}
        go={(amount) => setCursor(!amount ? today : monthly ? moveMonth(cursor, amount) : moveDay(cursor, amount * 7))}
        create={create} busy={busy} />
      {resource.loading && <Skeleton />}
      <Feedback error={resource.error} reload={resource.reload} />
      {data && <>
        <PlannerCalendar days={days} cursor={cursor} monthly={monthly} today={today} workouts={workouts} disabled={busy}
          create={create} open={(workout) => show("inspect", { workout })} move={move} />
        <Panel title="Weekly mileage" subtitle={`Week of ${formatDate(week)} · Totals follow team, group, and athlete filters`}>
          <WeeklySnapshot data={{ ...data, targets: [...targets.values()] }} entries={within(entries, week, moveDay(week, 6))}
            team={team} week={week} group={group} athlete={athlete} />
        </Panel>
      </>}
    </>}
    {dialog && (dialog.mode !== "create" || team) && <Dialog title={titles[dialog.mode]} close={close}>
      {feedback}
      {dialog.mode === "library" && <TemplateLibrary schedule={(template) => {
        if (!team) { setNotice({ error: "Create a team before scheduling a template." }); return; }
        const { title, type, description, plannedDistanceKm, estimatedDurationSeconds, warmup, mainSet, cooldown, recovery,
          targetPace, coachingNotes, segments } = template;
        create(cursor, { title, type, description, plannedDistanceKm, estimatedDurationSeconds, warmup, mainSet,
          cooldown, recovery, targetPace, coachingNotes, segments });
      }} />}
      {dialog.mode === "inspect" && <WorkoutInspector workout={currentWorkout} team={team} busy={busy}
        action={(mode) => show(mode, { workout: currentWorkout, day: mode === "copy" ? moveDay(currentWorkout.scheduledDate.slice(0, 10), 7) : undefined })}
        save={(path, method, body, message) => save(path, method, body, message, { onSuccess: () => {} })} />}
      {["create", "edit", "copy"].includes(dialog.mode) && team && <PlanForm key={dialog.mode} {...initial}
        value={dialog.workout} day={dialog.day} editing={dialog.mode === "edit"}
        submit={(body) => {
          const editing = dialog.mode === "edit";
          save(editing ? `/workouts/${currentWorkout._id}` : "/workouts", editing ? "PATCH" : "POST", body,
            editing ? "Workout updated." : "Workout scheduled.", { onSuccess: () => {
              setCursor(body.scheduledDate);
              if (body.teamId && body.teamId !== team._id) { setParams({ team: body.teamId }); setGroup(""); setAthlete(""); }
              else if (params.has("create") || params.has("templates")) setParams({ team: team._id });
              setDialog(null);
            } });
        }} />}
      {dialog.mode === "template" && <PlanForm key="template" value={currentWorkout} template busy={busy}
        submit={(body) => save("/workout-templates", "POST", body, "Workout saved as a template.", { reload: false })} />}
      {dialog.mode === "targets" && team && <MileageTargets team={team} week={week} entries={entries} targets={[...targets.values()]}
        athlete={athlete} group={group} update={(target) => setLocalTargets((previous) => ({ ...previous, [target._id]: target }))} />}
      {dialog.mode === "duplicate" && team && <DuplicateWeek teams={teams} teamId={team._id} week={week} initialGroup={group} busy={busy}
        submit={(body) => save("/planner/duplicate-week", "POST", body, (result) =>
          `${result.copied} copied${result.skipped ? ` · ${result.skipped} skipped` : ""}.`, { onSuccess: () => {
            setCursor(body.destinationWeek);
            if (body.teamId !== team._id) { setParams({ team: body.teamId }); setGroup(""); setAthlete(""); }
            setDialog(null);
          } })} />}
    </Dialog>}
  </div>;
}
