import { Link } from "react-router-dom";

export default function NotFound() {
  return (
    <div className="auth-page">
      <main className="auth-card">
        <h1>Page not found</h1>
        <p className="tagline">This page doesn&apos;t exist.</p>
        <Link to="/vault">Back to my files</Link>
      </main>
    </div>
  );
}
