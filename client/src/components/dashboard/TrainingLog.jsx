import { Link } from "react-router-dom";
import { formatDate, label, formatElapsedTime } from "../../training";
import { Empty, linkClass } from "./DashboardUI";
import { distance, fullName, pace, submissionDate, trainingLink, workoutLink } from "./metrics";

export default function TrainingLog({ entries, unit, coach = false, openAthlete }) {
  if (!entries.length) return <Empty>No training submissions yet.</Empty>;
  return <div className="relay-log overflow-x-auto">
    <table className="w-full min-w-[42rem] text-left text-sm">
      <thead className="border-b border-slate-200 text-xs text-slate-600">
        <tr>{[coach ? "Athlete / Workout" : "Date / Workout", "Distance", "Duration", "Pace", "RPE", "Status", "Notes"].map((name) =>
          <th key={name} scope="col" className="p-2 font-semibold">{name}</th>)}</tr>
      </thead>
      <tbody>{entries.map((entry) => <tr key={entry._id} className="border-b border-slate-100 align-top">
        <td className="p-2">
          {coach && openAthlete && (entry.athleteId ? <button type="button" className={linkClass}
            onClick={() => openAthlete(entry.athleteId)}>{fullName(entry.athlete)}</button> : <p>{fullName(entry.athlete)}</p>)}
          <p className="text-xs text-slate-600">{coach && submissionDate(entry)
            ? `Submitted ${new Date(submissionDate(entry)).toLocaleDateString()}` : formatDate(entry.workout.scheduledDate)}</p>
          <Link className={linkClass} to={coach
            ? workoutLink(entry.workout, { review: "1", submission: entry._id })
            : trainingLink(entry, !entry.workout.archived)}>{entry.workout.title}</Link>
        </td>
        <td data-label="Distance" className="p-2">{distance(entry.actualDistanceKm, unit)}
          {coach && <p className="mt-1 text-xs text-slate-600">{distance(entry.workout.plannedDistanceKm, unit)} planned</p>}</td>
        <td data-label="Duration" className="p-2">{formatElapsedTime(entry.durationSeconds)}</td>
        <td data-label="Pace" className="whitespace-nowrap p-2">{pace(entry.actualDistanceKm, entry.durationSeconds, unit)}</td>
        <td data-label="RPE" className="p-2">{entry.rpe ?? "—"}</td>
        <td data-label="Status" className="p-2">{label(entry.status)}</td>
        <td data-label="Notes" className="max-w-56 whitespace-pre-wrap break-words p-2">{entry.notes || "—"}</td>
      </tr>)}</tbody>
    </table>
  </div>;
}

