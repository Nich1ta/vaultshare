import { useCallback, useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.js";
import { countReminders } from "../expiry.js";
import { createGroup, listGroups, listMyInvitations } from "../groups.js";
import ClippedText from "./ClippedText.jsx";
import Dialog from "./Dialog.jsx";
import EncryptionPanel from "./EncryptionPanel.jsx";
import ItemMenu from "./ItemMenu.jsx";
import StorageMeter from "./StorageMeter.jsx";
import {
  ActivityIcon,
  ClockIcon,
  CloseIcon,
  FilesIcon,
  GroupIcon,
  LockIcon,
  MailIcon,
  PlusIcon,
  SearchIcon,
  StarIcon,
} from "./Icons.jsx";

export default function AppLayout() {
  const { session, profile, refreshProfile, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const onVault = location.pathname === "/vault";
  const query = onVault ? searchParams.get("q") || "" : "";
  const [groups, setGroups] = useState(null);
  const [invitations, setInvitations] = useState([]);
  const [reminders, setReminders] = useState(0);
  const [newGroup, setNewGroup] = useState(null);
  const [creating, setCreating] = useState(false);
  const [showEncryption, setShowEncryption] = useState(false);
  const closeEncryption = useCallback(() => setShowEncryption(false), []);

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

  const refreshInvitations = useCallback(() => {
    listMyInvitations()
      .then(setInvitations)
      .catch(() => {});
  }, []);

  useEffect(() => {
    refreshInvitations();
  }, [location.pathname, refreshInvitations]);

  const refreshReminders = useCallback(() => {
    countReminders(session)
      .then(setReminders)
      .catch(() => {});
  }, [session]);

  useEffect(() => {
    refreshReminders();
  }, [location.pathname, profile?.storageUsed, refreshReminders]);

  const refreshGroups = useCallback(() => {
    listGroups(session)
      .then(setGroups)
      .catch(() => {});
  }, [session]);

  function logout() {
    signOut();
    navigate("/login");
  }

  function changeSearch(value) {
    if (onVault) setSearchParams(value ? { q: value } : {}, { replace: true, state: location.state });
    else navigate(value ? `/vault?q=${encodeURIComponent(value)}` : "/vault");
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
          <NavLink to="/favorites">
            <StarIcon />
            <span className="nav-label">Favorites</span>
          </NavLink>
          <NavLink to="/expiring">
            <ClockIcon />
            <span className="nav-label">Expiring</span>
            {reminders > 0 && (
              <span className="nav-badge warning" title="Expired, or expiring in the next 30 days">
                {reminders}
              </span>
            )}
          </NavLink>
          <NavLink to="/activity">
            <ActivityIcon />
            <span className="nav-label">Activity</span>
          </NavLink>
          <NavLink to="/invitations">
            <MailIcon />
            <span className="nav-label">Invitations</span>
            {invitations.length > 0 && <span className="nav-badge">{invitations.length}</span>}
          </NavLink>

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
            >
              {group.locked ? <LockIcon /> : <GroupIcon />}
              <ClippedText className="nav-label">{group.name}</ClippedText>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="storage-section">
            <p className="storage-label">Storage</p>
            <StorageMeter profile={profile} />
          </div>

          <ItemMenu
            className="item-menu account-menu"
            triggerClassName="account"
            label="your account"
            placement="up"
            triggerTitle={`${name}\n${email}`}
            header={
              <>
                <span className="menu-header-name">{name}</span>
                {email}
              </>
            }
            trigger={
              <>
                <span className="avatar" aria-hidden="true">
                  {name.trim().charAt(0).toUpperCase()}
                </span>
                <span className="account-text">
                  <span className="account-name">{name}</span>
                  <span className="account-email">{email}</span>
                </span>
              </>
            }
            items={[
              { label: "Settings", onClick: () => navigate("/settings") },
              { label: "Log out", onClick: logout },
            ]}
          />
        </div>
      </aside>

      <div className="content">
        <header className="topbar">
          <div className="search-box">
            <SearchIcon />
            <input
              type="search"
              placeholder="Search your files, or #tag..."
              aria-label="Search files"
              value={query}
              onChange={(event) => changeSearch(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") changeSearch("");
              }}
            />
            {query && (
              <button className="search-clear" aria-label="Clear search" title="Clear search" onClick={() => changeSearch("")}>
                <CloseIcon />
              </button>
            )}
          </div>
          <button className="badge secure" title="See what the server sees" onClick={() => setShowEncryption(true)}>
            <LockIcon size={14} />
            End-to-end encrypted
          </button>
        </header>

        <main>
          <Outlet context={{ setGroups, refreshGroups, invitations, refreshInvitations, refreshReminders }} />
        </main>
      </div>

      {showEncryption && <EncryptionPanel session={session} onClose={closeEncryption} />}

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
