import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";

export default function Signup() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: "", email: "", password: "", confirm: "" });
  const [error, setError] = useState("");

  function update(field) {
    return (e) => setForm({ ...form, [field]: e.target.value });
  }

  function handleSubmit(event) {
    event.preventDefault();
    if (form.password !== form.confirm) {
      setError("The two passwords don't match.");
      return;
    }
    setError("");
    navigate("/vault");
  }

  return (
    <div className="auth-page">
      <main className="auth-card">
        <h1>VaultShare</h1>
        <p className="tagline">Create your encrypted vault.</p>

        <form onSubmit={handleSubmit}>
          <label htmlFor="name">Name</label>
          <input id="name" required autoComplete="name" value={form.name} onChange={update("name")} />

          <label htmlFor="email">Email</label>
          <input
            type="email"
            id="email"
            placeholder="you@example.com"
            required
            autoComplete="email"
            value={form.email}
            onChange={update("email")}
          />

          <label htmlFor="password">Password</label>
          <input
            type="password"
            id="password"
            required
            autoComplete="new-password"
            value={form.password}
            onChange={update("password")}
          />

          <label htmlFor="confirm-password">Confirm password</label>
          <input
            type="password"
            id="confirm-password"
            required
            autoComplete="new-password"
            value={form.confirm}
            onChange={update("confirm")}
          />

          {error && <p className="error">{error}</p>}
          <button type="submit">Create account</button>
        </form>

        <p>
          Already have an account? <Link to="/login">Log in</Link>
        </p>

        <div className="note-box">
          <strong>Note:</strong> Your password also protects your encryption key. If you forget it,
          you can only get back in with the recovery key you&apos;ll receive after sign-up.
        </div>
      </main>
    </div>
  );
}
