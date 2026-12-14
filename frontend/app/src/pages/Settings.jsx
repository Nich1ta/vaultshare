import { useAuth } from "../auth/AuthContext.js";
import StorageMeter from "../components/StorageMeter.jsx";
import { formatFullDate } from "../vault.js";

export default function Settings() {
  const { session, profile } = useAuth();

  return (
    <>
      <h2>Settings</h2>

      <section className="settings-card">
        <h3 className="section-label">Account</h3>
        <dl className="details">
          <dt>Name</dt>
          <dd>{session.user.name}</dd>
          <dt>Email</dt>
          <dd>{session.user.email}</dd>
          {profile && (
            <>
              <dt>Member since</dt>
              <dd>{formatFullDate(profile.createdAt)}</dd>
            </>
          )}
        </dl>
      </section>

      <section className="settings-card">
        <h3 className="section-label">Storage</h3>
        <StorageMeter profile={profile} />
      </section>
    </>
  );
}
