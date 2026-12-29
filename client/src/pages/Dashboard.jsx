import { useState } from "react";
import { personalizedWorkout } from "../training";
import { useOutletContext, useSearchParams } from "react-router-dom";
import { useResource } from "../api";
import { Feedback } from "../components/Workspace";
import { AthleteDashboard } from "../components/dashboard/AthleteDashboard";
import { CoachDashboard } from "../components/dashboard/CoachDashboard";
import { Calendar, Header, Skeleton, buttonClass } from "../components/dashboard/DashboardUI";
import { coachEntries, compareWorkouts, dashboardDates, dashboardPath, moveDay } from "../components/dashboard/metrics";

function DashboardCalendar({ data, dates, unit, role, teamId }) {
  const assistant = useOutletContext().assistant;
  const [monday, setMonday] = useState(dates.monday);
  const end = moveDay(monday, 6);
  const coach = role === "coach";
  const query = monday < dates.from || end > dates.through ? dashboardPath(role, monday, end, teamId) : null;
  const resource = useResource(query);
  const shown = query ? resource.data : data;
  const teams = data.teams.filter((team) => !teamId || team._id === teamId);
  const selected = teams.length === 1 ? teams[0]._id : "";
  const entries = shown ? coach ? coachEntries(shown) : shown.assignments.filter(entry => !teamId || entry.workout.team === teamId).map((entry) => ({ ...entry, workout: personalizedWorkout(entry), activeTeam: teamId }))
    .sort((a, b) => compareWorkouts(a.workout, b.workout)) : [];
  return <div className="space-y-2">
    <Feedback {...resource} />
    <Calendar entries={entries} monday={monday} setMonday={setMonday} today={dates.today}
      coach={coach} unit={unit} teams={teams} targets={shown?.targets.filter(t => !teamId || t.team === teamId)} status={!shown ? resource.error ? "Schedule unavailable" : "Loading…" : undefined}
      createLink={!assistant && coach && teams.length ? (day) =>
        `/planner?${new URLSearchParams({ date: day, create: "1", ...(selected && { team: selected }) })}` : undefined} />
  </div>;
}

export default function Dashboard() {
  const user = useOutletContext();
  const [params, setParams] = useSearchParams();
  const requested = params.get("team") || "";
  const setTeamId = team => setParams(team ? { team } : {});
  const storage = import.meta.env.MODE === "demo" ? sessionStorage : localStorage;
  const distanceKey = import.meta.env.MODE === "demo" ? "vt-demo-distance" : "velocity:distance";
  const [unit, setUnit] = useState(() => storage.getItem(distanceKey) === "km" ? "km" : "mi");
  const dates = dashboardDates();

  const coach = user.role === "coach";
  const resource = useResource(dashboardPath(user.role, dates.from, dates.through, requested));
  const teamId = coach || resource.data?.teams.some(team => team._id === requested) ? requested : "";
  const data = !coach && teamId ? {
    teams: resource.data.teams.filter(t => t._id === teamId),
    assignments: resource.data.assignments.filter(a => a.workout.team === teamId).map(a => ({ ...a, activeTeam: teamId })),
    targets: resource.data.targets.filter(t => t.team === teamId),
  } : resource.data;
  const knownTeams = (resource.data || resource.previousData)?.teams || [];
  const props = data && { data, dates, unit, calendar: <DashboardCalendar data={data} dates={dates} unit={unit} role={user.role} teamId={teamId} /> };

  return <div className="mx-auto max-w-screen-2xl space-y-5 px-4 py-6 text-slate-900 sm:px-6 lg:px-8">
    <Header user={user} dates={dates}>
      {knownTeams.length > 0 && <label className="flex min-w-0 max-w-full flex-col gap-1 text-xs font-semibold text-slate-700">
        Team<select className={buttonClass} value={teamId} disabled={!knownTeams.length} onChange={(event) => setTeamId(event.target.value)}>
          <option value="">All teams</option>
          {knownTeams.map((team) => <option key={team._id} value={team._id}>{team.name}</option>)}
        </select>
      </label>}
      <label className="flex min-w-0 max-w-full flex-col gap-1 text-xs font-semibold text-slate-700">
        Distance<select className={buttonClass} value={unit} onChange={(event) => {
          setUnit(event.target.value);
          storage.setItem(distanceKey, event.target.value);
        }}><option value="mi">Miles</option><option value="km">Kilometers</option></select>
      </label>
    </Header>
    {resource.loading && <Skeleton />}
    <Feedback error={resource.error} reload={resource.reload} />
    {resource.error && teamId && <button type="button" className={buttonClass} onClick={() => setTeamId("")}>Show all teams</button>}
    {props && (coach ? <CoachDashboard assistant={user.assistant} {...props} teamId={teamId} /> : <AthleteDashboard teamId={teamId} {...props} />)}
  </div>;
}
