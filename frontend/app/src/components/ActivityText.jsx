/*
 * One group event written as a sentence, for example "Anna shared notes.pdf".
 * Deleted accounts have no name anymore, and a file that was deleted (or that
 * can't be decrypted) is just "a file".
 */
import { ROLE_LABELS } from "../groups.js";

function roleName(role) {
  return (ROLE_LABELS[role] || role).toLowerCase();
}

export default function ActivityText({ event, me, names }) {
  const { action, details } = event;
  const actor = <strong>{event.actorId === me ? "You" : event.actorName || "A deleted account"}</strong>;
  const targetsMe = details?.targetUserId === me;
  const target = targetsMe ? "you" : <strong>{event.targetName || "a deleted account"}</strong>;
  const fileName = names.get(details?.fileId);

  switch (action) {
    case "group_created":
      return <>{actor} created the group</>;
    case "member_joined":
      return (
        <>
          {actor} joined as {roleName(details.role)}
        </>
      );
    case "member_left":
      return <>{actor} left the group</>;
    case "member_removed":
      return (
        <>
          {actor} removed {target}
        </>
      );
    case "role_changed":
      return (
        <>
          {actor} changed {targetsMe ? "your" : <>{target}&apos;s</>} role to {roleName(details.role)}
        </>
      );
    case "key_sent":
      return (
        <>
          {actor} sent the group key to {target}
        </>
      );
    case "key_rotated":
      return <>{actor} replaced the group key</>;
    case "file_uploaded":
      return (
        <>
          {actor} shared {fileName ? <strong>{fileName}</strong> : "a file"}
        </>
      );
    case "file_deleted":
      return <>{actor} deleted a file</>;
    case "ownership_transferred":
      return (
        <>
          {actor} made {target} the owner
        </>
      );
    default:
      return <>{actor} changed something in the group</>;
  }
}
