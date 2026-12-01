import { useRef, useState } from "react";
import { label, workoutTypes, durationParts, formatElapsedTime, sessionLabel } from "../../training";
import { athleteName, coachingFields, control, distanceInput, eligible, readAudience, readDistance, readTime, timeFields } from "./plannerFields";
import { buttonClass, primaryClass } from "../dashboard/DashboardUI";

export function Field({ title, children }) {
  return <label className="block min-w-0 space-y-1 text-sm font-semibold text-slate-700"><span>{title}</span>{children}</label>;
}

export function Dialog({ title, close, children }) {
  return <dialog ref={(node) => { if (node && !node.open) node.showModal(); }}
    aria-labelledby="planner-dialog-title" onCancel={(event) => { event.preventDefault(); close(); }}
    className="m-auto max-h-[90dvh] w-[min(96vw,54rem)] overflow-y-auto rounded-xl bg-slate-50 p-4 text-slate-950 shadow-xl backdrop:bg-slate-950/60 sm:p-6">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h2 id="planner-dialog-title" className="text-xl font-bold">{title}</h2>
      <button type="button" className={buttonClass} onClick={close}>Close</button>
    </div>
    {children}
  </dialog>;
}

export function TimeFields({ value, prefix = "estimate" }) {
  const parts = durationParts(value);
  return <fieldset><legend className="mb-1 text-sm font-semibold text-slate-700">Estimated duration</legend>
    <div className="grid grid-cols-3 gap-2">{timeFields.map((name, index) => <Field key={name} title={name}>
      <input name={prefix + name} inputMode="numeric" type="number" min="0" max={index ? 59 : undefined} step="1"
        defaultValue={parts[index]} placeholder="0" className={control} />
    </Field>)}</div>
  </fieldset>;
}

export function Audience({ team, initialGroup, initialAthlete, allowDraft = false }) {
  const [whole, setWhole] = useState(!initialGroup && !initialAthlete && !allowDraft);
  const [groups, setGroups] = useState(() => initialGroup ? [initialGroup] : []);
  const [people, setPeople] = useState(() => initialAthlete ? [initialAthlete] : []);
  const athletes = eligible(team);
  const ids = new Set(athletes.map((athlete) => athlete._id));
  const count = whole ? athletes.length : new Set([...people,
    ...(team.trainingGroups || []).filter((group) => groups.includes(group._id)).flatMap((group) => group.athletes)]
    .filter((id) => ids.has(id))).size;
  const toggle = (set, id, checked) => set((selected) => checked ? [...selected, id] : selected.filter((item) => item !== id));
  return <fieldset className="space-y-2 rounded-lg border border-slate-200 bg-white p-3">
    <legend className="px-1 text-sm font-bold">Recipients · {count} {count === 1 ? "athlete" : "athletes"}</legend>
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" name="wholeTeam" checked={whole} onChange={(event) => setWhole(event.target.checked)} /> Entire team
    </label>
    {!whole && <div className="grid gap-3 sm:grid-cols-2">
      {!!team.trainingGroups?.length && <div><p className="text-xs font-bold">Training groups</p>
        {team.trainingGroups.map((group) => <label key={group._id} className="mt-1 flex items-center gap-2 text-sm">
          <input name="groupIds" type="checkbox" value={group._id} checked={groups.includes(group._id)}
            onChange={(event) => toggle(setGroups, group._id, event.target.checked)} /> {group.name}
        </label>)}</div>}
      <div><p className="text-xs font-bold">Individual athletes</p>
        {athletes.map((athlete) => <label key={athlete._id} className="mt-1 flex items-center gap-2 text-sm">
          <input name="athleteIds" type="checkbox" value={athlete._id} checked={people.includes(athlete._id)}
            onChange={(event) => toggle(setPeople, athlete._id, event.target.checked)} /> {athleteName(athlete)}
        </label>)}
        {!athletes.length && <p className="text-sm text-slate-600">No athletes on this roster yet.</p>}
      </div>
    </div>}
    {allowDraft && !count && <p className="text-sm text-slate-600">Without recipients, this workout is saved as a draft.</p>}
  </fieldset>;
}

export function SegmentBuilder({ segments, setSegments }) {
  const sequence = useRef(segments.length);
  function move(index, amount) {
    const updated = [...segments];
    [updated[index], updated[index + amount]] = [updated[index + amount], updated[index]];
    setSegments(updated);
  }
  return <div className="space-y-2">
    {segments.map((segment, index) => <div key={segment.key} className="space-y-2 rounded-lg border border-slate-200 bg-white p-3">
      <Field title={`Segment ${index + 1} name`}><input className={control} maxLength={120} required value={segment.name}
        onChange={(event) => setSegments(segments.map((item) => item.key === segment.key ? { ...item, name: event.target.value } : item))} /></Field>
      <Field title="Segment instructions"><textarea className={control} rows={2} maxLength={1000} value={segment.instructions}
        onChange={(event) => setSegments(segments.map((item) => item.key === segment.key ? { ...item, instructions: event.target.value } : item))} /></Field>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={buttonClass} disabled={index === 0} onClick={() => move(index, -1)}>Move up</button>
        <button type="button" className={buttonClass} disabled={index === segments.length - 1} onClick={() => move(index, 1)}>Move down</button>
        <button type="button" className={buttonClass} onClick={() => setSegments(segments.filter((item) => item.key !== segment.key))}>Remove segment</button>
      </div>
    </div>)}
    <button className={buttonClass} type="button" disabled={segments.length >= 30}
      onClick={() => setSegments([...segments, { key: sequence.current++, name: "", instructions: "" }])}>Add segment</button>
  </div>;
}

export function PlanDetails({ workout }) {
  return <div className="space-y-2 text-sm text-slate-700">
    {(sessionLabel(workout) || workout.estimatedDurationSeconds != null) && <p>
      {[sessionLabel(workout), workout.estimatedDurationSeconds != null && `Est. ${formatElapsedTime(workout.estimatedDurationSeconds)}`].filter(Boolean).join(" · ")}
    </p>}
    {Object.entries(coachingFields).filter(([key]) => workout[key]).map(([key, name]) => <div key={key}>
      <p className="font-semibold">{name}</p><p className="whitespace-pre-wrap break-words">{workout[key]}</p>
    </div>)}
    {!!workout.segments?.length && <ol aria-label="Workout segments" className="list-decimal space-y-1 pl-5">
      {workout.segments.map((segment, index) => <li key={index}><strong>{segment.name}</strong> {segment.instructions}</li>)}
    </ol>}
  </div>;
}

export function PlanForm({ value = {}, teams, teamId, day, group, athlete, busy, template, editing, submit }) {
  const [destination, setDestination] = useState(teamId);
  const [segments, setSegments] = useState(() => (value.segments || []).map((segment, key) => ({ ...segment, key })));
  const [error, setError] = useState("");
  const team = teams?.find((item) => item._id === destination);
  return <form className="space-y-3" onSubmit={(event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError("");
    try {
      const plan = {
        title: form.get("title"), type: form.get("type"), description: form.get("description"),
        plannedDistanceKm: readDistance(form.get("distance")), estimatedDurationSeconds: readTime(form),
        ...Object.fromEntries(Object.keys(coachingFields).map((name) => [name, form.get(name)])),
        segments: segments.map(({ name, instructions }) => ({ name, instructions })),
      };
      if (template) submit({ ...plan, tags: form.get("tags").split(",").map((tag) => tag.trim()).filter(Boolean) });
      else submit({ ...plan, scheduledDate: form.get("date"), scheduledTime: form.get("time"), session: form.get("session"),
        ...(!editing && { teamId: destination, ...readAudience(form, true) }) });
    } catch (err) {
      setError(err.message);
    }
  }}>
    <fieldset disabled={busy} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field title={template ? "Template name" : "Workout title"}><input className={control} name="title" required maxLength={160} defaultValue={value.title} /></Field>
        <Field title="Workout type"><select className={control} name="type" defaultValue={value.type || "easy"}>
          {workoutTypes.map((type) => <option key={type} value={type}>{label(type)}</option>)}
        </select></Field>
        {!template && <>
          {!editing && <Field title="Destination team"><select className={control} value={destination}
            onChange={(event) => setDestination(event.target.value)}>
            {teams.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}
          </select></Field>}
          <Field title="Scheduled date"><input className={control} type="date" name="date" required defaultValue={day || value.scheduledDate?.slice(0, 10)} /></Field>
          <Field title="Session"><select className={control} name="session" defaultValue={value.session || ""}>
            <option value="">Any time</option><option value="am">AM</option><option value="pm">PM</option>
          </select></Field>
          <Field title="Local start time"><input className={control} type="time" name="time" defaultValue={value.scheduledTime} /></Field>
        </>}
        <Field title="Planned miles"><input className={control} name="distance" type="number" min="0" step="any" defaultValue={distanceInput(value.plannedDistanceKm)} /></Field>
        <TimeFields value={value.estimatedDurationSeconds} />
      </div>
      {template && <Field title="Tags (comma separated)"><input className={control} name="tags" defaultValue={value.tags?.join(", ")} /></Field>}
      <Field title="Workout description"><textarea className={control} name="description" rows={2} maxLength={8000} defaultValue={value.description} /></Field>
      <details open={Object.keys(coachingFields).some((key) => value[key]) || !!value.segments?.length || undefined}
        className="space-y-3 rounded-lg border border-slate-200 p-3">
        <summary className="cursor-pointer font-semibold">Coaching instructions and segments</summary>
        <div className="grid gap-3 sm:grid-cols-2">{Object.entries(coachingFields).map(([key, name]) => <Field key={key} title={name}>
          <textarea name={key} maxLength={4000} rows={2} className={control} defaultValue={value[key]} />
        </Field>)}</div>
        <SegmentBuilder segments={segments} setSegments={setSegments} />
      </details>
      {!template && !editing && team && <Audience key={team._id} team={team} initialGroup={destination === teamId ? group : ""}
        initialAthlete={destination === teamId ? athlete : ""} allowDraft />}
      {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
      <button type="submit" className={primaryClass}>{busy ? "Saving…" : template ? "Save template" : "Save workout"}</button>
    </fieldset>
  </form>;
}
