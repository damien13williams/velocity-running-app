import { useRef, useState } from "react";
import { api, useResource } from "../api";
import { Feedback } from "./Workspace";

const demo = import.meta.env.MODE === "demo";
const card = "min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6";
const input = "mt-1 block w-full rounded-lg border border-slate-300 bg-white p-3 text-base font-normal";
const action = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold hover:bg-slate-50";
const fullName = person => person.firstName + " " + person.lastName;
const roles = { athlete: "Athlete", coach: "Coach", assistant: "Assistant (read only)", owner: "Workspace owner" };

function AddMember({ roster, change }) {
  const [role, setRole] = useState("athlete");
  const choices = demo ? roster.candidates.filter(person => person.role === (role === "athlete" ? "athlete" : "coach")) : [];
  function submit(event) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    if (demo) {
      const userId = values.get("userId");
      const person = choices.find(item => item._id === userId);
      if (!person) return;
      change({ action: "add", userId, role }, `Add ${fullName(person)} as ${roles[role]}?`, `${fullName(person)} added.`);
    } else {
      const email = values.get("email").trim();
      change({ action: "invite", email, role },
        `Invite ${email} as ${roles[role]}? Any previous invitation to this team will stop working.`,
        "Invitation created. Access starts after verification and acceptance.");
    }
  }
  return <form className={card} onSubmit={submit}>
    <h2 className="text-lg font-bold">{demo ? "Add a fictional member" : "Invite a member"}</h2>
    <p className="mt-1 text-sm text-slate-600">{demo ? "Simulation only. Changes stay in this browser until the demo resets." :
      "The recipient needs a verified account. Coaches can plan training. Assistants have read-only team access."}</p>
    <div className="mt-4 grid items-end gap-3 text-sm font-semibold md:grid-cols-[1fr_1.3fr_auto]">
      <label className="min-w-0">Team role
        <select className={input} value={role} onChange={event => setRole(event.target.value)}>
          {["athlete", "coach", "assistant"].map(key => <option key={key} value={key}>{roles[key]}</option>)}
        </select>
      </label>
      {demo ? <label className="min-w-0">Demo member
        <select key={role} name="userId" className={input} required>
          {!choices.length && <option value="">No candidates available</option>}
          {choices.map(item => <option value={item._id} key={item._id}>{fullName(item)}</option>)}
        </select>
      </label> : <label className="min-w-0">Email address<input name="email" className={input} type="email" autoComplete="off" required /></label>}
      <button disabled={demo && !choices.length} className="rounded-lg bg-slate-950 px-4 py-3 text-white hover:bg-slate-800">
        {demo ? "Add member" : "Create invitation"}
      </button>
    </div>
  </form>;
}

function Members({ roster, athletes = false, owner, change }) {
  const members = roster.members.filter(person => (person.role === "athlete") === athletes);
  return <section className={card}>
    <h2 className="mb-3 text-lg font-bold">{athletes ? "Athletes" : "Coaching staff"} · {members.length}</h2>
    {!members.length && <p>No active members in this group.</p>}
    <ul className="divide-y divide-slate-200">
      {members.map(person => {
        const userId = person._id;
        const head = userId === roster.headId;
        const protectedRole = userId === roster.ownerId || person.role === "owner";
        const name = fullName(person);
        const role = person.role === "assistant" ? "coach" : "assistant";
        return <li className="flex flex-wrap items-center justify-between gap-3 py-4" key={userId}>
          <div className="min-w-0">
            <p className="font-bold">{name}</p>
            <p className="text-sm text-slate-700">{protectedRole ? roles.owner : roles[person.role]}{head && " · Head coach"} · Active</p>
            {!demo && <p className="text-sm text-slate-600">{person.email}</p>}
          </div>
          {owner && protectedRole && !head && <button className={action}
            onClick={() => change({ action: "reclaim" },
              "Resume head coaching? The outgoing head stays a coach and their pending invitations expire. Remove their membership separately to end access.",
              "You are head coach again. The previous head remains a coach.")}>Resume head coaching</button>}
          {!head && !protectedRole && <div className="flex flex-wrap gap-2">
            {!athletes && <>
              <button className={action} onClick={() => change({ action: "role", userId, role },
                `Make ${name} a team ${role}? ${role === "coach" ? "They can edit training." : "Their access becomes read only."}`,
                `${name} is now a team ${role}.`)}>Make {role}</button>
              {owner && <button className={action} onClick={() => change({ action: "head", userId },
                `Make ${name} head coach? They will manage this roster. The previous head retains coaching access. Pending invitations from a departing non-owner head expire. Ownership and private notes stay with their current holders.`,
                `${name} is now head coach.`)}>Make head coach</button>}
            </>}
            <button className={action + " text-red-800"} onClick={() => change({ action: "remove", userId },
              `Remove ${name} from this team? Team access${athletes ? " and training group membership" : ""} will end. Their account and history will remain.`,
              `${name} removed from this team.`)}>Remove</button>
          </div>}
        </li>;
      })}
    </ul>
  </section>;
}

function Invitations({ invitations, change }) {
  return <section className={card}>
    <h2 className="text-lg font-bold">Pending invitations · {invitations.length}</h2>
    {!invitations.length && <p className="mt-2 text-sm text-slate-600">No invitations awaiting acceptance.</p>}
    <ul className="divide-y divide-slate-200">
      {invitations.map(({ _id, email, role }) => <li className="flex flex-wrap items-center justify-between gap-3 py-3" key={_id}>
        <div><strong>{email}</strong><p className="text-sm">{roles[role]} · Pending</p></div>
        <div className="flex flex-wrap gap-2">
          <button className={action} onClick={() => change({ action: "invite", email, role },
            `Resend the invitation to ${email}? The existing code will stop working.`, "Invitation replaced.")}>Resend</button>
          <button className={action + " text-red-800"} onClick={() => change({ action: "revoke", invitationId: _id },
            `Revoke the invitation to ${email}? Their code will stop working.`, "Invitation revoked.")}>Revoke invitation</button>
        </div>
      </li>)}
    </ul>
  </section>;
}

export default function ManageRoster({ team, owner, refresh, close }) {
  const path = "/teams/" + team._id + "/roster";
  const resource = useResource(path);
  const roster = resource.data;
  const feedback = useRef();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState({});
  async function change(body, question, message) {
    if (busy || !window.confirm(team.name + "\n\n" + question)) return;
    setBusy(true);
    setNotice({});
    try {
      await api(path, { method: "POST", body: { ...body, revision: roster.revision } });
      setNotice({ message });
      refresh();
      resource.reload();
    } catch (err) {
      setNotice({ error: err.message });
      if ([403, 404, 409].includes(err.status)) resource.reload();
    } finally {
      setBusy(false);
      feedback.current?.focus();
    }
  }

  return <div className="mx-auto max-w-5xl space-y-4 p-4 [overflow-wrap:anywhere] sm:p-8">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><p className="font-semibold text-emerald-800">{team.name}</p><h1 className="text-3xl font-bold">Manage roster</h1></div>
      <button disabled={busy} className={action} onClick={close}>Back to team</button>
    </div>
    <div tabIndex={-1} ref={feedback} className="scroll-mt-4">
      {notice.message && <p className="rounded-lg bg-emerald-100 p-3 text-emerald-900" role="status">{notice.message}</p>}
      {busy && <p role="status">Updating roster…</p>}
      <Feedback error={notice.error} />
      <Feedback {...resource} />
    </div>
    {roster && <fieldset disabled={busy} className="min-w-0 space-y-4">
      <AddMember roster={roster} change={change} />
      {!demo && <Invitations invitations={roster.invitations} change={change} />}
      <Members owner={owner} roster={roster} change={change} />
      <Members athletes roster={roster} change={change} />
    </fieldset>}
  </div>;
}
