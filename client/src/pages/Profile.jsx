import { useRef, useState } from "react";
import { useOutletContext, Link, useSearchParams, useParams } from "react-router-dom";
import { api, useResource } from "../api";
import { Feedback } from "../components/Workspace";
import { dayKey, formatDate, formatElapsedTime, label, weekDays } from "../training";
import { distance, fullName, getDay, moveDay, summaries, within } from "../components/dashboard/metrics";

const card = "min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6";
const field = "mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base font-normal";
const action = "min-h-11 rounded-lg px-3 text-sm font-semibold text-emerald-800 hover:bg-emerald-50";
const primary = "min-h-11 rounded-lg bg-slate-950 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60";
const row = "flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 py-3";
const muted = "text-sm text-slate-600";

function Editor({ title, button, children, onSave }) {
  const dialog = useRef();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await onSave(Object.fromEntries(new FormData(event.currentTarget)));
      dialog.current?.close();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return <>
    <button type="button" className={action} onClick={() => {
      setError("");
      dialog.current.querySelector("form").reset();
      dialog.current.showModal();
    }}>{button}</button>
    <dialog aria-label={title} ref={dialog} onCancel={e => busy && e.preventDefault()}
      className="m-auto max-h-[90dvh] w-[min(92vw,28rem)] rounded-2xl bg-white p-5 text-slate-950 backdrop:bg-slate-950/60">
      <h2 className="mb-4 text-xl font-bold">{title}</h2>
      <form onSubmit={save}>
        <fieldset disabled={busy} className="grid min-w-0 gap-4 text-sm font-semibold">
          {children}
          {error && <p role="alert" className="text-red-800">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" className={action} onClick={() => dialog.current.close()}>Cancel</button>
            <button className={primary}>{busy ? "Saving…" : "Save"}</button>
          </div>
        </fieldset>
      </form>
    </dialog>
  </>;
}

function raceTime(seconds) {
  const millis = Math.round(seconds * 1000);
  const decimal = String(millis % 1000).padStart(3, "0").replace(/0+$/, "");
  return formatElapsedTime(Math.floor(millis / 1000)) + (decimal ? "." + decimal : "");
}

function ResultEditor({ goal, record, save }) {
  const type = goal ? "goal" : "race";
  const date = goal ? "targetDate" : "date";
  const seconds = goal ? "targetSeconds" : "timeSeconds";
  const title = (record ? "Edit " : "Add ") + type;
  return <Editor title={title} button={title} onSave={values => {
    const parts = values.time.split(":").map(Number);
    const time = parts.reduce((sum, part) => sum * 60 + part, 0);
    if (time <= 0) throw new Error("Time must be greater than zero.");
    const body = { event: values.event.trim(), [date]: values[date], [seconds]: Number(time.toFixed(3)) };
    if (goal) body.status = values.status;
    else if (record) body.archived = Boolean(values.archived);
    return save(`/profile/${type}s`, record, body);
  }}>
    <label>Event<input className={field} name="event" required maxLength={60} defaultValue={record?.event} placeholder="5K" /></label>
    <p className={muted}>Use the same event name for races and goals to track progress.</p>
    <label>{goal ? "Target date" : "Race date"}<input className={field} type="date" name={date} required
      max={goal ? undefined : dayKey(new Date())} defaultValue={record?.[date]?.slice(0, 10)} /></label>
    <label>{goal ? "Target time" : "Finish time"} (m:ss or h:mm:ss)
      <input className={field} name="time" required defaultValue={record && raceTime(record[seconds])}
        placeholder="19:45.25" pattern="([0-9]+:)?[0-5]?[0-9]:[0-5][0-9]([.][0-9]{1,3})?" title="Enter 19:45, 19:45.25 or 1:19:45" /></label>
    {record?.verified && <p className={muted}>Changing the event, date or time makes this result self-reported.</p>}
    {goal ? <label>Status<select className={field} name="status" defaultValue={record?.status}>
      <option value="active">Active</option><option value="completed">Completed</option><option value="archived">Archived</option>
    </select></label> : record && <label className="flex items-center gap-2">
      <input type="checkbox" name="archived" defaultChecked={record.archived} /> Archive and exclude from PRs
    </label>}
  </Editor>;
}

function Race({ race }) {
  return <div>
    <p className="font-semibold">{race.event} · {raceTime(race.timeSeconds)}</p>
    <p className={muted}>{formatDate(race.date)} · {race.verified ? "Verified" : "Self-reported"}{race.archived && " · Archived"}</p>
  </div>;
}

function Revisions({ record }) {
  if (!record.history?.length) return null;
  return <details className="w-full text-sm">
    <summary className="cursor-pointer py-2 font-semibold">Previous versions ({record.history.length})</summary>
    {record.history.map((item, index) => <div key={index} className="my-2 rounded-lg bg-slate-100 p-3">
      <p className={muted}>Replaced {new Date(item.editedAt).toLocaleString()}</p>
      {item.status ? <p>{item.event} · {raceTime(item.targetSeconds)} · {formatDate(item.targetDate)} · {label(item.status)}</p>
        : <Race race={item} />}
    </div>)}
  </details>;
}

function Goals({ goals, prs, save }) {
  return <section className={card}>
    <div className="flex flex-wrap items-center justify-between">
      <h2 className="text-xl font-bold">Personal goals</h2>
      {save && <ResultEditor goal save={save} />}
    </div>
    <p className={muted}>Race targets are separate from weekly mileage targets and scheduled workouts.</p>
    {!goals.length && <p className="mt-4">No goals yet.</p>}
    {goals.map(goal => {
      const best = prs.find(pr => pr.event.toLowerCase() === goal.event.toLowerCase());
      const gap = best && best.timeSeconds - goal.targetSeconds;
      return <div className={row} key={goal._id}>
        <div>
          <p className="font-semibold">{goal.event} · {raceTime(goal.targetSeconds)}</p>
          <p className={muted}>{label(goal.status)} · Target {formatDate(goal.targetDate)}</p>
          <p className="text-sm font-semibold text-emerald-800">{!best ? "No matching PR yet" :
            gap <= 0 ? "PR meets target" : `${raceTime(gap)} to go from current PR`}</p>
        </div>
        {save && <ResultEditor goal record={goal} save={save} />}
        {save && <Revisions record={goal} />}
      </div>;
    })}
  </section>;
}

function History({ assignments }) {
  const [period, setPeriod] = useState("week");
  const today = dayKey(new Date());
  const [anchor, setAnchor] = useState(today);
  const latest = assignments.filter(entry => entry.status !== "assigned" && getDay(entry) <= today)
    .map(getDay).sort().at(-1);
  const monday = weekDays(new Date(anchor + "T12:00:00"))[0].key;
  const weekly = period === "week";
  const start = weekly ? monday : anchor.slice(0, 7) + "-01";
  const next = weekly ? moveDay(start, 7) : moveDay(start, 31).slice(0, 7) + "-01";
  const entries = within(assignments, start, moveDay(next, -1)).sort((a, b) => getDay(b).localeCompare(getDay(a)));
  const totals = summaries(entries);
  return <section className={card}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-xl font-bold">Training history</h2>
      <select aria-label="History period" className="min-h-11 rounded-lg border border-slate-200 px-3" value={period} onChange={e => setPeriod(e.target.value)}>
        <option value="week">Weekly</option><option value="month">Monthly</option>
      </select>
    </div>
    <div className="my-2 flex flex-wrap items-center justify-between">
      <button className={action} onClick={() => setAnchor(moveDay(start, -1))}>Previous</button>
      <span className="text-sm">{formatDate(start)} – {formatDate(moveDay(next, -1))}</span>
      <button className={action} onClick={() => setAnchor(next)}>Next</button>
    </div>
    <div className="flex flex-wrap gap-1">
      <button className={action} onClick={() => setAnchor(today)}>Today</button>
      {latest && <button className={action} onClick={() => setAnchor(latest)}>Latest log · {formatDate(latest)}</button>}
    </div>
    <p className="mb-3 rounded-lg bg-slate-100 p-3 font-semibold">{distance(totals.actual, "mi")} logged · {totals.completed} of {totals.scheduled} workouts complete</p>
    {!entries.length && <p className={muted}>No sessions this {period}.</p>}
    {entries.map(entry => <div key={entry._id} className={row}>
      <div><p className="font-semibold">{entry.workout.title}</p>
        <p className={muted}>{formatDate(getDay(entry))} · {label(entry.status)}{entry.workout.team?.name && " · " + entry.workout.team.name}</p></div>
      {entry.status === "completed" && <span>{distance(entry.actualDistanceKm, "mi")} · {formatElapsedTime(entry.durationSeconds)}</span>}
    </div>)}
  </section>;
}

function Notes({ path, onDenied }) {
  const resource = useResource(path);
  const [message, setMessage] = useState("");
  function editor(note) {
    const title = note ? "Edit private note" : "Add private note";
    return <Editor title={title} button={title} onSave={async body => {
      try {
        await api(note ? path + "/" + note._id : path, { method: note ? "PATCH" : "POST", body });
      } catch (error) {
        if (error.status === 403 || error.status === 404) onDenied();
        throw error;
      }
      setMessage("Private note saved.");
      resource.reload();
    }}>
      <label>Private note<textarea required name="text" className={field} rows={6} maxLength={4000} defaultValue={note?.text} /></label>
      <p className={muted}>Only you can read this while you coach this athlete on this team. Edits are retained.</p>
    </Editor>;
  }
  return <section className={card}>
    <div className="flex flex-wrap items-center justify-between">
      <h2 className="text-xl font-bold">Private coach notes</h2>
      {resource.data && editor()}
    </div>
    <p className={muted}>For you only. Athletes do not receive these notes as feedback.</p>
    <p role="status">{message}</p>
    <Feedback {...resource} />
    {resource.data?.notes.length === 0 && <p className="mt-4">No private notes yet.</p>}
    {resource.data?.notes.map(note => <article key={note._id} className="mt-4 border-t border-slate-200 pt-3">
      <div className="flex flex-wrap items-center justify-between">
        <p className={muted}>You · {new Date(note.createdAt).toLocaleString()}</p>
        {editor(note)}
      </div>
      <p className="whitespace-pre-wrap">{note.text}</p>
      {!!note.history?.length && <details className="mt-2 text-sm">
        <summary className="cursor-pointer py-2 font-semibold">Edit history ({note.history.length})</summary>
        {note.history.map((item, index) => <div key={index} className="my-2 rounded-lg bg-slate-100 p-3">
          <p className={muted}>Replaced {new Date(item.editedAt).toLocaleString()}</p>
          <p className="whitespace-pre-wrap">{item.text}</p>
        </div>)}
      </details>}
    </article>)}
  </section>;
}

function ProfileContent({ path, detail }) {
  const user = useOutletContext();
  const [params] = useSearchParams();
  const activeTeam = params.get("team");
  const resource = useResource(path);
  const [message, setMessage] = useState("");
  const { profile, team, assignments, goals = [], races = [], prs = [] } = resource.data || {};
  const athlete = detail || profile?.role === "athlete";
  const training = useResource(!detail && athlete ? "/workouts/my" : null);
  if (!profile) return <Feedback {...resource} />;

  async function save(endpoint, record, body) {
    await api(record?._id ? endpoint + "/" + record._id : endpoint, { method: record ? "PATCH" : "POST", body });
    if (endpoint === "/profile") window.dispatchEvent(new Event("velocity:profile"));
    setMessage(endpoint === "/profile" ? "Profile updated." : endpoint.endsWith("goals") ? "Goal saved." : "Race saved.");
    resource.reload();
  }

  return <>
    <section className={card}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-emerald-800">{detail ? "Athlete profile" : label(profile.role) + " account"}</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight">{fullName(profile)}</h1>
          <p className={muted}>{detail ? team?.name : profile.email}</p>
        </div>
        {!detail && <Editor title="Edit profile" button="Edit profile" onSave={body => save("/profile", true, body)}>
          <label>First name<input required className={field} maxLength={60} defaultValue={profile.firstName} name="firstName" /></label>
          <label>Last name<input required className={field} maxLength={60} defaultValue={profile.lastName} name="lastName" /></label>
        </Editor>}
      </div>
      <p role="status" className="text-emerald-800">{message}</p>
    </section>
    {athlete && <>
      <section className={card}>
        <h2 className="text-xl font-bold">Personal records</h2>
        <p className={muted}>Fastest result for each event across all unarchived races.</p>
        {!prs.length && <p className="mt-4">No personal records yet.</p>}
        <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {prs.map(race => <div key={race._id} className="rounded-xl bg-emerald-50 p-4"><Race race={race} /></div>)}
        </div>
      </section>
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Goals goals={goals} prs={prs} save={!detail && save} />
        <section className={card}>
          <div className="flex flex-wrap items-center justify-between">
            <h2 className="text-xl font-bold">Race history</h2>
            {!detail && <ResultEditor save={save} />}
          </div>
          {!races.length && <p className={muted}>No race results yet.</p>}
          {races.map(race => <div className={row} key={race._id}>
            <Race race={race} />
            {!detail && <ResultEditor record={race} save={save} />}
            {!detail && <Revisions record={race} />}
          </div>)}
        </section>
      </div>
      {detail && !user.assistant && team?.workspaceRole !== "assistant" && <Notes path={path + "/notes"} onDenied={resource.reload} />}
      <Feedback {...training} />
      {(assignments || training.data) && <History assignments={assignments || training.data.assignments.filter(a => !activeTeam || a.workout.team?._id === activeTeam)} />}
    </>}
  </>;
}

export default function Profile() {
  const { teamId, athleteId } = useParams();
  const path = athleteId ? `/teams/${encodeURIComponent(teamId)}/athletes/${encodeURIComponent(athleteId)}` : "/profile";
  return <div className="mx-auto grid grid-cols-1 max-w-6xl gap-4 p-4 text-slate-950 tabular-nums [overflow-wrap:anywhere] sm:p-8">
    {athleteId && <Link className="font-semibold text-emerald-800" to={`/teams?team=${teamId}`}>← Teams</Link>}
    <ProfileContent key={path} path={path} detail={Boolean(athleteId)} />
  </div>;
}
