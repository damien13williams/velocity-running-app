import { useEffect, useState } from "react";
import SmartPicker from "../components/SmartPicker";
import { initials } from "../components/pickerOptions";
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
  const options = people.map(person => {
    const [detail, badge] = person.label.split(" · ");
    const label = `${person.firstName} ${person.lastName}`;
    return { value: person._id, label, detail, badge, initials: initials(label) };
  });
  return <section aria-label="Synthetic demo controls" className="demo-control-bar">
    <div className="demo-control-label">
      <div className="demo-live-mark" aria-hidden="true"><span /></div>
      <div><p className="demo-control-title">Velocity sandbox <span className="demo-badge">Demo</span></p>
        <p className="demo-control-note">Fictional data · Changes stay in this tab</p></div>
    </div>
    <SmartPicker label="View as" options={options} value={currentUserId()} className="demo-person-picker" onChange={value => {
      selectUser(value);
      restart();
    }} />
    <button aria-label="Reset demo" className="demo-reset"
      onClick={() => {
        if (!window.confirm("Reset all demo changes in this tab?")) return;
        resetDemo();
        sessionStorage.removeItem("vt-demo-distance");
        restart();
      }}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 11a9 9 0 1 1 2.8 7M3 4v7h7" /></svg><span>Reset<span className="hidden sm:inline"> demo</span></span></button>
  </section>;
}
