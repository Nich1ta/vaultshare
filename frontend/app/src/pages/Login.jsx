import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import ServerStatus from "../components/ServerStatus.jsx";

export default function Login() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  function handleSubmit(event) {
    event.preventDefault();
    navigate("/vault");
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
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />

          <label htmlFor="password">Password</label>
          <input
            type="password"
            id="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />

          <button type="submit">Log in</button>
        </form>

        <p>
          Don&apos;t have an account? <Link to="/signup">Create one</Link>
        </p>

        <div className="note-box">
          <strong>Note:</strong> Your files are encrypted before they leave your device.
        </div>

        <ServerStatus />
      </main>
    </div>
  );
}
