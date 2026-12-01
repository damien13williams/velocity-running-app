import { useState } from "react";
import { personalizedWorkout } from "../training";
import { useOutletContext } from "react-router-dom";
import { useResource } from "../api";
import { Feedback } from "../components/Workspace";
import { AthleteDashboard } from "../components/dashboard/AthleteDashboard";
import { CoachDashboard } from "../components/dashboard/CoachDashboard";
import { Calendar, Header, Skeleton, buttonClass } from "../components/dashboard/DashboardUI";
import { coachEntries, compareWorkouts, dashboardDates, dashboardPath, moveDay } from "../components/dashboard/metrics";

function DashboardCalendar({ data, dates, unit, role, teamId }) {
  const [monday, setMonday] = useState(dates.monday);
  const end = moveDay(monday, 6);
  const query = monday < dates.from || end > dates.through ? dashboardPath(role, monday, end, teamId) : null;
  const resource = useResource(query);
  const shown = query ? resource.data : data;
  const coach = role === "coach";
  const teams = data.teams.filter((team) => !teamId || team._id === teamId);
  const selected = teams.length === 1 ? teams[0]._id : "";
  const entries = shown ? coach ? coachEntries(shown) : shown.assignments.map((entry) => ({ ...entry, workout: personalizedWorkout(entry) }))
    .sort((a, b) => compareWorkouts(a.workout, b.workout)) : [];
  return <div className="space-y-2">
    <Feedback {...resource} />
    <Calendar entries={entries} monday={monday} setMonday={setMonday} today={dates.today}
      coach={coach} unit={unit} teams={teams} targets={shown?.targets} status={!shown ? resource.error ? "Schedule unavailable" : "Loading…" : undefined}
      createLink={coach && teams.length ? (day) =>
        `/planner?${new URLSearchParams({ date: day, create: "1", ...(selected && { team: selected }) })}` : undefined} />
  </div>;
}

export default function Dashboard() {
  const user = useOutletContext();
  const [teamId, setTeamId] = useState("");
  const [unit, setUnit] = useState(() => localStorage.getItem("velocity:distance") === "km" ? "km" : "mi");
  const dates = dashboardDates();
  const resource = useResource(dashboardPath(user.role, dates.from, dates.through, teamId));
  const coach = user.role === "coach";
  const data = resource.data;
  const knownTeams = (data || resource.previousData)?.teams || [];
  const props = data && { data, dates, unit, calendar: <DashboardCalendar data={data} dates={dates} unit={unit} role={user.role} teamId={teamId} /> };

  return <div className="mx-auto max-w-screen-2xl space-y-5 px-4 py-6 text-slate-900 sm:px-6 lg:px-8">
    <Header user={user} dates={dates}>
      {coach && <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
        Team<select className={buttonClass} value={teamId} disabled={!knownTeams.length} onChange={(event) => setTeamId(event.target.value)}>
          <option value="">All teams</option>
          {knownTeams.map((team) => <option key={team._id} value={team._id}>{team.name}</option>)}
        </select>
      </label>}
      <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
        Distance<select className={buttonClass} value={unit} onChange={(event) => {
          setUnit(event.target.value);
          localStorage.setItem("velocity:distance", event.target.value);
        }}><option value="mi">Miles</option><option value="km">Kilometers</option></select>
      </label>
    </Header>
    {resource.loading && <Skeleton />}
    <Feedback error={resource.error} reload={resource.reload} />
    {resource.error && teamId && <button type="button" className={buttonClass} onClick={() => setTeamId("")}>Show all teams</button>}
    {props && (coach ? <CoachDashboard {...props} teamId={teamId} /> : <AthleteDashboard {...props} />)}
  </div>;
}
