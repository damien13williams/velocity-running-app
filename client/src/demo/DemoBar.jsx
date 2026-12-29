import { useEffect, useState } from "react";
import { currentUserId, demoUsers, resetDemo, selectUser } from "./adapter.js";

function restart() {
  window.location.hash = "/dashboard";
  window.location.reload();
}

export default function DemoBar() {
  const [people, setPeople] = useState(demoUsers);
  useEffect(() => {
    const reload = () => setPeople(demoUsers());
    window.addEventListener("velocity:demo-roster", reload);
    window.addEventListener("velocity:profile", reload);
    return () => {
      window.removeEventListener("velocity:demo-roster", reload);
      window.removeEventListener("velocity:profile", reload);
    };
  }, []);
  return <section aria-label="Synthetic demo controls"
    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-2 lg:flex lg:gap-x-5 bg-[#c6f45a] px-4 py-3 text-[#142132] sm:px-8">
    <div className="col-span-2 grow">
      <p className="text-xs font-extrabold uppercase tracking-widest">Demo · Synthetic data</p>
      <p className="text-xs">Changes stay in this tab. Use fictional details only.</p>
    </div>
    <label className="flex min-w-0 flex-auto items-center gap-2 text-sm font-semibold">
      <span className="sr-only sm:not-sr-only sm:shrink-0">View as</span>
      <select className="min-w-0 flex-1 rounded-lg border border-[#142132] bg-white p-2 text-base"
        value={currentUserId()} onChange={event => {
          selectUser(event.target.value);
          restart();
        }}>
        {people.map(person => <option key={person._id} value={person._id}>
          {person.firstName} {person.lastName} · {person.label}
        </option>)}
      </select>
    </label>
    <button aria-label="Reset demo" className="min-h-10 rounded-lg bg-[#142132] px-3 text-sm font-bold text-white"
      onClick={() => {
        if (!window.confirm("Reset all demo changes in this tab?")) return;
        resetDemo();
        sessionStorage.removeItem("vt-demo-distance");
        restart();
      }}>Reset<span className="hidden sm:inline"> demo</span></button>
  </section>;
}
