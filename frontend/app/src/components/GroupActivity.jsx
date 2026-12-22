/*
 * A small preview of a group's activity: the latest events, and a last row
 * that opens the full list on the Activity page. Key handovers are left out
 * because they happen automatically. It reloads whenever "version" changes, which the
 * page does after every action that the server records.
 */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { fileNames, listGroupActivity } from "../activity.js";
import { formatDate, formatFullDate } from "../vault.js";
import ActivityText from "./ActivityText.jsx";

const PREVIEW_LENGTH = 5;

export default function GroupActivity({ groupId, me, files, version }) {
  const [events, setEvents] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    listGroupActivity(groupId)
      .then((list) => {
        if (cancelled) return;
        setEvents(list);
        setError("");
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [groupId, version]);

  const names = fileNames(files);
  const shown = events.filter((event) => event.action !== "key_sent").slice(0, PREVIEW_LENGTH);

  return (
    <>
      <h3 className="section-label">Activity</h3>
      {error && <p className="error">Couldn&apos;t load the activity: {error}</p>}
      {shown.length > 0 && (
        <ul className="activity activity-preview">
          {shown.map((event) => (
            <li key={event.id}>
              <span className="activity-text">
                <ActivityText event={event} me={me} names={names} />
              </span>
              <span className="activity-time" title={formatFullDate(event.createdAt)}>
                {formatDate(event.createdAt)}
              </span>
            </li>
          ))}
          <li className="activity-all">
            <Link to={`/activity?group=${encodeURIComponent(groupId)}`}>See all activity</Link>
          </li>
        </ul>
      )}
    </>
  );
}
