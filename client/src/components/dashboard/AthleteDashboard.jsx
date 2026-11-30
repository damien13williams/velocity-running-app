import TrainingLog from "./TrainingLog";
import { Link } from "react-router-dom";
import { formatDate, label } from "../../training";
import { Bars, Empty, Panel, Stat, Trends, WorkoutType, buttonClass, linkClass, primaryClass } from "./DashboardUI";
import { decimal, distance, distanceValue, duration, fullName, getDay, isActive, moveDay, pending, percent,
  showPercent, submitted, summaries, trainingLink, within } from "./metrics";

function MileageProgress({ entries, dates, unit }) {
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
          <p className="text-sm text-slate-200">{weekly.planned > 0 ? `${distance(weekly.planned, unit)} planned` : "No mileage target set"}</p>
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
      <Bars data={days} unit={` ${unit}`} series={[
        { key: "planned", label: "Planned", color: "bg-slate-400" },
        { key: "actual", label: "Completed", color: "bg-emerald-600" },
      ]} description="Daily mileage. Select a day for the breakdown." />
    </Panel>
  );
}

export function AthleteDashboard({ data, dates, unit, calendar }) {
  const { teams, assignments: entries } = data;
  const todays = within(entries, dates.today, dates.today).filter(isActive);
  const weekly = summaries(within(entries, dates.monday, dates.sunday));
  const upcoming = entries.find((entry) => getDay(entry) > dates.today && pending(entry));
  const race = entries.find((entry) => isActive(entry) && getDay(entry) >= dates.today && entry.workout.type === "race");
  const overdue = entries.filter((entry) => pending(entry) && getDay(entry) < dates.today);
  const history = entries.filter(submitted).toSorted((a, b) => getDay(b).localeCompare(getDay(a))).slice(0, 8);
  const log = todays.find(pending) || overdue.at(-1);
  return <>
    <nav aria-label="Athlete shortcuts" className="flex flex-wrap gap-2">
      <Link className={primaryClass} to={log ? trainingLink(log, true) : "/training"}>Log training</Link>
      <a className={buttonClass} href="#schedule">View schedule</a>
      <Link className={buttonClass} to="/training">Assigned workouts</Link>
      <a className={buttonClass} href="#training-log">Training history</a>
      <Link className={buttonClass} to="/teams">Join a team</Link>
    </nav>
    <div className="grid items-start gap-4 xl:grid-cols-[1.25fr_1fr]">
      <MileageProgress entries={entries} dates={dates} unit={unit} />
      <Panel title="Today's training" subtitle={formatDate(dates.today)}>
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
            <div className="mt-3 flex flex-wrap gap-3 text-sm">
              <Link className={linkClass} to={trainingLink(entry)}>View workout</Link>
              <Link className={linkClass} to={trainingLink(entry, true)}>{submitted(entry) ? "Edit submission" : "Log workout"}</Link>
            </div>
          </article>;
        })}</div>
        <div className="mt-4 space-y-2 text-sm text-slate-700">
          {overdue.length > 0 && <Link to={trainingLink(overdue.at(-1), true)} className={`block ${linkClass}`}>{overdue.length} past-due {overdue.length === 1 ? "workout" : "workouts"} awaiting a log</Link>}
          {upcoming && <p>Next workout <Link className={linkClass} to={trainingLink(upcoming)}>{upcoming.workout.title}</Link> · {formatDate(upcoming.workout.scheduledDate)}
            {upcoming.workout.plannedDistanceKm != null && ` · ${distance(upcoming.workout.plannedDistanceKm, unit)} planned`}</p>}
          {race && <p>Next race <Link className={linkClass} to={trainingLink(race)}>{race.workout.title}</Link> · {formatDate(race.workout.scheduledDate)}</p>}
        </div>
      </Panel>
    </div>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
      <Stat title="Completed workouts" value={`${weekly.completed} / ${weekly.scheduled}`} caption="This week, excluding rest days" />
      <Stat title="Weekly duration" value={duration(weekly.seconds)} />
      <Stat title="Weekly average RPE" value={decimal(weekly.averageRpe)} caption="Completed workouts with a rating" />
      <Stat title="Month to date" value={distance(summaries(within(entries, dates.month, dates.today)).actual, unit)} />
      <Stat title="Year to date" value={distance(summaries(within(entries, dates.year, dates.today)).actual, unit)} />
    </div>
    {calendar}
    <Trends entries={entries} monday={dates.monday} unit={unit} />
    <Panel title="Recent training log" id="training-log" aside={<Link className={linkClass} to="/training">All training</Link>}>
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
