import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { formatDate, sessionLabel } from "../../training";
import TrainingLog from "./TrainingLog";
import { Bars, Empty, Jump, Panel, Stat, Trends, WorkoutType, buttonClass, linkClass, primaryClass } from "./DashboardUI";
import { mileageLabels, assignedGroups, coachEntries, decimal, distance, distanceValue, fullName, getDay, groupEntries, isActive,
  moveDay, pending, percent, showPercent, submissionDate, submitted, summaries, within, workoutLink } from "./metrics";

const time = (entry) => Date.parse(submissionDate(entry)) || 0;
const recent = (entries) => entries.filter(submitted).toSorted((a, b) => time(b) - time(a));

function roster(teams) {
  const people = new Map();
  for (const team of teams) {
    for (const athlete of team.athletes.filter((person) => person.role === "athlete")) {
      const person = people.get(athlete._id) || { ...athlete, groups: [], teams: [], memberships: [] };
      person.teams.push(team.name);
      person.memberships.push(team);
      const group = team.trainingGroups?.find(({ athletes }) => athletes.includes(athlete._id));
      if (group) person.groups.push({ id: group._id, name: `${team.name} · ${group.name}` });
      people.set(athlete._id, person);
    }
  }
  return [...people.values()];
}

function Attention({ entries, dates, unit }) {
  const items = [];
  for (const entry of entries) {
    const day = getDay(entry);
    const planned = entry.workout.plannedDistanceKm;
    const actual = entry.actualDistanceKm;
    const flags = [];
    if (pending(entry) && day < dates.today) flags.push("Past-due submission");
    if (day >= moveDay(dates.today, -14) && day <= dates.today && isActive(entry) && submitted(entry)) {
      if (["missed", "skipped"].includes(entry.status)) flags.push(entry.status === "missed" ? "Marked missed" : "Marked skipped");
      if (entry.rpe >= 9) flags.push(`RPE ${entry.rpe}/10`);
      if (entry.status === "completed" && planned > 0 && actual != null && Math.abs(actual - planned) / planned >= 0.25) {
        flags.push(`${distance(actual, unit)} logged / ${distance(planned, unit)} planned`);
      }
    }
    if (flags.length) items.push({ entry, flags });
  }
  items.sort((a, b) => Number(pending(b.entry)) - Number(pending(a.entry)) || getDay(b.entry).localeCompare(getDay(a.entry)));
  return <Panel title="Action center" subtitle="Late logs and training flagged in the past 14 days"
    aside={<Jump target="feedback" className={linkClass}>Recent feedback</Jump>}>
    {!items.length && <Empty>No training follow-ups in this view.</Empty>}
    {items.length > 0 && <ul className="divide-y divide-slate-100">{items.slice(0, 8).map(({ entry, flags }) =>
      <li key={entry._id} className="py-2.5">
        <Link to={workoutLink(entry.workout, { review: "1", submission: entry._id })} className={linkClass}>
          {fullName(entry.athlete)} · {entry.workout.title}
        </Link>
        <p className="mt-1 text-xs text-slate-600">{formatDate(entry.workout.scheduledDate)} · {flags.join(" · ")}</p>
      </li>)}</ul>}
    {items.length > 8 && <p className="mt-2 text-xs text-slate-600">Showing 8 of {items.length}. Check the roster for outstanding counts.</p>}
  </Panel>;
}

function TeamToday({ assistant, sessions, teams, unit, today, teamId }) {
  const upcoming = groupEntries(sessions.filter((entry) => isActive(entry) && getDay(entry) >= today && entry.workout.type === "race"));
  const todaySessions = groupEntries(within(sessions, today, today).filter(isActive));
  const next = groupEntries(sessions.filter((entry) => isActive(entry) && getDay(entry) > today)).at(0);
  const byId = new Map(teams.map((team) => [team._id, team]));
  return <Panel title="Today's team training" subtitle={formatDate(today)}
    aside={!assistant && <Link className={buttonClass} to={`/planner?${new URLSearchParams({ date: today, create: "1", ...(teamId && { team: teamId }) })}`}>Create workout</Link>}>
    {!todaySessions.length && <Empty>No assigned team workouts today.</Empty>}
    <div className="space-y-3">{todaySessions.map(({ workout, entries }) => {
      const stats = summaries(entries);
      return <article key={workout._id} className="rounded-lg border border-slate-200 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold">{workout.title}</h3><WorkoutType type={workout.type} /></div>
        <p className="mt-1 text-sm text-slate-600">{[byId.get(workout.team)?.name, ...assignedGroups(byId.get(workout.team), entries), sessionLabel(workout)].filter(Boolean).join(" · ")}
          {` · ${distance(stats.planned, unit)} scheduled total`}</p>
        <p className="mt-2 text-sm">{entries.length} assigned · {entries.filter((entry) => entry.status === "completed").length} completed · {entries.filter(pending).length} outstanding
          {stats.scheduled > 0 && ` · ${showPercent(percent(stats.completed, stats.scheduled))}`}</p>
        <Link className={`mt-2 inline-block text-sm ${linkClass}`} to={workoutLink(workout, { review: "1" })}>View assigned athletes</Link>
      </article>;
    })}</div>
    {next && <p className="mt-4 text-sm">Next team workout <Link className={linkClass} to={workoutLink(next.workout)}>{next.workout.title}</Link> · {formatDate(next.workout.scheduledDate)}</p>}
    {!!upcoming.length && <div className="mt-4 border-t border-slate-100 pt-3">
      <h3 className="text-sm font-bold">Upcoming races</h3>
      {upcoming.slice(0, 3).map(({ workout }) => <p key={workout._id} className="mt-1 text-sm">
        <Link className={linkClass} to={workoutLink(workout)}>{workout.title}</Link> · {formatDate(workout.scheduledDate)}
      </p>)}
    </div>}
  </Panel>;
}

function Monitoring({ people, entries, period, unit, openAthlete, today, label }) {
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("");
  const [sort, setSort] = useState("name");
  const groups = new Map(people.flatMap((person) => person.groups.map(({ id, name }) => [id, name])));
  const rows = people.map((person) => {
    const weekly = summaries(period.filter((entry) => entry.athleteId === person._id));
    const personal = entries.filter((entry) => entry.athleteId === person._id);
    return { person, name: fullName(person), weekly, last: recent(personal)[0],
      overdue: personal.filter((entry) => pending(entry) && getDay(entry) < today).length };
  }).filter(({ name, person }) => name.toLowerCase().includes(query.trim().toLowerCase()) &&
    (!group || person.groups.some(({ id }) => id === group) || (group === "none" && !person.groups.length)))
    .sort((a, b) => (sort === "overdue" ? b.overdue - a.overdue : sort === "mileage" ? b.weekly.actual - a.weekly.actual : 0)
      || a.name.localeCompare(b.name));

  return <Panel title="Athlete monitoring" subtitle={`${label} · Current roster`} id="roster"
    aside={<div className="flex min-w-0 max-w-full flex-wrap gap-2">
      <input className={buttonClass} type="search" aria-label="Search athletes" placeholder="Search athletes" value={query} onChange={(event) => setQuery(event.target.value)} />
      <select aria-label="Training group" className={buttonClass} value={group} onChange={(event) => setGroup(event.target.value)}>
        <option value="">All groups</option><option value="none">Ungrouped</option>
        {[...groups].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
      <select aria-label="Sort athletes" className={buttonClass} value={sort} onChange={(event) => setSort(event.target.value)}>
        <option value="name">Name</option><option value="mileage">Mileage</option><option value="overdue">Past due</option>
      </select>
    </div>}>
    {!rows.length ? <Empty>{people.length ? "No athletes match these filters." : "No athletes on this roster yet."}</Empty> :
      <div className="overflow-x-auto" role="region" aria-label="Scrollable athlete statistics" tabIndex={0}><table className="w-full min-w-[53rem] text-left text-sm">
        <thead className="border-b border-slate-200 text-xs text-slate-600"><tr>
          {["Athlete", "Training group", "Planned", "Completed", "% of mileage", "Workouts", "Avg. RPE", "Last submission", "Past due"].map((heading) =>
            <th key={heading} scope="col" className="p-2 font-semibold">{heading}</th>)}
        </tr></thead>
        <tbody>{rows.map(({ person, name, weekly, last, overdue }) => <tr key={person._id} className="border-b border-slate-100">
          <td className="p-2"><button type="button" className={linkClass} onClick={() => openAthlete(person._id)}>{name}</button>
            {person.memberships.map(team => <Link key={team._id} className="block py-1 text-xs font-semibold text-emerald-800 hover:underline"
              to={`/teams/${team._id}/athletes/${person._id}`}>{team.name} · Profile →</Link>)}</td>
          <td className="p-2">{person.groups.map(({ name }) => name).join(", ") || "—"}</td>
          <td className="p-2">{distance(weekly.planned, unit)}</td><td className="p-2">{distance(weekly.actual, unit)}</td>
          <td className="p-2">{showPercent(percent(weekly.actual, weekly.planned))}</td>
          <td className="p-2">{weekly.completed} / {weekly.scheduled}</td><td className="p-2">{decimal(weekly.averageRpe)}</td>
          <td className="p-2">{last && time(last) ? new Date(time(last)).toLocaleDateString() : "—"}</td>
          <td className={`p-2 ${overdue ? "font-semibold text-amber-900" : ""}`}>{overdue}</td>
        </tr>)}</tbody>
      </table></div>}
  </Panel>;
}

function Distribution({ people, teams, period, unit }) {
  const [grouped, setGrouped] = useState(false);
  const eligible = period.filter((entry) => entry.workout.type !== "rest" && (isActive(entry) || submitted(entry)));
  const groupBars = teams.flatMap((team) => (team.trainingGroups || []).map((group) => {
    const entries = eligible.filter((entry) => entry.workout.team === team._id && group.athletes.includes(entry.athleteId));
    const count = new Set(entries.map((entry) => entry.athleteId)).size;
    return { id: group._id, label: group.name, title: `${team.name} · ${group.name} · ${count} assigned`,
      value: count ? distanceValue(summaries(entries).actual / count, unit) : null };
  }));
  const labels = mileageLabels(people);
  const individualBars = people.map((person) => {
    const entries = eligible.filter((entry) => entry.athleteId === person._id);
    return { id: person._id, title: fullName(person), label: labels.get(person._id),
      value: entries.length ? distanceValue(summaries(entries).actual, unit) : null };
  }).filter((item) => item.value !== null).sort((a, b) => b.value - a.value);
  const [page, setPage] = useState(0);
  const data = grouped ? groupBars : individualBars;
  return <Panel title="Mileage distribution"
    aside={groupBars.length > 0 && <select className={buttonClass} aria-label="Distribution breakdown"
      value={grouped ? "group" : "athlete"} onChange={(event) => { setGrouped(event.target.value === "group"); setPage(0); }}>
      <option value="athlete">By athlete</option><option value="group">By group</option></select>}>
    {data.length ? <Bars wrapLabels={!grouped} data={data.slice(page * 10, (page + 1) * 10)}
      series={[{ key: "value", label: grouped ? "Completed per assigned athlete" : "Completed mileage", color: "cadence-completed" }]}
      unit={` ${unit}`} description="Select or hover over a bar to see the breakdown." /> : <Empty>No workouts assigned in this period.</Empty>}
    {data.length > 10 && <div className="mt-3 flex gap-2">
      <button type="button" className={buttonClass} disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button>
      <button type="button" className={buttonClass} disabled={(page + 1) * 10 >= data.length} onClick={() => setPage(page + 1)}>Next</button>
    </div>}
  </Panel>;
}

export function CoachDashboard({ assistant, data, dates, unit, calendar, teamId }) {
  const [weeks, setWeeks] = useState(1);
  const [athleteId, setAthleteId] = useState("");
  const entries = coachEntries(data);
  const teams = data.teams.filter((team) => !teamId || team._id === teamId);
  const selectedTeam = teams.length === 1 ? teams[0] : null;
  const selected = selectedTeam?._id;
  const people = roster(teams);
  const activeAthlete = people.find((person) => person._id === athleteId);
  const openAthlete = setAthleteId;
  const period = within(entries, moveDay(dates.monday, (1 - weeks) * 7), dates.sunday);
  const stats = summaries(period);
  const currentRoster = new Set(people.map((person) => person._id));
  const activeCount = new Set(period.filter((entry) => currentRoster.has(entry.athleteId) && entry.workout.type !== "rest" &&
    (isActive(entry) || submitted(entry))).map((entry) => entry.athleteId)).size;
  const overdue = entries.filter((entry) => pending(entry) && getDay(entry) < dates.today);
  const range = weeks === 1 ? "This week" : `Last ${weeks} weeks, including this week`;
  return <>
    <nav aria-label="Coach shortcuts" className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
      {!assistant && <>
      <Link to={`/planner${selected ? `?team=${selected}` : ""}`} className={primaryClass}>Open planner →</Link>
      <Link to={`/planner?${new URLSearchParams({ templates: "1", ...(selected && { team: selected }) })}`} className={buttonClass}>Workout templates</Link></>}
      <Jump target="feedback">Review submissions</Jump>
      <Jump target="schedule">Training calendar</Jump>
    </nav>
    {!teams.length && <Empty>Create a team to start assigning training and tracking submissions.</Empty>}
    <section aria-label="Team statistics" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">Team performance</h2>
        <select className={buttonClass} aria-label="Team statistics period" value={weeks} onChange={(event) => setWeeks(Number(event.target.value))}>
          <option value={1}>This week</option><option value={4}>Last 4 weeks</option><option value={8}>Last 8 weeks</option><option value={12}>Last 12 weeks</option>
        </select>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat title="Scheduled distance" value={distance(stats.planned, unit)} caption={range} />
        <Stat featured title="Total team mileage" value={distance(stats.actual, unit)} caption={range} />
        <Stat title="Team completion" value={showPercent(percent(stats.completed, stats.scheduled))} caption="Excludes rest days" />
        <Stat title="Average athlete mileage" value={distance(stats.averageKm, unit)} caption="Per athlete with assigned training in this period" />
      </div>
      <details>
        <summary className="text-sm font-semibold text-emerald-800">Roster &amp; follow-ups · {activeCount} active · {overdue.length} overdue</summary>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <Stat title="Teams managed" value={teams.length} caption="In this view" />
          <Stat title="Athletes coached" value={people.length} caption="Unique current roster members" />
          <Stat title="Active athletes" value={activeCount} caption={`With training assigned · ${range}`} />
          <Stat title="Workouts completed" value={`${stats.completed} / ${stats.scheduled}`} caption={`Completed / assigned · ${range}`} />
          <Stat title="Submission follow-ups" value={overdue.length} caption="Past-due assignments in loaded history" />
        </div>
      </details>
    </section>
    <div className="grid items-start gap-4 xl:grid-cols-2">
      <Trends entries={entries} monday={dates.monday} unit={unit} coach />
      <Distribution key={weeks} people={people} teams={teams} period={period} unit={unit} />
    </div>
    {calendar}
    <div className="grid items-start gap-4 xl:grid-cols-2">
      <Attention entries={entries} dates={dates} unit={unit} />
      <TeamToday assistant={assistant} sessions={entries} teams={teams} unit={unit} today={dates.today} teamId={selected} />
    </div>
    <Panel title="Weekly mileage targets" subtitle="Coach-set targets for the current week"
      aside={!assistant && <Link className={linkClass} to={`/planner${selected ? `?team=${selected}` : ""}`}>Open planner</Link>}>
      {!(data.targets || []).some((target) => target.week.slice(0, 10) === dates.monday) &&
        <Empty>No coach-defined targets for this week.</Empty>}
      <ul className="divide-y divide-slate-100">{(data.targets || []).filter((target) => target.week.slice(0, 10) === dates.monday)
        .map((target) => {
          const athlete = people.find((person) => person._id === target.athlete);
          if (!athlete) return null;
          const weekStats = summaries(within(entries, dates.monday, dates.sunday)
            .filter((entry) => entry.athleteId === target.athlete && entry.workout.team === target.team));
          const difference = weekStats.planned - target.distanceKm;
          return <li key={target._id} className="py-2 text-sm">
            <button type="button" className={linkClass} onClick={() => openAthlete(athlete._id)}>{fullName(athlete)}</button>
            <span className="text-slate-700"> · {teams.find((team) => team._id === target.team)?.name} · {distance(target.distanceKm, unit)} target
              · {distance(weekStats.planned, unit)} scheduled · {distance(weekStats.actual, unit)} completed
              {difference !== 0 && ` · ${distance(Math.abs(difference), unit)} ${difference < 0 ? "below" : "above"} target`}</span>
          </li>;
        })}</ul>
    </Panel>
    <Monitoring people={people} entries={entries} period={period} unit={unit} label={range} today={dates.today} openAthlete={openAthlete} />
    {activeAthlete && <AthleteDetail key={athleteId} athlete={activeAthlete}
      entries={entries.filter((entry) => entry.athleteId === athleteId)}
      dates={dates} unit={unit} close={() => setAthleteId("")} />}
    <Panel title="Recent athlete feedback" subtitle="Latest submissions from teams in this view" id="feedback">
      <TrainingLog coach entries={recent(entries).slice(0, 10).map((entry) => currentRoster.has(entry.athleteId) ? entry : { ...entry, athleteId: null })} unit={unit} openAthlete={openAthlete} />
    </Panel>
  </>;
}

function AthleteDetail({ athlete, entries, dates, unit, close }) {
  const dialog = useRef(null);
  return <dialog ref={(element) => {
    dialog.current = element;
    if (element && !element.open) element.showModal();
  }} onClose={close} aria-labelledby="athlete-detail-title" className="m-auto max-h-[90dvh] w-[min(94vw,62rem)] overflow-auto rounded-xl bg-slate-100 p-4 text-slate-950 shadow-xl backdrop:bg-slate-950/60">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
      <h2 id="athlete-detail-title" className="text-xl font-bold">{fullName(athlete)}</h2>
      <button type="button" className={buttonClass} onClick={() => dialog.current?.close()}>Close</button>
    </div>
    <div className="space-y-4">
      <Trends entries={entries} monday={dates.monday} unit={unit} />
      <Panel title="Training history">
        <TrainingLog entries={recent(entries)} unit={unit} coach />
      </Panel>
    </div>
  </dialog>;
}
