import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { logIn, loginErrorMessage } from "../account.js";
import { useAuth } from "../auth/AuthContext.js";
import { returnTarget } from "../auth/redirect.js";
import ServerStatus from "../components/ServerStatus.jsx";

const EMAIL_KEY = "vaultshare.email";

function readRememberedEmail() {
  try {
    return localStorage.getItem(EMAIL_KEY) || "";
  } catch {
    return "";
  }
}

function rememberEmail(email) {
  try {
    localStorage.setItem(EMAIL_KEY, email.trim().toLowerCase());
  } catch {
    return;
  }
}

export default function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const { signIn } = useAuth();
  const [email, setEmail] = useState(readRememberedEmail);
  const [remembered] = useState(() => Boolean(readRememberedEmail()));
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      signIn(await logIn({ email, password }));
      rememberEmail(email);
      const target = returnTarget(location.state?.from);
      navigate(target.to, { replace: true, state: target.state });
    } catch (err) {
      setError(loginErrorMessage(err));
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <main className="auth-card">
        <h1>VaultShare</h1>
        <p className="tagline">Your files, encrypted and shared safely</p>

        <form onSubmit={handleSubmit}>
          <label htmlFor="email">Email</label>
          <input
            type="email"
            id="email"
            placeholder="you@example.com"
            required
            autoComplete="email"
            autoFocus={!remembered}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />

          <label htmlFor="password">Password</label>
          <input
            type="password"
            id="password"
            required
            autoComplete="current-password"
            autoFocus={remembered}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />

          {error && <p className="error">{error}</p>}
          <button type="submit" disabled={busy}>
            {busy ? "Unlocking your vault…" : "Log in"}
          </button>
        </form>

        <p>
          <Link to="/recover" state={location.state}>
            Forgot your password?
          </Link>
        </p>
        <p>
          Don&apos;t have an account? <Link to="/signup" state={location.state}>
            Create one
          </Link>
        </p>

        <div className="note-box">
          <strong>Note:</strong> Your files are encrypted before they leave your device.
        </div>

        <ServerStatus />
      </main>
    </div>
  );
}
