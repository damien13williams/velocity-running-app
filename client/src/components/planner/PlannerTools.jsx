import { useState } from "react";
import { api, useResource } from "../../api";
import { Feedback } from "../Workspace";
import { formatDate, label, sessionLabel, workoutTypes } from "../../training";
import { buttonClass, Empty, linkClass, primaryClass, WorkoutType } from "../dashboard/DashboardUI";
import { dashboardPath, distance, moveDay, summaries } from "../dashboard/metrics";
import { Audience, Field, PlanDetails, PlanForm, SegmentBuilder, TimeFields } from "./PlannerForms";
import { athleteName, control, distanceInput, readAudience, readDistance, readTime } from "./plannerFields";
import { mondayOf } from "./plannerDates";

export function TemplateLibrary({ schedule }) {
  const resource = useResource("/workout-templates");
  const [query, setQuery] = useState("");
  const [type, setType] = useState("");
  const [editor, setEditor] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const templates = (resource.data?.templates || []).filter((item) => (!type || item.type === type)
    && [item.title, item.description, ...(item.tags || [])].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  async function save(path, method, body, success) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await api(path, { method, body });
      setEditor(null);
      setMessage(success);
      resource.reload();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return <div className="space-y-3">
    <Feedback {...resource} />
    <Feedback error={error} />
    {message && <p role="status" className="text-sm text-emerald-800">{message}</p>}
    {editor ? <>
      <button type="button" className={buttonClass} onClick={() => { setEditor(null); setError(""); }}>Back to templates</button>
      <PlanForm key={editor.key} value={editor.value} template busy={busy} submit={(body) =>
        save(editor.id ? `/workout-templates/${editor.id}` : "/workout-templates",
          editor.id ? "PATCH" : "POST", body, "Template saved.")} />
    </> : <>
      <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <Field title="Search templates"><input className={control} type="search" value={query} onChange={(event) => setQuery(event.target.value)} /></Field>
        <Field title="Type"><select className={control} value={type} onChange={(event) => setType(event.target.value)}>
          <option value="">All types</option>{workoutTypes.map((item) => <option key={item} value={item}>{label(item)}</option>)}
        </select></Field>
        <button type="button" className={primaryClass} onClick={() => setEditor({ key: "new" })}>New template</button>
      </div>
      {!!resource.data && !templates.length && <Empty>No templates match this view.</Empty>}
      <ul className="space-y-2">{templates.map((item) => <li key={item._id} className="space-y-2 rounded-lg border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap items-center gap-2"><strong>{item.title}</strong><WorkoutType type={item.type} /></div>
        {item.tags?.length > 0 && <p className="text-xs text-slate-600">{item.tags.join(" · ")}</p>}
        <div className="flex flex-wrap gap-3 text-sm">
          <button className={linkClass} type="button" onClick={() => schedule(item)}>Schedule</button>
          <button className={linkClass} type="button" onClick={() => setEditor({ key: item._id, id: item._id, value: item })}>Edit</button>
          <button className={linkClass} type="button" onClick={() => setEditor({ key: item._id, value: { ...item, title: `${item.title.slice(0, 150)} copy` } })}>Duplicate</button>
          <button className="font-semibold text-rose-800 hover:underline" type="button" disabled={busy} onClick={() => {
            if (window.confirm(`Remove template “${item.title}”?`)) save(`/workout-templates/${item._id}`, "DELETE", undefined, "Template removed.");
          }}>Delete</button>
        </div>
      </li>)}</ul>
    </>}
  </div>;
}

function OverrideEditor({ assignment, busy, submit }) {
  const [segments, setSegments] = useState(() => (assignment.workoutSegmentsOverride || [])
    .map((segment, key) => ({ ...segment, key })));
  const [useSegments, setUseSegments] = useState(assignment.workoutSegmentsOverride != null);
  const [error, setError] = useState("");
  return <form className="mt-2 space-y-2" onSubmit={(event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError("");
    try {
      submit({
        plannedDistanceKmOverride: readDistance(form.get("distance")),
        estimatedDurationOverride: readTime(form),
        instructionsOverride: form.get("instructions") || null,
        targetPaceOverride: form.get("pace") || null,
        workoutSegmentsOverride: useSegments ? segments.map(({ name, instructions }) => ({ name, instructions })) : null,
      });
    } catch (err) {
      setError(err.message);
    }
  }}>
    <fieldset disabled={busy} className="space-y-3">
      <p className="text-xs text-slate-600">Blank fields use the shared workout plan.</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <Field title="Individual planned miles"><input className={control} name="distance" type="number" min="0" step="any"
          defaultValue={distanceInput(assignment.plannedDistanceKmOverride)} /></Field>
        <TimeFields value={assignment.estimatedDurationOverride} />
        <Field title="Individual target pace"><input className={control} name="pace" maxLength={4000} defaultValue={assignment.targetPaceOverride} /></Field>
        <Field title="Individual instructions"><textarea className={control} name="instructions" maxLength={8000}
          defaultValue={assignment.instructionsOverride} /></Field>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={useSegments} onChange={(event) => setUseSegments(event.target.checked)} /> Use individual segments
      </label>
      {useSegments && <SegmentBuilder segments={segments} setSegments={setSegments} />}
      {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
      <button className={primaryClass}>Save individual plan</button>
    </fieldset>
  </form>;
}

export function WorkoutInspector({ workout, team, busy, action, save }) {
  const [adding, setAdding] = useState(false);
  return <div className="space-y-3">
    <p className="text-sm text-slate-600">{formatDate(workout.scheduledDate)} · {label(workout.type)} · {distance(workout.plannedDistanceKm, "mi")} planned</p>
    {workout.description && <p className="whitespace-pre-wrap break-words">{workout.description}</p>}
    <PlanDetails workout={workout} />
    {workout.archived && <p className="text-sm font-semibold text-rose-800">Cancelled</p>}
    {workout.locked && <p className="text-sm text-slate-600">This workout has submitted training. Duplicate it to change the plan.</p>}
    <div className="flex flex-wrap gap-2">
      {!workout.locked && !workout.archived && <button type="button" className={buttonClass} onClick={() => action("edit")}>Edit or move</button>}
      {!workout.archived && <button type="button" className={buttonClass} onClick={() => setAdding(!adding)}>Assign athletes</button>}
      <button type="button" className={buttonClass} onClick={() => action("copy")}>Duplicate workout</button>
      <button type="button" className={buttonClass} onClick={() => action("template")}>Save as template</button>
      <button type="button" disabled={busy} className={buttonClass} onClick={() => {
        if (workout.archived || window.confirm(`Cancel “${workout.title}” and retain its submission history?`)) {
          save(`/workouts/${workout._id}`, "PATCH", { archived: !workout.archived, confirmArchive: true }, workout.archived ? "Workout restored." : "Workout cancelled.");
        }
      }}>{workout.archived ? "Restore workout" : "Cancel workout"}</button>
    </div>
    {adding && <form className="space-y-2" onSubmit={(event) => {
      event.preventDefault();
      save(`/workouts/${workout._id}/assignments`, "POST", readAudience(new FormData(event.currentTarget)), "Assignments saved.");
    }}>
      <Audience team={team} />
      <button className={primaryClass} disabled={busy}>Save assignments</button>
    </form>}
    <h3 className="font-bold">Athlete assignments</h3>
    {!workout.assignments.length && <Empty>This workout has no assignments yet.</Empty>}
    {workout.assignments.map((entry) => <details key={entry._id} className="rounded-lg border border-slate-200 bg-white p-3">
      <summary className="cursor-pointer text-sm font-bold">{entry.athlete ? athleteName(entry.athlete) : "Former athlete"} · {label(entry.status)}
        {(entry.plannedDistanceKmOverride ?? workout.plannedDistanceKm) != null && ` · ${distance(entry.plannedDistanceKmOverride ?? workout.plannedDistanceKm, "mi")}`}
      </summary>
      {entry.status === "assigned" && !workout.archived && entry.athlete && team.athletes.some((athlete) => athlete._id === entry.athlete._id)
        ? <OverrideEditor assignment={entry} busy={busy} submit={(body) =>
          save(`/workouts/assignments/${entry._id}/overrides`, "PATCH", body, "Individual plan saved.")} />
        : <p className="mt-2 text-sm text-slate-600">{entry.notes || "This assignment is read-only."}</p>}
    </details>)}
  </div>;
}

function TargetRow({ teamId, athlete, target, entries, week, update }) {
  const [value, setValue] = useState(distanceInput(target?.distanceKm));
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const stats = summaries(entries);
  const targetKm = readDistance(value);
  const delta = targetKm == null ? null : stats.planned - targetKm;
  return <form className="grid items-end gap-2 rounded-lg border border-slate-200 bg-white p-3 sm:grid-cols-[1fr_8rem_auto]" onSubmit={async (event) => {
    event.preventDefault();
    setBusy(true);
    setStatus("");
    try {
      const { target: saved } = await api("/planner/mileage-targets", { method: "PUT",
        body: { teamId, athleteId: athlete._id, week, distanceKm: targetKm } });
      update(saved);
      setStatus(targetKm == null ? "Target cleared." : "Target saved.");
    } catch (err) {
      setStatus(err.message);
    } finally {
      setBusy(false);
    }
  }}>
    <div><p className="font-semibold">{athleteName(athlete)}</p>
      <p className="text-xs text-slate-600">{distance(stats.planned, "mi")} scheduled · {distance(stats.actual, "mi")} completed · {distance(Math.max(0, stats.planned - stats.actual), "mi")} remaining on plan</p>
      {delta != null && <p className="text-xs text-slate-600">{distance(Math.abs(delta), "mi")} {delta < 0 ? "below target" : delta > 0 ? "above target" : "difference from target"}</p>}
    </div>
    <Field title="Target miles"><input className={control} type="number" min="0" step="any" value={value}
      onChange={(event) => setValue(event.target.value)} /></Field>
    <button type="submit" className={buttonClass} disabled={busy}>{busy ? "Saving…" : "Save target"}</button>
    {status && <p role="status" className="text-sm sm:col-span-3">{status}</p>}
  </form>;
}

export function MileageTargets({ team, week, entries, targets, athlete, group, update }) {
  const ids = team.trainingGroups?.find((item) => item._id === group)?.athletes;
  const people = team.athletes.filter((item) => item.role === "athlete" && (!athlete || item._id === athlete) && (!ids || ids.includes(item._id)));
  return <div className="space-y-2">
    <p className="text-sm text-slate-600">Week of {formatDate(week)}. Clear a target by leaving its mileage field blank and saving.</p>
    {!people.length && <Empty>No athletes match this view.</Empty>}
    {people.map((item) => <TargetRow key={`${week}:${item._id}`} teamId={team._id} athlete={item} week={week} update={update}
      target={targets.find((target) => target.athlete === item._id && target.week.slice(0, 10) === week)}
      entries={entries.filter((entry) => entry.athleteId === item._id && entry.workout.scheduledDate.slice(0, 10) >= week &&
        entry.workout.scheduledDate.slice(0, 10) <= moveDay(week, 6))} />)}
  </div>;
}

export function DuplicateWeek({ teams, teamId, week, initialGroup, busy, submit }) {
  const [sourceTeamId, setSourceTeam] = useState(teamId);
  const [destinationTeam, setDestinationTeam] = useState(teamId);
  const [source, setSource] = useState(week);
  const [destination, setDestination] = useState(moveDay(week, 7));
  const [sourceGroup, setSourceGroup] = useState(initialGroup);
  const [excluded, setExcluded] = useState([]);
  const team = teams.find((item) => item._id === sourceTeamId);
  const target = teams.find((item) => item._id === destinationTeam);
  const resource = useResource(source ? dashboardPath("coach", source, moveDay(source, 6), sourceTeamId) : null);
  const membership = team.trainingGroups?.find((group) => group._id === sourceGroup)?.athletes || [];
  const groupWorkouts = new Set(resource.data?.assignments.filter((entry) => membership.includes(entry.athlete?._id)).map((entry) => entry.workout));
  const workouts = (resource.data?.workouts || []).filter((item) => !item.archived && (!sourceGroup || groupWorkouts.has(item._id)));
  const chosen = workouts.filter((item) => !excluded.includes(item._id));
  return <form className="space-y-3" onSubmit={(event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    submit({ sourceTeamId, teamId: destinationTeam, sourceWeek: source, destinationWeek: destination,
      workoutIds: chosen.map(({ _id }) => _id), conflictPolicy: form.get("policy"),
      ...(sourceGroup && { sourceGroupId: sourceGroup }), ...readAudience(form) });
  }}>
    <fieldset className="space-y-3" disabled={busy}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field title="Source week (Monday)"><input className={control} type="date" required value={source}
          onChange={(event) => { setSource(event.target.value && mondayOf(event.target.value)); setExcluded([]); }} /></Field>
        <Field title="Destination week (Monday)"><input className={control} type="date" required value={destination}
          onChange={(event) => setDestination(event.target.value && mondayOf(event.target.value))} /></Field>
        <Field title="Source team"><select className={control} value={sourceTeamId}
          onChange={(event) => { setSourceTeam(event.target.value); setSourceGroup(""); setExcluded([]); }}>
          {teams.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}</select></Field>
        <Field title="Destination team"><select className={control} value={destinationTeam}
          onChange={(event) => setDestinationTeam(event.target.value)}>
          {teams.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}</select></Field>
        <Field title="Source training group"><select className={control} value={sourceGroup} onChange={(event) => setSourceGroup(event.target.value)}>
          <option value="">Entire source team</option>
          {(team.trainingGroups || []).map((group) => <option key={group._id} value={group._id}>{group.name}</option>)}</select></Field>
        <Field title="Potential duplicates"><select className={control} name="policy">
          <option value="reject">Stop and report conflicts</option><option value="skip">Skip matching workouts</option><option value="allow">Keep both</option>
        </select></Field>
      </div>
      <Feedback {...resource} />
      {!!resource.data && !workouts.length && <Empty>No active workouts in the source view.</Empty>}
      <div className="space-y-1"><h3 className="font-bold">Copy preview</h3>
        {workouts.map((workout) => {
          const offset = (Date.parse(workout.scheduledDate.slice(0, 10)) - Date.parse(source)) / 86400000;
          return <label key={workout._id} className="flex items-center gap-2 rounded-md bg-white p-2 text-sm">
            <input type="checkbox" checked={!excluded.includes(workout._id)} onChange={(event) =>
              setExcluded(event.target.checked ? excluded.filter((id) => id !== workout._id) : [...excluded, workout._id])} />
            {workout.title} {sessionLabel(workout)} · {destination ? formatDate(moveDay(destination, offset)) : "Choose destination"}
          </label>;
        })}
      </div>
      <Audience key={target._id} team={target} initialGroup={destinationTeam === teamId ? initialGroup : ""} />
      <button type="submit" className={primaryClass} disabled={!chosen.length}>Confirm copy of {chosen.length} {chosen.length === 1 ? "workout" : "workouts"}</button>
    </fieldset>
  </form>;
}

export function WeeklySnapshot({ data, entries, team, week, athlete, group }) {
  const stats = summaries(entries);
  const groupMembers = team.trainingGroups?.find((item) => item._id === group)?.athletes;
  const targets = (data.targets || []).filter((item) => item.week.slice(0, 10) === week && item.team === team._id
    && (!athlete || item.athlete === athlete) && (!groupMembers || groupMembers.includes(item.athlete)));
  const sum = targets.reduce((total, item) => total + item.distanceKm, 0);
  const targetIds = new Set(targets.map((item) => item.athlete));
  const scheduledForTargets = summaries(entries.filter((entry) => targetIds.has(entry.athleteId))).planned;
  const difference = scheduledForTargets - sum;
  return <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
    {[[ "Scheduled", distance(stats.planned, "mi") ], [ "Completed", distance(stats.actual, "mi") ],
      [ "Remaining on schedule", distance(Math.max(0, stats.planned - stats.actual), "mi") ],
      [`Target total (${targets.length} athletes)`, targets.length ? distance(sum, "mi") : "—"]].map(([name, value]) =>
      <div key={name} className="rounded-lg bg-slate-50 p-3"><p className="text-slate-600">{name}</p><strong className="text-lg">{value}</strong></div>)}
    {targets.length > 0 && <p className="col-span-full text-slate-600">Athletes with targets have {distance(scheduledForTargets, "mi")} scheduled
      {difference === 0 ? " · On target" : ` · ${distance(Math.abs(difference), "mi")} ${difference < 0 ? "below" : "above"} target`}.</p>}
  </div>;
}
