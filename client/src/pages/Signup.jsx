import { AuthLayout } from "./Login";
import { useState } from "react";
import { apiUrl } from "../api";
import { Link, useNavigate } from "react-router-dom";

function Signup() {
  const navigate = useNavigate();

  const [formData, setFormData] = useState({
    firstName: "",
    lastName: "",
    email: "",
    password: "",
    confirmPassword: "",
    enrollmentToken: "",
    role: "athlete",
  });

  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  const handleChange = (event) => {
    const { name, value } = event.target;

    setFormData((previous) => ({
      ...previous,
      [name]: value,
    }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setMessage("");

    if (formData.password !== formData.confirmPassword) {
      setMessage("Passwords do not match");
      return;
    }

    setLoading(true);

    try {
      const { firstName, lastName, email, password, role, enrollmentToken } = formData;

      const response = await fetch(
        `${apiUrl}/users/register`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ firstName, lastName, email, password, role, ...(enrollmentToken.trim() && { enrollmentToken: enrollmentToken.trim() }) }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        setMessage(data.message || "Registration failed");
        return;
      }

      navigate("/verify", { replace: true });
    } catch {
      setMessage("Could not connect to server");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout title="Create your account" intro="Join Velocity as an invited athlete or coach.">
      <form
        onSubmit={handleSubmit}
        className="space-y-4"
      >
        <div className="grid sm:grid-cols-2 gap-4">
          <FormField
            label="First name"
            name="firstName"
            value={formData.firstName}
            onChange={handleChange}
          />

          <FormField
            label="Last name"
            name="lastName"
            value={formData.lastName}
            onChange={handleChange}
          />
        </div>

        <FormField
          label="Email address"
          name="email"
          type="email"
          value={formData.email}
          onChange={handleChange}
        />

        <FormField
          label="Password"
          name="password"
          type="password"
          value={formData.password}
          onChange={handleChange}
        />

        <FormField
          label="Confirm password"
          name="confirmPassword"
          type="password"
          value={formData.confirmPassword}
          onChange={handleChange}
        />

        <div>
          <label htmlFor="enrollmentToken" className="mb-2 block text-sm font-semibold text-slate-700">Pilot access or team invitation code</label>
          <input id="enrollmentToken" name="enrollmentToken" type="password" autoComplete="off" value={formData.enrollmentToken}
            onChange={handleChange} className="w-full rounded-lg border border-slate-300 px-4 py-2.5 text-base" />
          <p className="mt-1 text-xs text-slate-600">Required in the secure pilot. Use the code sent specifically to your email.</p>
        </div>

        <p className="text-sm text-slate-600">Use at least 12 characters, up to 72 bytes. Invited assistants should select Coach.</p>
        <div>
          <label htmlFor="role" className="mb-2 block text-sm font-semibold text-slate-700">
            Account type
          </label>

          <select
            id="role" name="role"
            value={formData.role}
            onChange={handleChange}
            className="w-full rounded-lg border border-slate-300 px-4 py-2.5 text-base text-slate-900 focus:border-emerald-500 focus:outline-none"
          >
            <option value="athlete">Athlete</option>
            <option value="coach">Coach</option>
          </select>
        </div>

        {message && (
          <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
            {message}
          </p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-lg bg-slate-950 px-4 py-3 font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
        >
          {loading ? "Creating account..." : "Create Account"}
        </button>

        <p className="text-center text-sm text-slate-500">
          Already have an account?{" "}
          <Link
            to="/login"
            className="font-semibold text-emerald-600 hover:text-emerald-700"
          >
            Sign In
          </Link>
        </p>
      </form>
    </AuthLayout>
  );
}

function FormField({ label, name, value, onChange, type = "text" }) {
  return (
    <div>
      <label
        htmlFor={name}
        className="mb-2 block text-sm font-semibold text-slate-700"
      >
        {label}
      </label>

      <input
        autoComplete={type === "password" ? "new-password" : name === "email" ? "email" : name === "firstName" ? "given-name" : "family-name"}
        id={name}
        name={name}
        minLength={type === "password" ? 12 : undefined}
        type={type}
        value={value}
        onChange={onChange}
        required
        className="w-full rounded-lg border border-slate-300 px-4 py-2.5 text-base text-slate-900 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
      />
    </div>
  );
}

export default Signup;
