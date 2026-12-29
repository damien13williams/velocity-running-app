import { useRef, useState } from "react";
import { api, useResource } from "../api";
import { Feedback } from "../components/Workspace";

const initial = { firstName: "", lastName: "", email: "", password: "", role: "athlete" };

function UserManagement() {
  const dialog = useRef();
  const resource = useResource("/users");
  const [busy, setBusy] = useState(false);
  const [formData, setFormData] = useState(initial);
  const [formMessage, setFormMessage] = useState("");
  const [notice, setNotice] = useState("");
  const users = resource.data || [];
  const counts = [
    ["Total users", users.length],
    ["Athletes", users.filter(user => user.role === "athlete").length],
    ["Coaches", users.filter(user => user.role === "coach").length],
    ["Administrators", users.filter(user => user.role === "admin").length],
  ];

  async function handleAddUser(event) {
    event.preventDefault();
    setBusy(true);
    setFormMessage("");
    try {
      await api("/users/register", { method: "POST", body: formData });
      dialog.current.close();
      setNotice("Account created.");
      resource.reload();
    } catch (error) {
      setFormMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  function handleInputChange(event) {
    const { name, value } = event.target;
    setFormData(previous => ({ ...previous, [name]: value }));
  }

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-8">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="mb-2 text-xs font-bold tracking-widest text-emerald-700">ADMINISTRATION</p>
          <h1 className="text-3xl font-bold text-slate-950">User Management</h1>
        </div>
        <button
          onClick={() => { setNotice(""); dialog.current.showModal(); }}
          className="rounded-lg bg-slate-950 px-4 py-3 text-sm font-semibold text-white hover:bg-slate-800"
        >+ Add User</button>
      </header>
      {notice && <p className="mb-4 text-emerald-800" role="status">{notice}</p>}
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
      <dialog ref={dialog} aria-labelledby="new-account" onCancel={event => busy && event.preventDefault()}
        onClose={() => { setFormData(initial); setFormMessage(""); }}
        className="m-auto max-h-[90dvh] w-[min(92vw,32rem)] rounded-2xl bg-white p-5 backdrop:bg-slate-950/60 sm:p-7">
        <h2 id="new-account" className="mb-5 text-2xl font-bold">Add User</h2>
        <form onSubmit={handleAddUser} className="space-y-4">

          <div className="grid sm:grid-cols-2 gap-4">
            <FormInput
              label="First Name"
              name="firstName"
              value={formData.firstName}
              onChange={handleInputChange}
            />

            <FormInput
              label="Last Name"
              name="lastName"
              value={formData.lastName}
              onChange={handleInputChange}
            />
          </div>

          <FormInput
            label="Email"
            name="email"
            type="email"
            value={formData.email}
            onChange={handleInputChange}
          />

          <FormInput
            label="Password"
            name="password"
            type="password"
            value={formData.password}
            onChange={handleInputChange}
          />

          <div>
            <label htmlFor="role" className="mb-2 block text-sm font-semibold text-slate-700">
              Role
            </label>

            <select
              id="role" name="role"
              value={formData.role}
              onChange={handleInputChange}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
            >
              <option value="athlete">Athlete</option>
              <option value="coach">Coach</option>
            </select>
          </div>

          {formMessage && (
            <p role="alert" className="text-sm text-red-800">
              {formMessage}
            </p>
          )}

          <div className="flex justify-end gap-3 pt-4">

            <button
              type="button" disabled={busy}
              onClick={() => dialog.current.close()}
              className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>

            <button
              type="submit" disabled={busy}
              className="rounded-lg bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-600"
            >
              {busy ? "Creating…" : "Create User"}
            </button>

          </div>
        </form>
      </dialog>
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

function FormInput({
  label,
  name,
  type = "text",
  value,
  onChange,
}) {
  return (
    <div>
      <label htmlFor={name} className="mb-2 block text-sm font-semibold text-slate-700">
        {label}
      </label>

      <input
        id={name} type={type}
        name={name}
        value={value}
        onChange={onChange}
        required
        className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
      />
    </div>
  );
}

export default UserManagement;
