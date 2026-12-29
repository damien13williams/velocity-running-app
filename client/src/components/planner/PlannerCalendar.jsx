import { useState } from "react";
import { formatDate, label, sessionLabel } from "../../training";
import { buttonClass, primaryClass, WorkoutType } from "../dashboard/DashboardUI";
import { distance, summaries } from "../dashboard/metrics";

const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export default function PlannerCalendar({ days, cursor, monthly, today, workouts, create, open, move, disabled }) {
  const [dragged, setDragged] = useState("");
  const [over, setOver] = useState("");
  const byDay = Map.groupBy(workouts, (workout) => workout.scheduledDate.slice(0, 10));
  const byId = new Map(workouts.map((workout) => [workout._id, workout]));

  return <section aria-label={monthly ? "Monthly planner calendar" : "Weekly planner calendar"}>
    <div aria-hidden className="mb-2 hidden grid-cols-7 gap-2 text-center text-xs font-bold uppercase tracking-wide text-slate-600 xl:grid">
      {weekdays.map((day) => <span key={day}>{day}</span>)}
    </div>
    <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-7">
      {days.map((day) => {
        const items = byDay.get(day) || [];
        const stats = summaries(items.flatMap((workout) => workout.visibleAssignments));
        const dim = monthly && !day.startsWith(cursor.slice(0, 7));
        return <div key={day} className={`min-w-0 scroll-mt-4 rounded-xl border p-2 ${monthly ? "xl:min-h-32" : "xl:min-h-48"}
          ${over === day || today === day ? "border-emerald-500 bg-emerald-50" : dim ? "border-slate-200 bg-slate-50" : "border-slate-200 bg-white"}`}
          onDragOver={(event) => {
            if (!dragged || disabled) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = "move";
            if (over !== day) setOver(day);
          }} onDrop={(event) => {
            event.preventDefault();
            const workout = byId.get(dragged);
            setOver("");
            setDragged("");
            if (workout && !disabled) move(workout, day);
          }}>
          <div className="mb-2 flex items-center justify-between gap-1">
            <time aria-current={today === day ? "date" : undefined} dateTime={day} className="text-sm font-bold">
              <span className="mr-1 text-xs xl:hidden">{weekdays[(new Date(day).getUTCDay() + 6) % 7]}</span>{Number(day.slice(-2))}
            </time>
            <button className={`${buttonClass} size-10 shrink-0 !p-0`} type="button" disabled={disabled}
              onClick={() => create(day)} aria-label={`Create workout for ${formatDate(day)}`}>+</button>
          </div>
          {stats.scheduled > 0 && <p className="mb-2 text-xs text-slate-600">{distance(stats.planned, "mi")} planned</p>}
          <div className="space-y-2">{items.map((workout) => {
            const { visibleAssignments: assignments } = workout;
            const total = summaries(assignments);
            const planned = assignments.length === 1 ? assignments[0].workout.plannedDistanceKm : workout.plannedDistanceKm;
            return <button key={workout._id} type="button"
              draggable={!disabled && !workout.archived && !workout.locked}
              onDragStart={(event) => {
                event.dataTransfer.setData("text/plain", workout._id);
                event.dataTransfer.effectAllowed = "move";
                setDragged(workout._id);
              }}
              onDragEnd={() => { setDragged(""); setOver(""); }}
              onClick={() => open(workout)} className="block w-full min-w-0 rounded-lg border border-l-4 border-slate-200 border-l-emerald-600 bg-white p-2 text-left hover:border-emerald-600">
              <span className="block break-words text-xs font-bold">{workout.title}</span>
              <span className="mt-1 block"><WorkoutType type={workout.type} /></span>
              <span className="mt-1 block break-words text-xs text-slate-600">
                {[sessionLabel(workout), planned != null && distance(planned, "mi")].filter(Boolean).join(" · ")}
              </span>
              <span className="mt-1 block break-words text-xs text-slate-600">
                {workout.archived ? "Cancelled" : assignments.length ? total.scheduled
                  ? `${total.completed}/${total.scheduled} completed` : `${assignments.length} assigned` : "Draft"}
              </span>
              {!monthly && !!workout.audience.length && <span className="mt-1 block break-words text-xs text-slate-600">{workout.audience.join(", ")}</span>}
            </button>;
          })}</div>
          {!items.length && <button className="w-full rounded-md border border-dashed border-slate-300 py-3 text-xs text-slate-600 hover:border-emerald-600 hover:bg-emerald-50"
            type="button" disabled={disabled} onClick={() => create(day)}>Add workout</button>}
        </div>;
      })}
    </div>
  </section>;
}

export function PlannerHeader({ monthly, cursor, days, today, change, go, create, busy }) {
  const title = monthly ? new Date(cursor).toLocaleDateString([], { month: "long", year: "numeric", timeZone: "UTC" })
    : `${formatDate(days[0])} – ${formatDate(days.at(-1))}`;
  return <div className="flex flex-wrap items-center justify-between gap-3">
    <h2 className="text-lg font-bold">{title}</h2>
    <div className="flex flex-wrap gap-2">
      {["week", "month"].map((view) => <button key={view} type="button" className={`${buttonClass} aria-pressed:bg-slate-950 aria-pressed:text-white`}
        aria-pressed={monthly === (view === "month")} onClick={() => change(view)}>{label(view)}</button>)}
      <button type="button" className={buttonClass} onClick={() => go(-1)}>Previous</button>
      <button type="button" className={buttonClass} onClick={() => go(0)}>Today</button>
      <button type="button" className={buttonClass} onClick={() => go(1)}>Next</button>
      <button type="button" className={primaryClass} disabled={busy} onClick={() => create(days.includes(today) ? today : cursor)}>Create workout</button>
    </div>
  </div>;
}
