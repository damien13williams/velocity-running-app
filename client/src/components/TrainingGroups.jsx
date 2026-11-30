import { useState } from "react";
import { api } from "../api";
import { Feedback } from "./Workspace";

const control = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900";

export default function TrainingGroups({ team, reload }) {
  const [groups, setGroups] = useState(() => (team.trainingGroups || []).map((group) => ({ ...group, key: group._id })));
  const [revision, setRevision] = useState(team.updatedAt);
  const [feedback, setFeedback] = useState({});
  const [busy, setBusy] = useState(false);
  const roster = team.athletes.filter((athlete) => athlete.role === "athlete");
  const eligible = new Set(roster.map((athlete) => athlete._id));

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setFeedback({});
    try {
      const result = await api(`/teams/${team._id}/training-groups`, { method: "PUT",
        body: { revision, groups: groups.map(({ _id, name, athletes }) => ({ _id, name, athletes: athletes.filter((id) => eligible.has(id)) })) } });
      setRevision(result.updatedAt);
      setGroups(result.trainingGroups.map((group) => ({ ...group, key: group._id })));
      setFeedback({ message: "Training groups saved." });
    } catch (error) {
      setFeedback({ error: error.message });
    } finally {
      setBusy(false);
    }
  }

  return <details className="rounded-xl border border-slate-200 bg-white p-5">
    <summary className="cursor-pointer text-lg font-bold">Training groups ({groups.length})</summary>
    <form onSubmit={save} className="mt-4">
      <fieldset disabled={busy} className="space-y-4">
        <div className="space-y-2">{groups.map((group) => <div key={group.key} className="flex flex-wrap items-center gap-2">
          <input aria-label="Group name" value={group.name} required maxLength={60} placeholder="Group name"
            className={control} onChange={(event) => setGroups(groups.map((item) => item.key === group.key ? { ...item, name: event.target.value } : item))} />
          <button type="button" className="text-sm font-semibold text-rose-800 hover:underline" onClick={() => setGroups(groups.filter((item) => item.key !== group.key))}>Remove group</button>
        </div>)}</div>
        <button type="button" disabled={groups.length >= 50} className={control}
          onClick={() => setGroups([...groups, { key: crypto.randomUUID(), name: "", athletes: [] }])}>Add group</button>
        {groups.length > 0 && roster.length > 0 && <div className="space-y-2">
          <h3 className="font-semibold">Roster assignments</h3>
          {roster.map((athlete) => <label key={athlete._id} className="flex flex-wrap items-center justify-between gap-2 rounded bg-slate-50 p-2 text-sm">
            <span>{athlete.firstName} {athlete.lastName}</span>
            <select className={control} value={groups.find((group) => group.athletes.includes(athlete._id))?.key || ""}
              onChange={(event) => setGroups(groups.map((group) => ({ ...group, athletes: group.key === event.target.value
                ? [...new Set([...group.athletes, athlete._id])] : group.athletes.filter((id) => id !== athlete._id) })))}>
              <option value="">Ungrouped</option>
              {groups.map((group) => <option key={group.key} value={group.key}>{group.name || "Untitled group"}</option>)}
            </select>
          </label>)}
        </div>}
        <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-bold text-white">{busy ? "Saving…" : "Save groups"}</button>
      </fieldset>
      <Feedback error={feedback.error} reload={reload} />
      {feedback.message && <p role="status" className="mt-3 text-sm text-emerald-800">{feedback.message}</p>}
    </form>
  </details>;
}
