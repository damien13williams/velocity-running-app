import { useState } from "react";
import { Link } from "react-router-dom";
import { apiUrl } from "../api";
import { AuthLayout } from "./Login";

const titles = {
  verify: "Verify email",
  "resend-verification": "Resend verification",
  "forgot-password": "Request password reset",
  "reset-password": "Reset password",
};

export default function AccountAction({ action }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const reset = action === "reset-password";
  const verify = action === "verify";
  const input = "mt-2 w-full rounded-lg border border-slate-300 p-3 text-base font-normal";
  async function submit(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError("");
    try {
      const response = await fetch(apiUrl + "/users/" + action, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(values),
      });
      if (!response.ok) {
        const data = await response.json();
        setError(data.message || "Check your details and try again.");
        return;
      }
      if (reset) {
        sessionStorage.removeItem("workspaceId");
        sessionStorage.removeItem("token");
        sessionStorage.removeItem("user");
      }
      setDone(true);
    } catch {
      setError("Unable to reach Velocity. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return <AuthLayout title={titles[action]} intro="Test environment. Codes are available through the test mailbox only.">
    {done ? <p role="status">{verify ? "Email verified. Sign in to continue." : reset ? "Password changed. Sign in again." :
      "If this account is eligible, a code will be available in the test mailbox."}</p> :
      <form className="grid gap-4 text-sm font-semibold" onSubmit={submit}>
        {verify || reset ? <label>{verify ? "Verification code" : "Reset code"}
          <input name="token" required autoComplete="one-time-code" className={input} /></label> :
          <label>Email address<input name="email" type="email" required autoComplete="email" className={input} /></label>}
        {verify && <label>Account password
          <input name="password" type="password" autoComplete="current-password" required className={input} /></label>}
        {reset && <label>New password (12 or more characters, up to 72 bytes)
          <input name="password" type="password" autoComplete="new-password" minLength={12} required className={input} /></label>}
        {error && <p role="alert" className="text-red-800">{error}</p>}
        <button className="rounded-lg bg-slate-950 p-3 text-white" disabled={busy}>{busy ? "Submitting…" : titles[action]}</button>
      </form>}
    <nav className="mt-5 flex flex-wrap gap-4 text-sm font-bold text-emerald-700">
      <Link to="/login">Sign In</Link>
      {verify && !done && <Link to="/resend-verification">Resend verification</Link>}
      {action === "resend-verification" && <Link to="/verify">Enter verification code</Link>}
      {reset && !done && <Link to="/forgot-password">Request another code</Link>}
      {action === "forgot-password" && <Link to="/reset-password">Enter reset code</Link>}
    </nav>
  </AuthLayout>;
}
