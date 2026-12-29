import { useState } from "react";
import { apiUrl } from "../api";
import { useNavigate, Link } from "react-router-dom";

function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleSubmit = async (event) => {
    event.preventDefault();

    setMessage("");
    setLoading(true);

    try {
      const response = await fetch(
        `${apiUrl}/users/login`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            email,
            password,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        setMessage(data.message || "Login failed");
        return;
      }

      // Save authentication information for this browser tab
      sessionStorage.setItem("token", data.token);
      sessionStorage.removeItem("workspaceId");

      // Redirect based on role
      navigate(data.user.role === "admin" ? "/admin/users" : "/dashboard", { replace: true });
    } catch {
      setMessage("Could not connect to server");
    } finally {
      setLoading(false);
    }
  };


  const input = "mt-2 block w-full rounded-lg border border-slate-300 px-4 py-3 text-base font-normal";
  return (
    <AuthLayout title="Welcome back" intro="Sign in to your Velocity account.">
      <form onSubmit={handleSubmit} className="grid gap-5 text-sm font-semibold">
        <label htmlFor="email">Email address
          <input id="email" type="email" autoComplete="email" value={email} required className={input}
            onChange={event => setEmail(event.target.value)} placeholder="you@example.com" />
        </label>
        <label htmlFor="password">Password
          <input id="password" type="password" autoComplete="current-password" value={password} required className={input}
            onChange={event => setPassword(event.target.value)} placeholder="Enter your password" />
        </label>
        {message && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{message}</p>}
        <button type="submit" disabled={loading} className="rounded-lg bg-slate-950 py-3 text-base text-white hover:bg-slate-800">
          {loading ? "Signing in…" : "Sign In"}
        </button>
        <div className="flex flex-wrap justify-between gap-3 text-emerald-700">
          <Link to="/forgot-password">Forgot password?</Link>
          <Link to="/verify">Verify email</Link>
        </div>
        <p className="text-center font-normal text-slate-600">
          Don’t have an account? <Link className="font-semibold text-emerald-700 hover:underline" to="/signup">Create account</Link>
        </p>
      </form>
    </AuthLayout>
  );
}

export function AuthLayout({ title, intro, children }) {
  return (
    <main className="grid min-h-dvh bg-white lg:grid-cols-2">
      <aside className="relay-auth hidden p-12 text-white lg:block xl:p-16">
        <img src={import.meta.env.BASE_URL + "velocity-logo-dark.svg"} alt="Velocity Training" className="w-56" />
        <div className="mt-24 max-w-lg pb-40">
          <p className="text-5xl font-bold leading-tight tracking-tight xl:text-6xl">
            Every mile.<br /><span className="text-emerald-400">One team.</span>
          </p>
          <p className="mt-5 max-w-sm text-lg text-slate-200">Plan the week, log your runs and follow progress together.</p>
        </div>
      </aside>
      <section className="mx-auto w-full max-w-lg self-center px-6 py-10 sm:px-10">
        <img src={import.meta.env.BASE_URL + "velocity-logo-light.svg"} alt="Velocity Training" className="mb-10 w-44 lg:hidden" />
        <h1 className="text-3xl font-bold text-slate-950 sm:text-4xl">{title}</h1>
        <p className="mt-2 mb-7 text-slate-600">{intro}</p>
        {children}
      </section>
    </main>
  );
}

export default Login;
