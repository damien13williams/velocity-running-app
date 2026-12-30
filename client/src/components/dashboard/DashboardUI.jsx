import { useState } from "react";
import { Link } from "react-router-dom";
import { formatDate, label, sessionLabel } from "../../training";
import { decimal, distance, getDay, isActive, moveDay, summaries, distanceValue, workoutLink, trainingLink, groupEntries, assignedGroups } from "./metrics";

export const panelClass = "min-w-0 premium-panel rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5";
export const buttonClass = "inline-flex items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 transition hover:bg-slate-100";
export const primaryClass = "inline-flex items-center justify-center rounded-lg bg-emerald-400 px-4 py-2 text-sm font-bold text-slate-950 transition hover:bg-emerald-300";
export const linkClass = "font-semibold text-emerald-800 hover:underline";
const colors = {
  easy: "bg-emerald-100 text-emerald-900", long_run: "bg-violet-100 text-violet-900",
  tempo: "bg-orange-100 text-orange-900", threshold: "bg-orange-100 text-orange-900",
  vo2_max: "bg-rose-100 text-rose-900", speed: "bg-fuchsia-100 text-fuchsia-900", strength: "bg-indigo-100 text-indigo-900", intervals: "bg-rose-100 text-rose-900",
  recovery: "bg-sky-100 text-sky-900", race: "bg-amber-100 text-amber-950",
  cross_training: "bg-cyan-100 text-cyan-950", rest: "bg-slate-100 text-slate-800",
};

export function WorkoutType({ type }) {
  return <span className={`inline-block rounded-md px-2 py-1 text-xs font-semibold ${colors[type] || colors.rest}`}>{label(type)}</span>;
}

export function Jump({ target, children, className = buttonClass }) {
  return <button type="button" className={className} onClick={() => {
    const panel = document.getElementById(target);
    panel?.focus({ preventScroll: true });
    panel?.scrollIntoView();
  }}>{children}</button>;
}

export function Panel({ title, children, aside, subtitle, id, className = "" }) {
  return (
    <section id={id} tabIndex={id ? -1 : undefined} className={`${panelClass} scroll-mt-4 ${className}`}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="text-lg font-bold tracking-tight text-slate-950">{title}</h2>
          {subtitle && <p className="mt-1 text-sm text-slate-600">{subtitle}</p>}</div>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function Empty({ children }) {
  return <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-600">{children}</p>;
}

export function Skeleton() {
  return <div role="status" className="grid gap-4 sm:grid-cols-2"><span className="sr-only">Loading dashboard</span>
    {[0, 1, 2, 3].map((key) => <div key={key} className="h-32 rounded-xl border border-slate-200 bg-white p-5">
      <div className="h-3 w-28 rounded bg-slate-200" /><div className="mt-5 h-8 w-20 rounded bg-slate-100" />
    </div>)}
  </div>;
}

export function Stat({ title, value, caption, featured }) {
  return <div className={`${panelClass} cadence-stat ${featured ? "featured" : ""}`}>
    <p className="text-xs font-bold tracking-wide text-slate-600">{title}</p>
    <strong className="text-slate-950 tabular-nums">{value}</strong>
    {caption && <p className="mt-1 text-xs leading-relaxed text-slate-600">{caption}</p>}</div>;
}

export function Header({ user, dates, children }) {
  return <header className="dashboard-heading flex flex-wrap items-end justify-between gap-4">
    <div><p className="dashboard-eyebrow text-xs font-semibold text-emerald-800">{formatDate(dates.today)} · Week of {formatDate(dates.monday)}</p>
      <h1 className="mt-2 text-4xl font-bold tracking-tight text-slate-950">
        {user.role === "coach" ? "Overview" : "Today"}
      </h1></div>
    <div className="dashboard-filters grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto] items-end gap-3 sm:flex sm:w-auto sm:max-w-full">{children}</div>
  </header>;
}

export function Calendar({ entries, monday, setMonday, today, unit, coach = false, createLink, teams, status, targets }) {
  const active = entries.filter(isActive);
  const teamDetails = new Map(teams?.map((team) => [team._id, team]));
  return <Panel title={coach ? "Team schedule" : "Weekly schedule"} id="schedule"
    subtitle={`${formatDate(monday)} – ${formatDate(moveDay(monday, 6))}`}
    aside={<div className="flex min-w-0 max-w-full flex-wrap gap-2">
      <button type="button" className={buttonClass} onClick={() => setMonday(moveDay(monday, -7))}>Previous</button>
      <button type="button" className={buttonClass} onClick={() => setMonday(moveDay(monday, 7))}>Next</button>
    </div>}>
    {!coach && (targets || []).some((item) => item.week.slice(0, 10) === monday) && <ul className="mb-3 flex flex-wrap gap-3 text-sm text-slate-700">
      {targets.filter((item) => item.week.slice(0, 10) === monday).map((item) => <li key={item._id}>
        {teamDetails.get(item.team)?.name || "Team"} target <strong>{distance(item.distanceKm, unit)}</strong>
      </li>)}
    </ul>}
    <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-7">
      {Array.from({ length: 7 }, (_, index) => moveDay(monday, index)).map((day) => {
        const dayEntries = active.filter((entry) => getDay(entry) === day);
        const sessions = coach ? groupEntries(dayEntries)
          : dayEntries.map((entry) => ({ workout: entry.workout, entries: [entry] }));
        return <div key={day} className={`min-w-0 rounded-lg border p-2 ${today === day ? "border-emerald-500 bg-emerald-50" : "border-slate-200 bg-slate-50"}`}>
          <div className="mb-2 flex items-center justify-between gap-1">
            <p className="text-xs font-bold text-slate-700"><time dateTime={day} aria-current={today === day ? "date" : undefined}>
              {new Date(day).toLocaleDateString([], { weekday: "short", day: "numeric", timeZone: "UTC" })}
            </time></p>
            {createLink && <Link className="grid size-8 shrink-0 place-items-center rounded-lg border border-slate-200 bg-white text-lg font-bold text-emerald-800" to={createLink(day)} aria-label={`Create workout for ${formatDate(day)}`}>+</Link>}
          </div>
          {sessions.length === 0 && <p className="text-xs text-slate-500">{status || "No workouts"}</p>}
          {sessions.map(({ workout, entries }) => <Link key={coach ? workout._id : entries[0]._id} className="mb-2 block break-words rounded-md border border-slate-200 bg-white p-2 text-xs transition hover:border-emerald-600 hover:bg-emerald-50"
            to={coach ? workoutLink(workout, { review: "1" }) : trainingLink(entries[0])}>
            <span className="mb-1 block font-semibold">{workout.title}</span><WorkoutType type={workout.type} />
            {coach && <span className="mt-1 block text-slate-600">
              {[teamDetails.get(workout.team)?.name, ...assignedGroups(teamDetails.get(workout.team), entries)].filter(Boolean).join(" · ")}
            </span>}
            {sessionLabel(workout) && <span className="mt-1 block text-slate-600">{sessionLabel(workout)}</span>}
            {coach ? <span className="mt-1 block text-slate-600">{distance(summaries(entries).planned, unit)} scheduled total</span>
              : workout.plannedDistanceKm != null && <span className="mt-1 block text-slate-600">{distance(workout.plannedDistanceKm, unit)}</span>}
            <span className="mt-1 block text-slate-600">{coach ? `${entries.length} assigned` : label(entries[0].status)}</span>
          </Link>)}
        </div>;
      })}
    </div>
  </Panel>;
}

export function Bars({ data, series, unit = "", description, ceiling = 0, wrapLabels = false }) {
  const [selected, setSelected] = useState(null);
  const active = data.find((row) => row.id === selected);
  const peak = Math.max(1, ceiling, ...data.flatMap((row) => series.map(({ key }) => row[key] ?? 0)));
  const step = 10 ** Math.floor(Math.log10(peak / 4));
  const maximum = ceiling || Math.ceil(peak / (4 * step)) * 4 * step;
  const describe = (row) => `${row.title || row.label} · ${series.map(({ key, label }) =>
    `${label} ${row[key] == null ? "unavailable" : `${decimal(row[key])}${unit}`}`).join(" · ")}`;
  return <div>
    <div className="mb-3 flex flex-wrap gap-4 text-xs font-medium text-slate-700">
      {series.map(({ key, label, color }) => <span key={key} className="flex items-center gap-1.5">
        <span className={`h-2.5 w-2.5 rounded-sm ${color}`} />{label}</span>)}
    </div>
    <p className="mb-2 min-h-9 text-xs leading-relaxed text-slate-700" aria-live="polite">
      {active ? describe(active) : description}
    </p>
    <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2">
      <div aria-hidden="true" className="flex h-28 flex-col justify-between text-right text-[11px] font-semibold leading-none text-slate-600">
        <span>{decimal(maximum)}{unit}</span><span>{decimal(maximum / 2)}</span><span>0</span>
      </div>
    <div className="cadence-bars grid gap-1 overflow-x-auto border-b border-slate-200" style={{ gridTemplateColumns: `repeat(${Math.max(1, data.length)}, minmax(${wrapLabels ? "3.5rem" : "40px"}, 1fr))` }}>
      {data.map((row) => <button key={row.id} type="button" title={describe(row)} aria-label={describe(row)}
        aria-pressed={selected === row.id} onClick={() => setSelected(row.id)} onFocus={() => setSelected(row.id)}
        onMouseEnter={() => setSelected(row.id)}
        className="min-w-0 rounded-t-md px-0.5 text-center hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-emerald-700">
        <span className="flex h-28 items-end justify-center gap-0.5">
          {series.map(({ key, color }) => <span key={key} className={`w-full max-w-5 rounded-t-sm ${color}`}
            style={{ height: `${(row[key] || 0) / maximum * 100}%` }} />)}
        </span>
        <span className={`block py-2 text-[10px] font-semibold text-slate-600 sm:text-xs ${wrapLabels ? "break-words" : "truncate"}`}>{row.label}</span>
      </button>)}
    </div>
    </div>
  </div>;
}

export function Trends({ entries, monday, unit, coach = false }) {
  const [weeks, setWeeks] = useState(8);
  const [metric, setMetric] = useState("mileage");
  const metrics = {
    mileage: { title: "Mileage", values: [{ key: "planned", label: "Planned", color: "bg-slate-800" }, { key: "actual", label: "Completed", color: "cadence-completed" }], unit: ` ${unit}` },
    completion: { title: "Completion rate", values: [{ key: "completion", label: "Completed / assigned", color: "cadence-completed" }], unit: "%", ceiling: 100 },
    effort: { title: "Average RPE", values: [{ key: "effort", label: "Average RPE", color: "bg-violet-600" }], unit: "/10", ceiling: 10 },
    ...(coach ? { average: { title: "Mileage per assigned athlete", values: [{ key: "average", label: "Completed per assigned athlete", color: "cadence-completed" }], unit: ` ${unit}` } }
      : { duration: { title: "Training duration", values: [{ key: "duration", label: "Completed duration", color: "bg-sky-700" }], unit: " min" } }),
  };
  const points = Array.from({ length: weeks }, (_, index) => {
    const start = moveDay(monday, (index - weeks + 1) * 7);
    const end = moveDay(start, 6);
    const weekly = entries.filter((entry) => getDay(entry) >= start && getDay(entry) <= end);
    const stats = summaries(weekly);
    return { id: start, title: `Week of ${formatDate(start)}`,
      label: new Date(start).toLocaleDateString([], { month: "numeric", day: "numeric", timeZone: "UTC" }),
      planned: distanceValue(stats.planned, unit), actual: distanceValue(stats.actual, unit),
      completion: stats.scheduled ? stats.completed / stats.scheduled * 100 : null,
      effort: stats.averageRpe, average: stats.averageKm == null ? null : distanceValue(stats.averageKm, unit), duration: stats.seconds / 60 };
  });
  const selected = metrics[metric];
  return <Panel title={coach ? "Team training analytics" : "Training trends"}
    subtitle="Weeks start on Monday. The current week is in progress."
    aside={<div className="flex min-w-0 max-w-full flex-wrap gap-2">
      <select aria-label="Trend metric" className={buttonClass} value={metric} onChange={(event) => setMetric(event.target.value)}>
        {Object.entries(metrics).map(([key, value]) => <option key={key} value={key}>{value.title}</option>)}
      </select>
      <select aria-label="Number of weeks" className={buttonClass} value={weeks} onChange={(event) => setWeeks(Number(event.target.value))}>
        {[4, 8, 12].map((value) => <option key={value} value={value}>{value} weeks</option>)}
      </select>
    </div>}>
    <Bars key={metric} data={points} series={selected.values} unit={selected.unit} ceiling={selected.ceiling}
      description="Select or hover over a week to see its values." />
  </Panel>;
}
