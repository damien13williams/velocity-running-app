import { useEffect, useState } from "react";
import { Navigate, NavLink, Outlet, useOutletContext } from "react-router-dom";
import { useResource } from "../api";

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
  const [active, setActive] = useState(() => Boolean(sessionStorage.getItem("token")));
  const session = useResource(active ? "/users/me" : null);

  useEffect(() => {
    const signOut = () => setActive(false);
    window.addEventListener("velocity:signout", signOut);
    return () => window.removeEventListener("velocity:signout", signOut);
  }, []);

  if (!active) return <Navigate to="/login" replace />;
  if (!session.data) return <div className="p-6"><Feedback {...session} /></div>;
  return <Outlet context={session.data.user} />;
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
    <button type="button" onClick={() => {
      sessionStorage.removeItem("token");
      sessionStorage.removeItem("user");
      window.dispatchEvent(new Event("velocity:signout"));
    }} className="w-full rounded-lg border border-slate-700 px-4 py-2 text-sm hover:bg-slate-800">
      Sign Out
    </button>
  );
}

export function Workspace() {
  const user = useOutletContext();
  const links = [
    ["/dashboard", "Dashboard"],
    ...(user.role === "coach" ? [["/planner", "Training Planner"]] : []),
    user.role === "coach" ? ["/workouts", "Workouts"] : ["/training", "My Training"],
    ["/teams", "Teams"],
  ];

  return (
    <div className="min-h-screen bg-slate-100 lg:flex">
      <aside className="flex w-full flex-col bg-slate-950 p-6 text-white lg:fixed lg:inset-y-0 lg:left-0 lg:w-64 lg:overflow-y-auto">
        <div className="mb-8 flex items-center gap-3 lg:mb-12">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500 text-xl font-bold text-slate-950">V</div>
          <div>
            <p className="text-xl font-bold">Velocity</p>
            <p className="text-xs text-slate-400">Team Management</p>
          </div>
        </div>
        <nav aria-label="Workspace" className="mb-6 flex flex-wrap gap-2 lg:block lg:space-y-2">
          {links.map(([path, label]) => (
            <NavLink key={path} to={path} className={({ isActive }) =>
              `block rounded-lg px-4 py-3 ${isActive ? "bg-emerald-500/15 font-medium text-emerald-400" : "text-slate-400 hover:bg-slate-800 hover:text-white"}`}>
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto border-t border-slate-800 pt-6">
          <p className="font-semibold">{user.firstName} {user.lastName}</p>
          <p className="mb-4 text-sm capitalize text-slate-400">{user.role}</p>
          <SignOut />
        </div>
      </aside>
      <main className="min-w-0 flex-1 lg:ml-64">
        <Outlet context={user} />
      </main>
    </div>
  );
}
