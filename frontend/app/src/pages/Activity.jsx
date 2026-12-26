/*
 * Activity page with two tabs: "Groups" merges the events of all the user's
 * groups, "Security" is the log of their own account. The open tab and
 * the chosen group are in the address, so they survive going back and logging
 * in again.
 */
import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { listSecurityEvents, loadGroupsActivity } from "../activity.js";
import { useAuth } from "../auth/AuthContext.js";
import ActivityText from "../components/ActivityText.jsx";
import Avatar from "../components/Avatar.jsx";
import { LockIcon } from "../components/Icons.jsx";
import { formatDate, formatFullDate, formatTime } from "../vault.js";

const SECURITY_TEXT = {
  account_created: "Account created",
  login: "Logged in",
  login_failed: "Failed login: wrong password",
  password_changed: "Password changed",
  password_reset: "Password reset with the recovery key",
  recovery_failed: "Failed recovery: wrong recovery key",
  logout_all: "Logged out of every device",
};

const FAILED = new Set(["login_failed", "recovery_failed"]);

function byDay(events) {
  const days = [];
  for (const event of events) {
    const day = formatDate(event.createdAt);
    if (days.at(-1)?.day !== day) days.push({ day, events: [] });
    days.at(-1).events.push(event);
  }
  return days;
}

function EventList({ events, renderEvent }) {
  return byDay(events).map(({ day, events: inDay }) => (
    <section key={day}>
      <h3 className="section-label">{day}</h3>
      <ul className="activity activity-page">
        {inDay.map((event) => (
          <li key={event.id}>
            {renderEvent(event)}
            <span className="activity-time" title={formatFullDate(event.createdAt)}>
              {formatTime(event.createdAt)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  ));
}

function useLoaded(load) {
  const [state, setState] = useState({ data: null, error: "" });
  useEffect(() => {
    let cancelled = false;
    load()
      .then((data) => {
        if (!cancelled) setState({ data, error: "" });
      })
      .catch((err) => {
        if (!cancelled) setState({ data: null, error: err.message });
      });
    return () => {
      cancelled = true;
    };
  }, [load]);
  return state;
}

function GroupsTab({ groupId, onSelectGroup }) {
  const { session } = useAuth();
  const load = useCallback(() => loadGroupsActivity(session, groupId), [session, groupId]);
  const { data, error } = useLoaded(load);

  if (error) {
    return (
      <>
        <p className="error">{error}</p>
        {groupId && (
          <button className="link-inline" onClick={() => onSelectGroup("")}>
            Show all groups
          </button>
        )}
      </>
    );
  }
  if (!data) return <p className="empty">Decrypting your groups&apos; activity...</p>;
  if (data.groups.size === 0) {
    return (
      <div className="empty-drop">
        <p className="empty-title">No activity yet</p>
        <p>Uploads, new members and role changes in your groups will appear here.</p>
      </div>
    );
  }

  return (
    <>
      <select
        className="activity-filter"
        aria-label="Show activity of"
        value={groupId}
        onChange={(event) => onSelectGroup(event.target.value)}
      >
        <option value="">All groups</option>
        {[...data.groups.values()].map((group) => (
          <option key={group.id} value={group.id}>
            {group.name}
          </option>
        ))}
      </select>
      <EventList
        events={data.events}
        renderEvent={(event) => (
          <>
            <Avatar
              name={event.actorName || "?"}
              userId={event.actorId === session.user.id ? null : event.actorId || "deleted"}
            />
            <span className="activity-text">
              <ActivityText event={event} me={session.user.id} names={data.names} />
              {!groupId && (
                <Link className="activity-group" to={`/groups/${event.groupId}`}>
                  {data.groups.get(event.groupId)?.name ?? "Unknown group"}
                </Link>
              )}
            </span>
          </>
        )}
      />
    </>
  );
}

function SecurityTab() {
  const { data, error } = useLoaded(listSecurityEvents);

  if (error) return <p className="error">{error}</p>;
  if (!data) return <p className="empty">Loading...</p>;

  return (
    <>
      <p className="hint">
        Only you can see this log. It keeps the browser and system used, never your IP address, and events are deleted
        after 90 days.
      </p>
      {data.length === 0 && (
        <div className="empty-drop">
          <p className="empty-title">Nothing recorded yet</p>
          <p>Your next logins and password changes will appear here.</p>
        </div>
      )}
      <EventList
        events={data}
        renderEvent={(event) => (
          <>
            <span className={FAILED.has(event.action) ? "event-mark failed" : "event-mark"}>
              <LockIcon size={14} />
            </span>
            <span className="activity-text">
              <strong>{SECURITY_TEXT[event.action] ?? event.action}</strong>
              <span className="activity-device">{event.device || "Unknown device"}</span>
            </span>
          </>
        )}
      />
    </>
  );
}

export default function Activity() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get("tab") === "security" ? "security" : "groups";

  return (
    <div className="vault page-narrow">
      <div className="toolbar">
        <h2 className="breadcrumb">Activity</h2>
      </div>
      <div className="tag-filter" role="group" aria-label="Kind of activity">
        <button
          className={tab === "groups" ? "active" : undefined}
          aria-pressed={tab === "groups"}
          onClick={() => setSearchParams({})}
        >
          Groups
        </button>
        <button
          className={tab === "security" ? "active" : undefined}
          aria-pressed={tab === "security"}
          onClick={() => setSearchParams({ tab: "security" })}
        >
          Security
        </button>
      </div>
      {tab === "groups" ? (
        <GroupsTab
          groupId={searchParams.get("group") || ""}
          onSelectGroup={(id) => setSearchParams(id ? { group: id } : {}, { replace: true })}
        />
      ) : (
        <SecurityTab />
      )}
    </div>
  );
}
