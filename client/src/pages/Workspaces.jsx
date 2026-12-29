import { useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { api, useResource } from "../api";
import { Feedback } from "../components/Workspace";

const card = "[overflow-wrap:anywhere] space-y-4 rounded-2xl border border-slate-200 bg-white p-5";
const field = "mt-1 block w-full rounded-lg border border-slate-300 bg-white p-3 text-base font-normal";
const button = "rounded-lg bg-slate-950 px-4 py-3 text-sm font-semibold text-white hover:bg-slate-800";

function Action({ endpoint, submit, success, refresh, children, confirm, disabled, revision }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  async function send(event) {
    event.preventDefault();
    if (confirm && !window.confirm(confirm)) return;
    const form = event.currentTarget;
    const body = Object.fromEntries(new FormData(form));
    if (revision !== undefined) body.revision = revision;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await api("/users/" + endpoint, { method: "POST", body });
      form.reset();
      setMessage(success);
      refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return <form onSubmit={send}>
    <fieldset disabled={busy || disabled} className="grid min-w-0 gap-3 text-sm font-semibold">
      {children}
      <button className={confirm ? "font-semibold text-red-800 underline" : button}>{busy ? "Submitting…" : submit}</button>
    </fieldset>
    {error && <p role="alert" className="mt-2 text-red-800">{error}</p>}
    {message && <p role="status" className="mt-2 text-emerald-800">{message}</p>}
  </form>;
}

function Access() {
  const resource = useResource("/users/invitations");
  const roster = useResource("/teams/my-teams");
  const teams = roster.data?.teams || [];
  const [notice, setNotice] = useState("");
  return <section className={card}>
    <h2 className="text-xl font-bold">Workspace access</h2>
    <Feedback {...roster} />
    {roster.data && !teams.length && <Link className="font-semibold text-emerald-800" to="/teams">Create a team before inviting members →</Link>}
    {!!teams.length && <Action endpoint="invitations" submit="Create invitation" refresh={resource.reload}
      success="Invitation created. The code is available through the test mailbox only.">
      <label>Team<select name="teamId" className={field} required>
        {teams.map(team => <option value={team._id} key={team._id}>{team.name}</option>)}
      </select></label>
      <label>Email address<input type="email" className={field} name="email" required /></label>
      <label>Team role<select name="role" className={field}>
        <option value="athlete">Athlete</option>
        <option value="assistant">Assistant · read only</option>
        <option value="coach">Coach</option>
      </select></label>
    </Action>}
    {notice && <p role="status">{notice}</p>}
    <Feedback {...resource} />
    {resource.data && ["invitations", "memberships"].map(kind => {
      const invitation = kind === "invitations";
      const items = resource.data[kind];
      return <section key={kind}>
        <h3 className="font-bold">{invitation ? "Invitations" : "Members"}</h3>
        {!items.length && <p className="text-sm text-slate-600">None yet.</p>}
        {items.map(item => {
          const email = item.email || item.user?.email;
          const record = teams.find(t => t._id === item.team);
          const team = record?.name;
          const head = !invitation && item.user?._id && item.user._id === (record?.coach?._id || record?.coach);
          const title = invitation ? "invitation" : "membership";
          return <div key={item._id} className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 py-3 text-sm">
            <div><p className="font-semibold">{email}</p><p>{team} · {item.role}</p>
              {invitation && <p>Expires {new Date(item.expiresAt).toLocaleString()}</p>}
            </div>
            {head && <Link className="font-semibold text-emerald-800 underline" to={`/teams?team=${record._id}&roster=1`}>Manage head coach</Link>}
            {!head && record && item.role !== "owner" && <Action revision={invitation ? undefined : item.revision} endpoint={kind + "/" + item._id + "/revoke"} submit={"Revoke " + title}
              confirm={`Revoke ${email}’s ${title} for ${team}?`} refresh={() => {
                setNotice(invitation ? "Invitation revoked." : "Membership revoked.");
                resource.reload();
                roster.reload();
                window.dispatchEvent(new Event("velocity:teams"));
              }} />}
          </div>;
        })}
      </section>;
    })}
  </section>;
}

export default function Workspaces() {
  const { workspace, spaces, role } = useOutletContext();
  function reload() {
    window.location.replace("/workspaces");
  }
  return <div className="mx-auto max-w-4xl space-y-5 p-4 sm:p-8">
    <h1 className="text-3xl font-bold">Workspaces</h1>
    <section className={card}>
      <h2 className="text-xl font-bold">Choose a workspace</h2>
      {!spaces.length && <p>Accept your team invitation to get started.</p>}
      {spaces.length > 0 && <button className="w-full rounded-lg border border-slate-500 p-3 text-left"
        onClick={() => {
          sessionStorage.setItem("workspaceId", "personal");
          window.location.replace("/dashboard");
        }}>{role === "athlete" ? "Personal history and legacy teams" : "Legacy teams and profile"}</button>}
      {spaces.map(space => <button key={space._id} className="block w-full rounded-lg border border-slate-200 p-3 text-left hover:bg-emerald-50"
        onClick={() => {
          sessionStorage.setItem("workspaceId", space._id);
          window.location.replace("/dashboard");
        }}>
        <strong>{space.name}</strong> · {space.role}{workspace?._id === space._id && " · Current"}
      </button>)}
      {role === "coach" && !spaces.some(space => space.role === "owner") &&
        <Action endpoint="workspaces" submit="Create workspace" refresh={reload}>
          <label>Workspace name<input name="name" className={field} required /></label>
        </Action>}
    </section>
    <section className={card}>
      <h2 className="text-xl font-bold">Accept invitation</h2>
      <p className="text-sm text-slate-600">Use the code from the test mailbox for your verified email.</p>
      <Action endpoint="invitations/accept" submit="Accept invitation" refresh={reload}>
        <label>Invitation code<input name="token" autoComplete="one-time-code" required className={field} /></label>
      </Action>
    </section>
    {workspace?.role === "owner" && <Access />}
  </div>;
}
