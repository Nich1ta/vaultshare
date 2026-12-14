import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.js";
import { createGroup, listGroups } from "../groups.js";
import Dialog from "./Dialog.jsx";
import StorageMeter from "./StorageMeter.jsx";
import {
  ActivityIcon,
  ClockIcon,
  FilesIcon,
  GroupIcon,
  LockIcon,
  LogoutIcon,
  PlusIcon,
  SettingsIcon,
  StarIcon,
} from "./Icons.jsx";

function ComingSoon({ icon, children }) {
  return (
    <a href="#" title="Coming soon" onClick={(event) => event.preventDefault()}>
      {icon}
      <span className="nav-label">{children}</span>
    </a>
  );
}

export default function AppLayout() {
  const { session, profile, refreshProfile, signOut } = useAuth();
  const navigate = useNavigate();
  const [groups, setGroups] = useState(null);
  const [newGroup, setNewGroup] = useState(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    let cancelled = false;
    listGroups(session)
      .then((list) => {
        if (!cancelled) setGroups(list);
      })
      .catch(() => {
        if (!cancelled) setGroups([]);
      });
    refreshProfile().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [session, refreshProfile]);

  function logout() {
    signOut();
    navigate("/login");
  }

  function closeNewGroup() {
    if (!creating) setNewGroup(null);
  }

  async function submitNewGroup(event) {
    event.preventDefault();
    const name = newGroup.name.trim();
    if (!name) return;
    setCreating(true);
    try {
      const group = await createGroup(session, name);
      setGroups((current) => [...(current || []), group]);
      setNewGroup(null);
      navigate(`/groups/${group.id}`);
    } catch (err) {
      setNewGroup((current) => ({ ...current, error: err.message }));
    } finally {
      setCreating(false);
    }
  }

  const { name, email } = session.user;

  return (
    <div className="app">
      <aside className="sidebar">
        <h1 className="logo">
          <Link to="/vault">
            <img src="/favicon.svg" alt="" width="28" height="28" />
            VaultShare
          </Link>
        </h1>

        <nav>
          <NavLink to="/vault">
            <FilesIcon />
            <span className="nav-label">My files</span>
          </NavLink>
          <ComingSoon icon={<StarIcon />}>Favorites</ComingSoon>
          <ComingSoon icon={<ClockIcon />}>Expiring documents</ComingSoon>
          <ComingSoon icon={<ActivityIcon />}>Activity</ComingSoon>

          <div className="nav-heading">
            <h2>Groups</h2>
            <button
              className="icon-button"
              aria-label="New group"
              title="New group"
              onClick={() => setNewGroup({ name: "", error: "" })}
            >
              <PlusIcon />
            </button>
          </div>
          {groups === null && <p className="nav-note">Loading...</p>}
          {groups?.length === 0 && <p className="nav-note">No groups yet</p>}
          {groups?.map((group) => (
            <NavLink
              key={group.id}
              to={`/groups/${group.id}`}
              className={({ isActive }) => [isActive && "active", group.locked && "locked"].filter(Boolean).join(" ")}
              title={group.name}
            >
              {group.locked ? <LockIcon /> : <GroupIcon />}
              <span className="nav-label">{group.name}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-footer">
          <StorageMeter profile={profile} />

          <div className="account">
            <div className="account-user">
              <span className="avatar" aria-hidden="true">
                {name.trim().charAt(0).toUpperCase()}
              </span>
              <div className="account-text">
                <p className="account-name">{name}</p>
                <p className="account-email" title={email}>
                  {email}
                </p>
              </div>
            </div>
            <div className="account-actions">
              <NavLink to="/settings">
                <SettingsIcon />
                Settings
              </NavLink>
              <button onClick={logout}>
                <LogoutIcon />
                Log out
              </button>
            </div>
          </div>
        </div>
      </aside>

      <div className="content">
        <header className="topbar">
          <input type="search" placeholder="Search files..." aria-label="Search files" />
          <span className="badge">End-to-end encrypted</span>
        </header>

        <main>
          <Outlet />
        </main>
      </div>

      {newGroup && (
        <Dialog title="New group" onClose={closeNewGroup}>
          <form onSubmit={submitNewGroup}>
            <input
              autoFocus
              aria-label="Group name"
              placeholder="e.g. Study group"
              maxLength={100}
              value={newGroup.name}
              onChange={(event) => setNewGroup({ name: event.target.value, error: "" })}
            />
            <p className="hint">The name is encrypted: only members can read it.</p>
            {newGroup.error && <p className="error">{newGroup.error}</p>}
            <div className="dialog-actions">
              <button type="button" className="secondary" onClick={closeNewGroup} disabled={creating}>
                Cancel
              </button>
              <button type="submit" disabled={creating || !newGroup.name.trim()}>
                {creating ? "Creating..." : "Create group"}
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  );
}
