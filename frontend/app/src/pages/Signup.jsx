import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { createAccount, logIn, loginErrorMessage, MIN_PASSWORD_LENGTH } from "../account.js";
import { useAuth } from "../auth/AuthContext.js";
import { returnTarget } from "../auth/redirect.js";
import RecoveryKeyNotice from "../components/RecoveryKeyNotice.jsx";

export default function Signup() {
  const navigate = useNavigate();
  const location = useLocation();
  const { signIn } = useAuth();
  const [form, setForm] = useState({ name: "", email: "", password: "", confirm: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState(null);

  function update(field) {
    return (e) => setForm({ ...form, [field]: e.target.value });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (form.password.length < MIN_PASSWORD_LENGTH) {
      setError(`Use at least ${MIN_PASSWORD_LENGTH} characters: this password also protects your encryption keys.`);
      return;
    }
    if (form.password !== form.confirm) {
      setError("The two passwords don't match.");
      return;
    }

    setBusy(true);
    setError("");
    try {
      const recoveryKey = await createAccount(form);
      const session = await logIn(form);
      setForm({ name: "", email: "", password: "", confirm: "" });
      setCreated({ recoveryKey, session });
    } catch (err) {
      setError(loginErrorMessage(err));
      setBusy(false);
    }
  }

  function finish() {
    signIn(created.session);
    const target = returnTarget(location.state?.from);
    navigate(target.to, { replace: true, state: target.state });
  }

  if (created) {
    return <RecoveryKeyNotice recoveryKey={created.recoveryKey} onContinue={finish} />;
  }

  return (
    <div className="auth-page">
      <main className="auth-card">
        <h1>VaultShare</h1>
        <p className="tagline">Create your encrypted vault.</p>

        <form onSubmit={handleSubmit}>
          <label htmlFor="name">Name</label>
          <input id="name" required autoComplete="name" maxLength={100} value={form.name} onChange={update("name")} />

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
            minLength={MIN_PASSWORD_LENGTH}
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
          <button type="submit" disabled={busy}>
            {busy ? "Creating your keys…" : "Create account"}
          </button>
        </form>

        <p>
          Already have an account? <Link to="/login" state={location.state}>
            Log in
          </Link>
        </p>

        <div className="note-box">
          <strong>Note:</strong> Your password also protects your encryption key. If you forget it,
          you can only get back in with the recovery key you&apos;ll receive after sign-up.
        </div>
      </main>
    </div>
  );
}
