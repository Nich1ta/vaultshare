import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { logIn, loginErrorMessage, MIN_PASSWORD_LENGTH, recoverAccount } from "../account.js";
import { useAuth } from "../auth/AuthContext.js";
import { returnTarget } from "../auth/redirect.js";
import RecoveryKeyNotice from "../components/RecoveryKeyNotice.jsx";

export default function Recover() {
  const navigate = useNavigate();
  const location = useLocation();
  const { signIn } = useAuth();
  const [form, setForm] = useState({ email: "", recoveryKey: "", password: "", confirm: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [recovered, setRecovered] = useState(null);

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
      const recoveryKey = await recoverAccount({
        email: form.email,
        recoveryKey: form.recoveryKey,
        newPassword: form.password,
      });
      const session = await logIn({ email: form.email, password: form.password });
      setForm({ email: "", recoveryKey: "", password: "", confirm: "" });
      setRecovered({ recoveryKey, session });
    } catch (err) {
      setError(loginErrorMessage(err, "Wrong email or recovery key."));
      setBusy(false);
    }
  }

  function finish() {
    signIn(recovered.session);
    const target = returnTarget(location.state?.from);
    navigate(target.to, { replace: true, state: target.state });
  }

  if (recovered) {
    return (
      <RecoveryKeyNotice
        recoveryKey={recovered.recoveryKey}
        onContinue={finish}
        title="Your new recovery key"
        subtitle="Your old recovery key no longer works. Save this one instead."
      />
    );
  }

  return (
    <div className="auth-page">
      <main className="auth-card">
        <h1>Recover your account</h1>
        <p className="tagline">Use the recovery key you saved when you signed up.</p>

        <form onSubmit={handleSubmit}>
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

          <label htmlFor="recovery-key">Recovery key</label>
          <input
            id="recovery-key"
            className="mono"
            placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XX"
            required
            autoComplete="off"
            spellCheck={false}
            value={form.recoveryKey}
            onChange={update("recoveryKey")}
          />

          <label htmlFor="password">New password</label>
          <input
            type="password"
            id="password"
            required
            minLength={MIN_PASSWORD_LENGTH}
            autoComplete="new-password"
            value={form.password}
            onChange={update("password")}
          />

          <label htmlFor="confirm-password">Confirm new password</label>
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
            {busy ? "Recovering your keys…" : "Set new password"}
          </button>
        </form>

        <p>
          Remembered it? <Link to="/login" state={location.state}>
            Log in
          </Link>
        </p>

        <div className="note-box">
          <strong>Note:</strong> Your files stay encrypted and nothing is lost: only the password that
          unlocks your keys changes. Other devices are logged out.
        </div>
      </main>
    </div>
  );
}
