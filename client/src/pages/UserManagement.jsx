import { useResource } from "../api";
import { Feedback } from "../components/Workspace";

function UserManagement() {
  const resource = useResource("/users");
  const users = resource.data || [];
  const counts = [
    ["Total users", users.length],
    ["Athletes", users.filter(user => user.role === "athlete").length],
    ["Coaches", users.filter(user => user.role === "coach").length],
    ["Administrators", users.filter(user => user.role === "admin").length],
  ];

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-8">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="mb-2 text-xs font-bold tracking-widest text-emerald-700">ADMINISTRATION</p>
          <h1 className="text-3xl font-bold text-slate-950">User Management</h1>
        </div>
      </header>
      <Feedback {...resource} />
      {resource.data && <>
        <dl className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
          {counts.map(([label, count]) => <div key={label} className="rounded-xl border border-slate-200 bg-white p-4">
            <dt className="text-sm font-semibold text-slate-600">{label}</dt>
            <dd className="mt-1 text-3xl font-bold">{count}</dd>
          </div>)}
        </dl>
        <section className="rounded-2xl border border-slate-200 bg-white">
          <h2 className="p-5 text-xl font-bold">Platform Users</h2>
          {!users.length && <p className="p-5">No users yet.</p>}
          <ul className="divide-y divide-slate-200 border-t border-slate-200">
            {users.map(user => <li key={user._id || user.id} className="flex flex-wrap items-center justify-between gap-3 p-4 sm:px-6">
              <div className="grid flex-1 items-center gap-1 sm:grid-cols-2 sm:gap-4">
                <p className="font-semibold">{user.firstName} {user.lastName}</p>
                <p className="text-sm text-slate-600">{user.email}</p>
              </div>
              <RoleBadge role={user.role} />
            </li>)}
          </ul>
        </section>
      </>}
    </div>
  );
}

function RoleBadge({ role }) {
  const styles = {
    athlete: "bg-blue-50 text-blue-800",
    coach: "bg-amber-50 text-amber-900",
    admin: "bg-purple-50 text-purple-800",
  };

  return (
    <span
      className={`rounded-full px-3 py-1 text-xs font-bold capitalize ${styles[role] || "bg-slate-100 text-slate-600"
        }`}
    >
      {role}
    </span>
  );
}

export default UserManagement;
