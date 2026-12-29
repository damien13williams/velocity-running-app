import { PlanDetails } from "../planner/PlannerForms";
import TrainingLog from "./TrainingLog";
import { Link } from "react-router-dom";
import { formatDate, label, personalizedWorkout, sessionLabel } from "../../training";
import { Bars, Empty, Jump, Panel, Stat, Trends, WorkoutType, buttonClass, linkClass, primaryClass } from "./DashboardUI";
import { compareWorkouts, decimal, distance, distanceValue, duration, fullName, getDay, isActive, moveDay, pending, percent,
  showPercent, submitted, summaries, trainingLink, within } from "./metrics";

function MileageProgress({ entries, dates, unit, targets, teams }) {
  const weekly = summaries(within(entries, dates.monday, dates.sunday));
  const previous = summaries(within(entries, moveDay(dates.monday, -7), moveDay(dates.monday, -1)));
  const goal = percent(weekly.actual, weekly.planned);
  const difference = weekly.actual - previous.actual;
  const days = Array.from({ length: 7 }, (_, i) => {
    const id = moveDay(dates.monday, i);
    const stats = summaries(within(entries, id, id));
    return { id, label: new Date(id).toLocaleDateString([], { weekday: "short", timeZone: "UTC" }),
      planned: distanceValue(stats.planned, unit), actual: distanceValue(stats.actual, unit) };
  });
  return (
    <Panel title="Weekly mileage" subtitle="Completed distance against the plan for this week">
      <div className="mb-5 rounded-xl bg-slate-950 p-5 text-white sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div><p className="text-sm text-slate-300">Completed</p>
            <p className="text-4xl font-bold tracking-tight text-emerald-300">{distance(weekly.actual, unit)}</p>
          </div>
          <p className="text-sm text-slate-200">{weekly.planned > 0 ? `${distance(weekly.planned, unit)} planned` : "No mileage scheduled"}</p>
        </div>
        {goal !== null && <>
          <div role="progressbar" aria-label="Weekly mileage goal" aria-valuenow={Math.min(100, goal)} aria-valuetext={showPercent(goal)}
            className="mt-4 h-2 overflow-hidden rounded-full bg-slate-700">
            <div className="h-full rounded-full bg-emerald-400" style={{ width: `${Math.min(goal, 100)}%` }} />
          </div>
          <p className="mt-3 text-sm text-slate-200">{showPercent(goal)} · {distance(Math.max(0, weekly.planned - weekly.actual), unit)} remaining
            {weekly.actual > weekly.planned && ` · ${distance(weekly.actual - weekly.planned, unit)} above plan`}</p>
        </>}
        <p className="mt-2 text-sm text-slate-300">Last week {distance(previous.actual, unit)}
          {difference !== 0 && ` · ${distance(Math.abs(difference), unit)} ${difference > 0 ? "more" : "less"} so far this week`}</p>
      </div>
      {targets.length > 0 && <ul className="mb-5 divide-y divide-slate-100 rounded-lg border border-slate-200 px-3 text-sm">
        {targets.map((target) => {
          const byTeam = summaries(within(entries, dates.monday, dates.sunday).filter((entry) => entry.workout.team === target.team));
          const difference = byTeam.planned - target.distanceKm;
          return <li key={target._id} className="py-2">
            <p className="font-semibold">{teams.find((team) => team._id === target.team)?.name || "Team"} target · {distance(target.distanceKm, unit)}</p>
            <p className="text-slate-600">{distance(byTeam.planned, unit)} scheduled · {distance(byTeam.actual, unit)} completed
              {Math.abs(difference) >= 0.001 && ` · ${distance(Math.abs(difference), unit)} ${difference < 0 ? "below" : "above"} target`}</p>
          </li>;
        })}
      </ul>}
      <Bars data={days} unit={` ${unit}`} series={[
        { key: "planned", label: "Planned", color: "bg-slate-800" },
        { key: "actual", label: "Completed", color: "cadence-completed" },
      ]} description="Daily mileage. Select a day for the breakdown." />
    </Panel>
  );
}

export function AthleteDashboard({ data, dates, unit, calendar, teamId }) {
  const plan = teamId ? `/training?team=${teamId}` : "/training";
  const { teams } = data;
  const entries = data.assignments.map((entry) => ({ ...entry, workout: personalizedWorkout(entry) }))
    .sort((a, b) => compareWorkouts(a.workout, b.workout));
  const todays = within(entries, dates.today, dates.today).filter(isActive);
  const weekly = summaries(within(entries, dates.monday, dates.sunday));
  const upcoming = entries.find((entry) => getDay(entry) > dates.today && pending(entry));
  const race = entries.find((entry) => isActive(entry) && getDay(entry) >= dates.today && entry.workout.type === "race");
  const overdue = entries.filter((entry) => pending(entry) && getDay(entry) < dates.today);
  const history = entries.filter(submitted).toSorted((a, b) => getDay(b).localeCompare(getDay(a))).slice(0, 8);
  const log = todays.find(pending) || overdue.at(-1);
  return <>
    <div className="grid items-start gap-4 xl:grid-cols-[1.25fr_1fr]">
      <MileageProgress entries={entries} dates={dates} unit={unit} teams={teams}
        targets={(data.targets || []).filter((target) => target.week.slice(0, 10) === dates.monday)} />
      <Panel className="relay-today order-first" title="Today's training" subtitle={formatDate(dates.today)}>
        {todays.length === 0 && <Empty>No workouts scheduled today.</Empty>}
        <div className="space-y-3">{todays.map((entry) => {
          const team = teams.find((item) => item._id === entry.workout.team);
          return <article key={entry._id} className="rounded-lg border border-slate-200 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold">{entry.workout.title}</h3><WorkoutType type={entry.workout.type} />
            </div>
            <p className="mt-2 text-sm text-slate-600">{[team?.name, team?.coach && fullName(team.coach),
              entry.workout.plannedDistanceKm != null && `${distance(entry.workout.plannedDistanceKm, unit)} planned`,
              label(entry.status)].filter(Boolean).join(" · ")}</p>
            {entry.workout.description && <p className="mt-3 whitespace-pre-wrap break-words text-sm">{entry.workout.description}</p>}
            <div className="mt-2"><PlanDetails workout={entry.workout} /></div>
            <div className="mt-3 flex flex-wrap gap-3 text-sm">
              <Link className={linkClass} to={trainingLink(entry)}>View workout</Link>
              <Link className={linkClass} to={trainingLink(entry, true)}>{submitted(entry) ? "Edit submission" : "Log workout"}</Link>
            </div>
          </article>;
        })}</div>
        <div className="mt-4 space-y-2 text-sm text-slate-700">
          {overdue.length > 0 && <Link to={trainingLink(overdue.at(-1), true)} className={`block ${linkClass}`}>{overdue.length} past-due {overdue.length === 1 ? "workout" : "workouts"} awaiting a log</Link>}
          {upcoming && <p>Next workout <Link className={linkClass} to={trainingLink(upcoming)}>{upcoming.workout.title}</Link> · {formatDate(upcoming.workout.scheduledDate)}
            {sessionLabel(upcoming.workout) && ` · ${sessionLabel(upcoming.workout)}`}
            {upcoming.workout.plannedDistanceKm != null && ` · ${distance(upcoming.workout.plannedDistanceKm, unit)} planned`}</p>}
          {race && <p>Next race <Link className={linkClass} to={trainingLink(race)}>{race.workout.title}</Link> · {formatDate(race.workout.scheduledDate)}</p>}
        </div>
      </Panel>
    </div>
    <nav aria-label="Athlete shortcuts" className="flex flex-wrap gap-2">
      <Link className={primaryClass} to={log ? trainingLink(log, true) : plan}>Log training</Link>
      <Jump target="schedule">View schedule</Jump>
      <Link className={buttonClass} to={plan}>Assigned workouts</Link>
      <Jump target="training-log">Training history</Jump>
      {import.meta.env.MODE !== "demo" && <Link className={buttonClass} to="/workspaces">Accept invitation</Link>}
    </nav>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
      <Stat title="Completed workouts" value={`${weekly.completed} / ${weekly.scheduled}`} caption="This week, excluding rest days" />
      <Stat title="Weekly duration" value={duration(weekly.seconds)} />
      <Stat title="Weekly average RPE" value={decimal(weekly.averageRpe)} caption="Completed workouts with a rating" />
      <Stat title="Month to date" value={distance(summaries(within(entries, dates.month, dates.today)).actual, unit)} />
      <Stat title="Year to date" value={distance(summaries(within(entries, dates.year, dates.today)).actual, unit)} />
    </div>
    {calendar}
    <Trends entries={entries} monday={dates.monday} unit={unit} />
    <Panel title="Recent training log" id="training-log" aside={<Link className={linkClass} to={plan}>All training</Link>}>
      <TrainingLog entries={history} unit={unit} />
    </Panel>
    <Panel title="Teams & training groups" aside={<Link className={linkClass} to="/teams">View teams</Link>}>
      {teams.length === 0 && <Empty>Join a team to receive assigned training.</Empty>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{teams.map((team) => {
        const next = entries.find((entry) => entry.workout.team === team._id && pending(entry) && getDay(entry) >= dates.today);
        return <article key={team._id} className="rounded-lg border border-slate-200 p-3">
          <Link className={linkClass} to={`/teams?team=${team._id}`}>{team.name}</Link>
          <p className="mt-1 text-sm text-slate-600">{team.coach ? fullName(team.coach) : "Coach unavailable"} · {team.memberCount} athletes</p>
          {team.group && <p className="mt-1 text-sm font-semibold">{team.group}</p>}
          {next && <Link className={`mt-2 block text-sm ${linkClass}`} to={trainingLink(next)}>{next.workout.title} · {formatDate(next.workout.scheduledDate)}</Link>}
        </article>;
      })}</div>
    </Panel>
  </>;
}
