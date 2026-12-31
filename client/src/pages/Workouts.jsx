import Preview from "../activity/Preview";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, useResource } from "../api";
import { Feedback } from "../components/Workspace";
import SmartPicker from "../components/SmartPicker";
import { workoutTypes, personalizedWorkout, formatDate, miles, kmPerMile, label, durationParts, durationSeconds as toSeconds, formatElapsedTime } from "../training";

import { primaryClass, panelClass } from "../components/dashboard/DashboardUI";
import { PlanDetails } from "../components/planner/PlannerForms";

const card = panelClass;
const input = "block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900";
const button = primaryClass;
const action = "font-semibold text-emerald-700 hover:underline disabled:opacity-50";

function Field({ title, children }) {
  return <label className="block space-y-1 text-sm font-semibold text-slate-700"><span>{title}</span>{children}</label>;
}

function Roster({ team }) {
  const [wholeTeam, setWholeTeam] = useState(false);
  const [selected, setSelected] = useState([]);
  const athletes = team.athletes.filter((athlete) => athlete.role === "athlete");
  const ids = new Set(athletes.map((athlete) => athlete._id));
  return (
    <div className="space-y-2">
      <label className="flex items-center gap-2">
        <input type="checkbox" name="wholeTeam" checked={wholeTeam}
          onChange={(event) => setWholeTeam(event.target.checked)} />
        Assign to the whole roster
      </label>
      {!athletes.length && <p className="text-sm text-slate-500">This team has no eligible athletes yet.</p>}
      {!wholeTeam && (team.trainingGroups || []).filter((group) => group.athletes.some((id) => ids.has(id))).map((group) => (
        <button key={group._id} type="button" className={`mr-3 text-sm ${action}`}
          onClick={() => setSelected((current) => [...new Set([...current, ...group.athletes.filter((id) => ids.has(id))])])}>
          Select {group.name}
        </button>
      ))}
      {!wholeTeam && athletes.map((athlete) => (
        <label key={athlete._id} className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="athleteIds" value={athlete._id} checked={selected.includes(athlete._id)}
            onChange={(event) => setSelected(event.target.checked ? [...selected, athlete._id] : selected.filter((id) => id !== athlete._id))} />
          {athlete.firstName} {athlete.lastName} ({athlete.email})
        </label>
      ))}
    </div>
  );
}

function selection(form) {
  return { wholeTeam: form.has("wholeTeam"), athleteIds: form.getAll("athleteIds") };
}

function optionalNumber(form, field) {
  const value = form.get(field);
  return value === "" ? null : Number(value);
}

function WorkoutForm({ workout, team, save, close, busy, date }) {
  const [assignNow, setAssignNow] = useState(false);
  return (
    <form className={`${card} space-y-4`} onSubmit={(event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const distance = optionalNumber(form, "plannedMiles");
      save(workout ? `/workouts/${workout._id}` : "/workouts", workout ? "PATCH" : "POST", {
        title: form.get("title"),
        scheduledDate: form.get("scheduledDate"),
        type: form.get("type"),
        description: form.get("description"),
        plannedDistanceKm: distance === null ? null : distance * kmPerMile,
        ...(workout ? {} : { teamId: team._id, ...(assignNow ? selection(form) : {}) }),
      }, workout ? "Workout updated." : assignNow ? "Workout created and assigned." : "Workout created.");
    }}>
      <h2 className="text-lg font-bold">{workout ? "Edit workout" : "Create workout"}</h2>
      <fieldset disabled={busy} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field title="Title"><input name="title" defaultValue={workout?.title} className={input} required /></Field>
          <Field title="Scheduled date"><input type="date" name="scheduledDate" defaultValue={workout?.scheduledDate.slice(0, 10) || date} className={input} required /></Field>
          <Field title="Workout type">
            <select name="type" defaultValue={workout?.type || "easy"} className={`${input} capitalize`}>
              {workoutTypes.map((type) => <option key={type} value={type}>{label(type)}</option>)}
            </select>
          </Field>
          <Field title="Planned mileage"><input name="plannedMiles" type="number" min="0" step="any"
            defaultValue={workout?.plannedDistanceKm == null ? "" : workout.plannedDistanceKm / kmPerMile} className={input} /></Field>
        </div>
        <Field title="Instructions"><textarea name="description" defaultValue={workout?.description} className={input} /></Field>
        {!workout && team.athletes.some((athlete) => athlete.role === "athlete") && (
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={assignNow} onChange={(event) => setAssignNow(event.target.checked)} />
            Assign this workout now
          </label>
        )}
        {assignNow && <Roster team={team} />}
        <div className="flex gap-4">
          <button className={button}>{busy ? "Saving…" : "Save workout"}</button>
          <button type="button" onClick={close} className={action}>Cancel</button>
        </div>
      </fieldset>
    </form>
  );
}

function WorkoutSummary({ workout }) {
  return (
    <div>
      <p className="text-sm font-semibold text-emerald-700">{formatDate(workout.scheduledDate)} · {label(workout.type)}</p>
      <h2 className="mt-1 text-xl font-bold">{workout.title}</h2>
      {workout.plannedDistanceKm != null && <p className="mt-1 text-sm text-slate-600">{miles(workout.plannedDistanceKm)} mi planned</p>}
      {workout.description && <p className="mt-2 whitespace-pre-wrap break-words text-slate-700">{workout.description}</p>}
      <PlanDetails workout={workout} />
    </div>
  );
}

function SubmissionDetails({ assignment }) {
  if (assignment.status === "assigned") return <p className="text-sm text-slate-500">Awaiting submission</p>;
  const { actualDistanceKm, durationSeconds, rpe, notes } = assignment;
  const submittedAt = assignment.submittedAt || assignment.completedAt;
  return (
    <div className="space-y-1 text-sm text-slate-600">
      <p><span className="font-semibold capitalize">{assignment.status}</span>
        {submittedAt && <> · {new Date(submittedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</>}
      </p>
      <p>{actualDistanceKm == null ? "—" : miles(actualDistanceKm)} mi · {formatElapsedTime(durationSeconds)} · RPE {rpe ?? "—"}</p>
      {notes && <p className="whitespace-pre-wrap break-words">{notes}</p>}
    </div>
  );
}

function useSave(reload) {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState({});
  async function save(path, method, body, message, onSuccess) {
    setBusy(true);
    setFeedback({});
    try {
      await api(path, { method, body });
      setFeedback({ message });
      onSuccess?.();
      reload();
    } catch (error) {
      setFeedback({ error: error.message });
    } finally {
      setBusy(false);
    }
  }
  return { save, busy, feedback };
}

function SaveFeedback({ feedback, busy }) {
  return (
    <>
      <Feedback error={feedback.error} />
      {feedback.message && <p role="status" className="my-4 text-emerald-700">{feedback.message}</p>}
      {busy && <p role="status" className="my-4 text-slate-500">Saving changes…</p>}
    </>
  );
}

function TeamWorkouts({ team, workoutId, review, submission, date, clearLink }) {
  const readOnly = team.workspaceRole === "assistant";
  const resource = useResource(`/workouts/team/${team._id}`);
  const [editor, setEditor] = useState(!readOnly && date ? "new" : null);
  const { save, busy, feedback } = useSave(resource.reload);
  const workouts = resource.data?.workouts ?? [];
  const visibleWorkouts = workoutId ? workouts.filter((workout) => workout._id === workoutId) : workouts;
  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold">{team.name}</h2>
        {!readOnly && <button type="button" className={button} disabled={busy}
          onClick={() => setEditor("new")}>Create workout</button>}
      </div>
      {!readOnly && !team.athletes.some((athlete) => athlete.role === "athlete") &&
        <p className="mb-4 text-sm text-slate-500">{import.meta.env.MODE === "demo"
          ? "Invitations are unavailable in the demo. Select a seeded team to assign workouts."
          : <>Invite athletes from <Link to="/teams" className={action}>Teams</Link> to start assigning workouts.</>}</p>}
      {workoutId && <button type="button" className={action} onClick={clearLink}>Show all team workouts</button>}
      <Feedback {...resource} />
      <SaveFeedback feedback={feedback} busy={busy} />
      <div className="space-y-4">
        {editor === "new" && <WorkoutForm team={team} date={date} busy={busy} close={() => setEditor(null)}
          save={(...args) => save(...args, () => setEditor(null))} />}
        {resource.data && visibleWorkouts.length === 0 && <p className="text-slate-500">{workoutId ? "This workout is unavailable." : "No workouts for this team yet."}</p>}
        {visibleWorkouts.map((workout) => (
          <section key={workout._id} className={`${card} space-y-4`}>
            <WorkoutSummary workout={workout} />
            {workout.archived && <p className="text-sm font-semibold text-slate-500">Archived</p>}
            {!readOnly && <div className="flex flex-wrap gap-4 text-sm">
              <button className={action} disabled={busy || workout.assignments.some((item) => item.status !== "assigned")} onClick={() => setEditor(`edit-${workout._id}`)}>Edit workout</button>
              {!workout.archived && <button className={action} disabled={busy}
                onClick={() => setEditor(`assign-${workout._id}`)}>Assign athletes</button>}
              <button className={action} disabled={busy} onClick={() => {
                if (workout.archived || window.confirm("Archive this workout and retain its submission history?")) {
                  save(`/workouts/${workout._id}`, "PATCH", { archived: !workout.archived, confirmArchive: true },
                    workout.archived ? "Workout restored." : "Workout archived.", () => setEditor(null));
                }
              }}>{workout.archived ? "Restore" : "Archive"}</button>
            </div>}
            {editor === `edit-${workout._id}` && <WorkoutForm workout={workout} busy={busy} close={() => setEditor(null)}
              save={(...args) => save(...args, () => setEditor(null))} />}
            {editor === `assign-${workout._id}` && (
              <form onSubmit={(event) => {
                event.preventDefault();
                save(`/workouts/${workout._id}/assignments`, "POST", selection(new FormData(event.currentTarget)),
                  "Assignments saved.", () => setEditor(null));
              }}>
                <fieldset disabled={busy} className="space-y-3">
                  <Roster team={team} />
                  <button className={button}>Save assignments</button>
                  <button type="button" className={`ml-4 ${action}`} onClick={() => setEditor(null)}>Cancel</button>
                </fieldset>
              </form>
            )}
            <details open={review && workout._id === workoutId ? true : undefined} className="border-t border-slate-200 pt-4">
              <summary className="cursor-pointer font-semibold">
                Review submissions ({workout.assignments.filter((item) => item.status !== "assigned").length} of {workout.assignments.length})
              </summary>
              <ul className="mt-3 space-y-2">
                {(submission ? workout.assignments.toSorted((a, b) => Number(b._id === submission) - Number(a._id === submission)) : workout.assignments).map((assignment) => (
                  <li key={assignment._id} className={`rounded-lg p-3 ${assignment._id === submission ? "border border-emerald-400 bg-emerald-50" : "bg-slate-50"}`}>
                    <p className="font-medium">{assignment.athlete ? `${assignment.athlete.firstName} ${assignment.athlete.lastName}` : "Former athlete"}</p>
                    {assignment.plannedDistanceKmOverride != null && <p className="text-sm">{miles(assignment.plannedDistanceKmOverride)} mi individually planned</p>}
                    <SubmissionDetails assignment={assignment} />
                  </li>
                ))}
              </ul>
            </details>
          </section>
        ))}
      </div>
    </>
  );
}

export function CoachWorkouts() {
  const resource = useResource("/teams/my-teams");
  const [params, setParams] = useSearchParams();
  const teams = resource.data?.teams ?? [];
  const team = teams.find((item) => item._id === params.get("team")) || teams[0];
  return (
    <div className="mx-auto max-w-screen-xl space-y-6 p-4 lg:p-8">
      <h1 className="text-3xl font-bold text-slate-900">Workouts</h1>
      <Feedback {...resource} />
      {resource.data && !team && <p>Create a team from <Link to="/teams" className={action}>Teams</Link> to assign workouts.</p>}
      {team && <>
        <div className="max-w-md">
          <SmartPicker label="Team" align="left" value={team._id} options={teams.map(item => ({ value: item._id, label: item.name }))}
            onChange={value => setParams({ team: value, ...(params.has("date") && { date: params.get("date") }) })} />
        </div>
        <TeamWorkouts key={`${team._id}:${params.get("workout") || ""}:${params.get("date") || ""}`} team={team}
          workoutId={params.get("workout")} review={params.has("review")} submission={params.get("submission")}
          date={params.get("date")} clearLink={() => setParams({ team: team._id })} />
      </>}
    </div>
  );
}

function SubmissionForm({ assignment, close, save, busy }) {
  const [status, setStatus] = useState(assignment.status === "assigned" ? "completed" : assignment.status);
  const [durationError, setDurationError] = useState("");
  const [mileageDraft, setMileageDraft] = useState(assignment.actualDistanceKm == null ? "" : String(assignment.actualDistanceKm / kmPerMile));
  const [parts, setParts] = useState(() => durationParts(assignment.durationSeconds).map(String));
  function applyActivity(km, seconds) {
    if (busy || status !== "completed" || !Number.isFinite(km) || km <= 0 || km > 500 || !Number.isSafeInteger(seconds) || seconds < 1 || seconds >= 86400) return false;
    setMileageDraft(String(Number((km / kmPerMile).toFixed(3))));
    setParts(durationParts(seconds).map(String));
    setDurationError("");
    return true;
  }
  const durationFields = ["Hours", "Minutes", "Seconds"];
  return (
    <form className="border-t border-slate-200 pt-4" onSubmit={(event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const distance = optionalNumber(form, "actualMiles");
      let seconds;
      try {
        seconds = toSeconds(durationFields.map((field) => form.get(`duration${field}`)));
      } catch (error) {
        setDurationError(error.message);
        return;
      }
      if (status === "completed" && seconds === null) {
        setDurationError("Enter a duration for this completed workout.");
        return;
      }
      save(`/workouts/assignments/${assignment._id}`, "PATCH", {
        status,
        actualDistanceKm: distance === null ? null : distance * kmPerMile,
        durationSeconds: seconds,
        rpe: optionalNumber(form, "rpe"),
        notes: form.get("notes"),
      }, "Workout submission saved.", close);
    }}>
      <fieldset disabled={busy} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="min-w-0 sm:col-span-2"><Preview plan={personalizedWorkout(assignment).plannedDistanceKm} canApply={!busy && status === "completed"} onApply={applyActivity} /></div>
          <Field title="Status">
            <select value={status} onChange={(event) => setStatus(event.target.value)} className={input}>
              <option value="completed">Completed</option>
              <option value="missed">Missed</option>
              <option value="skipped">Skipped</option>
            </select>
          </Field>
          <Field title="Actual mileage"><input name="actualMiles" type="number" min="0" step="any"
            value={mileageDraft} onChange={event => setMileageDraft(event.target.value)}
            required={status === "completed"} className={input} /></Field>
          <fieldset aria-describedby={durationError ? "duration-error" : undefined}>
            <legend className="mb-1 text-sm font-semibold text-slate-700">Duration {status === "completed" ? "(required)" : "(optional)"}</legend>
            <div className="grid grid-cols-3 gap-2">
              {durationFields.map((field, index) => (
                <Field key={field} title={field}>
                  <input name={`duration${field}`} type="number" inputMode="numeric" min="0"
                    max={index ? 59 : undefined} step="1" placeholder="0" value={parts[index]}
                    aria-invalid={durationError ? true : undefined}
                    onChange={event => { setParts(previous => previous.map((item, i) => i === index ? event.target.value : item)); setDurationError(""); }} className={input} />
                </Field>
              ))}
            </div>
            {durationError && <p id="duration-error" role="alert" className="mt-1 text-sm text-red-700">{durationError}</p>}
          </fieldset>
          <Field title="RPE (1–10)"><input name="rpe" type="number" min="1" max="10" step="any"
            defaultValue={assignment.rpe ?? ""} required={status === "completed"} className={input} /></Field>
        </div>
        <Field title="Notes"><textarea name="notes" defaultValue={assignment.notes} className={input} /></Field>
        <div className="flex gap-4">
          <button className={button}>Save submission</button>
          <button type="button" className={action} onClick={close}>Cancel</button>
        </div>
      </fieldset>
    </form>
  );
}

export function AthleteWorkouts() {
  const [params, setParams] = useSearchParams();
  const assignmentId = params.get("assignment");
  const team = params.get("team");
  return <AthleteTraining team={team} key={`${assignmentId || ""}:${params.has("log")}`} assignmentId={assignmentId}
    log={params.has("log")} clearLink={() => setParams({})} />;
}

function AthleteTraining({ team, assignmentId, log, clearLink }) {
  const resource = useResource("/workouts/my");
  const [editing, setEditing] = useState(log ? assignmentId : null);
  const { save, busy, feedback } = useSave(resource.reload);

  const assignments = resource.data?.assignments.filter((entry) => (!assignmentId || entry._id === assignmentId) && (!team || entry.workout.team?._id === team));
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 lg:p-8">
      <h1 className="text-3xl font-bold">My Training</h1>
      {(assignmentId || team) && <button type="button" className={action} onClick={clearLink}>Show all assigned workouts</button>}
      <Feedback {...resource} />
      <SaveFeedback feedback={feedback} busy={busy} />
      {assignments?.length === 0 && <p className="text-slate-500">{assignmentId ? "This assignment is unavailable." : "You have no assigned workouts yet."}</p>}
      {assignments?.map((assignment) => (
        <section key={assignment._id} id={assignment._id} className={`${card} space-y-3`}>
          {assignment.workout.team && <p className="text-sm text-slate-500">{assignment.workout.team.name}</p>}
          <WorkoutSummary workout={personalizedWorkout(assignment)} />
          <SubmissionDetails assignment={assignment} />
          {assignment.workout.archived ? <p className="text-sm text-slate-500">Archived</p> : (
            editing === assignment._id
              ? <SubmissionForm assignment={assignment} busy={busy} save={save} close={() => setEditing(null)} />
              : <button className={button} disabled={busy} onClick={() => setEditing(assignment._id)}>
                {assignment.status === "assigned" ? "Log workout" : "Edit submission"}
              </button>
          )}
        </section>
      ))}
    </div>
  );
}
