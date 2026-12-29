import { selectedWorkspace, readOnlyTeam } from "../workspaceScope";
import { useEffect, useState } from "react";
import { Link, useLocation, useMatch, Navigate, NavLink, Outlet, useOutletContext } from "react-router-dom";
import { api, useResource, sessionKey, workspaceKey } from "../api";

export function Feedback({ loading, error, reload }) {
  if (loading) return <p role="status" className="my-4 text-slate-500">Loading…</p>;
  if (error) return (
    <div role="alert" className="my-4 rounded-lg bg-red-50 p-4 text-red-800">
      {error}
      {reload && <button type="button" onClick={reload} className="ml-3 underline">Try again</button>}
    </div>
  );
  return null;
}

export function Session() {
  const [active, setActive] = useState(() => Boolean(sessionStorage.getItem(sessionKey)));
  const session = useResource(active ? "/users/me" : null);

  useEffect(() => {
    const signOut = () => setActive(false);
    window.addEventListener("velocity:signout", signOut);
    return () => window.removeEventListener("velocity:signout", signOut);
  }, []);

  useEffect(() => {
    const refresh = () => session.reload();
    window.addEventListener("velocity:profile", refresh);
    return () => window.removeEventListener("velocity:profile", refresh);
  }, [session]);

  if (!active) return <Navigate to="/login" replace />;
  if (!session.data && (!session.previousData || session.error)) return <div className="p-6"><Feedback {...session} /></div>;
  const user = (session.data || session.previousData).user;
  return user.role === "admin" ? <Outlet context={user} /> : <Membership user={user} />;
}

async function loadMemberships(path, options) {
  const result = await api(path, options);
  const selected = sessionStorage.getItem(workspaceKey);
  const spaces = result.workspaces;
  const active = selectedWorkspace(spaces, selected);
  if (!options.signal.aborted) {
    if (active) sessionStorage.setItem(workspaceKey, active._id);
    else if (!selectedMode()) sessionStorage.removeItem(workspaceKey);
  }
  return { spaces, active };
}

function selectedMode() {
  return sessionStorage.getItem(workspaceKey) === "personal" ? "personal" : null;
}

function Membership({ user }) {
  const resource = useResource("/users/workspaces", loadMemberships);
  const { spaces, active } = resource.data || {};
  const location = useLocation();

  if (!spaces) return <div className="p-6"><Feedback {...resource} /></div>;
  if (spaces.length && !active && selectedMode() !== "personal" && location.pathname !== "/workspaces") {
    return <Navigate replace to="/workspaces" />;
  }
  return <Outlet key={active?._id || "choose"} context={{ ...user, spaces, workspace: active }} />;
}

export function RoleRoute({ roles }) {
  const user = useOutletContext();
  if (!roles.includes(user.role)) {
    return <Navigate to={user.role === "admin" ? "/admin/users" : "/dashboard"} replace />;
  }
  return <Outlet context={user} />;
}

export function SignOut() {
  return (
    <button type="button" onClick={async () => {
      try {
        await api("/users/logout", { method: "POST" });
      } catch {
        // Always end the local session, even when the server is unavailable.
      }
      sessionStorage.removeItem(workspaceKey);
      sessionStorage.removeItem("token");
      sessionStorage.removeItem("user");
      window.dispatchEvent(new Event("velocity:signout"));
    }} className="w-full rounded-lg border border-slate-700 px-4 py-2 text-sm hover:bg-slate-800">
      Sign Out
    </button>
  );
}

const icons = {
  Overview: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  Plan: "M3 5h18v16H3z M7 3v4m10-4v4M3 10h18M7 15h3",
  Workouts: "M3 5h18v5H3z M3 14h18v5H3z",
  Teams: "M2 20v-2a5 5 0 0 1 10 0v2 M7 4a3 3 0 1 0 .01 6A3 3 0 0 0 7 4 M15 4a3 3 0 0 1 0 6m1 3a5 5 0 0 1 5 5v2",
  Profile: "M4 21a8 8 0 0 1 16 0M12 3a4 4 0 1 0 .01 8A4 4 0 0 0 12 3",
};

export function Workspace({ demoBar }) {
  const user = useOutletContext();
  const location = useLocation();
  const coach = user.role === "coach";
  const admin = user.role === "admin";

  const roster = useResource(!user.workspace ? null : "/teams/my-teams");
  useEffect(() => {
    const refresh = () => roster.reload();
    window.addEventListener("velocity:teams", refresh);
    return () => window.removeEventListener("velocity:teams", refresh);
  }, [roster]);
  const teams = roster.data?.teams || [];
  const requested = useMatch("/teams/:teamId/athletes/:athleteId")?.params.teamId ||
    new URLSearchParams(location.search).get("team");
  const active = teams.find(t => t._id === requested);
  const grant = user.workspace?.teams?.find(item => item.team === requested);
  const assistant = readOnlyTeam(user.workspace, active) || grant?.role === "assistant";
  const role = active?.workspaceRole || user.workspace?.role || user.role;
  const query = active ? `?team=${active._id}` : "";
  const links = admin ? [["/admin/users", "Teams", "Users"]] : [
    ["/dashboard", "Overview", coach ? "Overview" : "Today"],
    ...(assistant ? [] : [[coach ? "/planner" : "/training", "Plan", coach ? "Training planner" : "Plan"]]),
    ...(coach ? [["/workouts", "Workouts", "Workouts"]] : []),
    ["/teams", "Teams", "Teams"],
    ["/profile", "Profile", "Profile"],
  ];
  return <div className="min-h-dvh bg-slate-100">
    <a href="#content" onClick={event => {
      event.preventDefault();
      document.getElementById("content").focus();
    }} className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:bg-white focus:p-4">Skip to content</a>
    <aside className="rail flex items-center justify-between px-4 py-2 lg:fixed lg:inset-y-0 lg:w-60 lg:flex-col lg:items-stretch lg:overflow-auto lg:px-5 lg:py-7">
      <img src={import.meta.env.BASE_URL + "velocity-logo-dark.svg"} alt="Velocity Training" className="w-32 lg:mb-10 lg:w-44" />
      <p className="mb-3 hidden text-xs font-semibold uppercase tracking-widest text-slate-300 lg:block">{role} workspace</p>
      {active && <Link to={"/teams"+query} className="mb-5 hidden rounded-xl bg-white/10 p-3 text-sm font-bold text-white lg:block">{active.name}</Link>}
      <nav aria-label="Workspace" className="rail fixed inset-x-0 bottom-0 z-30 flex p-1 pb-[max(.25rem,env(safe-area-inset-bottom))] lg:static lg:block lg:space-y-2 lg:p-0">
        {links.map(([path,icon,title]) => <NavLink key={path} to={path + query}
          className="flex min-w-0 flex-1 flex-col items-center gap-1 rounded-lg px-1 py-2 text-[11px] font-semibold lg:flex-row lg:gap-3 lg:px-3 lg:py-3 lg:text-sm">
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round"><path d={icons[icon]} /></svg>
          <span className="hidden lg:inline">{title}</span><span className="lg:hidden">{icon === "Overview" || admin ? title : icon}</span>
        </NavLink>)}
      </nav>
      <div className="lg:mt-auto lg:border-t lg:border-white/15 lg:pt-5">
        <p className="hidden break-words font-semibold text-white lg:block">{user.firstName} {user.lastName}</p>
        <p className="mb-4 hidden text-xs capitalize lg:block">{role}</p>
        {!demoBar && <SignOut />}
      </div>
    </aside>
    <main id="content" tabIndex={-1} className="team-surface min-w-0 pb-24 lg:ml-60 lg:pb-8">
      {demoBar}
      {!admin && <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2 text-sm sm:px-8">
        <span className="font-semibold">{user.workspace && user.workspace.name + " · "}{role}{assistant && " · Read only"}</span>
        {!demoBar && <Link className="py-2 font-semibold text-emerald-700" to="/workspaces">Workspaces & invitations</Link>}
      </div>}
      {requested && !active && user.workspace ? roster.loading || roster.error ? <Feedback {...roster} /> :
        <p role="alert" className="p-6">This team is unavailable in this workspace. <Link className="underline" to="/teams">View teams</Link></p>
        : assistant && location.pathname.replace(/\/$/, "").toLowerCase() === "/planner" ? <Navigate replace to={"/dashboard" + query} />
        : <Outlet context={{ ...user, assistant }} />}
    </main>
  </div>;
}
