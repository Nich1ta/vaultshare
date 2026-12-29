import { useEffect, useRef, useState } from "react";
import { useNavigate, useOutletContext, useParams } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.js";
import Avatar from "../components/Avatar.jsx";
import ClippedText from "../components/ClippedText.jsx";
import ExpiryDialog from "../components/ExpiryDialog.jsx";
import { ConfirmDialog, RenameDialog, TagsDialog } from "../components/FileDialogs.jsx";
import { FileCollection, SortSelect, ViewToggle } from "../components/FileViews.jsx";
import GroupActivity from "../components/GroupActivity.jsx";
import { CloseIcon, LockIcon, PlusIcon, UploadIcon } from "../components/Icons.jsx";
import InviteDialog from "../components/InviteDialog.jsx";
import ItemMenu from "../components/ItemMenu.jsx";
import SaveToVaultDialog from "../components/SaveToVaultDialog.jsx";
import useFavoriteToggle from "../components/useFavoriteToggle.js";
import useFileOpener from "../components/useFileOpener.js";
import useLeaveWarning from "../components/useLeaveWarning.js";
import useSortPreference from "../components/useSortPreference.js";
import useViewPreference from "../components/useViewPreference.js";
import VaultPicker from "../components/VaultPicker.jsx";
import { setFileExpiry } from "../expiry.js";
import { sortItems } from "../file-lists.js";
import {
  cancelInvite,
  changeRole,
  copyToGroup,
  deleteGroup,
  leaveGroup,
  listGroupFiles,
  listInvites,
  loadGroup,
  removeMember,
  renameGroup,
  replaceGroupKey,
  ROLE_LABELS,
  saveToVault,
  sendKeyToMember,
  transferOwnership,
  uploadGroupFile,
} from "../groups.js";
import {
  canPreview,
  deleteFile,
  formatFullDate,
  renameFile,
  setFileTags,
  uniqueName,
} from "../vault.js";

const YOUR_ROLE = {
  owner: "you're the owner",
  admin: "you're an admin",
  member: "you're a member",
  "read-only": "you have read-only access",
};

const ROLE_ORDER = Object.keys(ROLE_LABELS);

function byRole(a, b) {
  return ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) || a.name.localeCompare(b.name);
}

function SuccessNotice({ onClose, children }) {
  return (
    <div className="notice success">
      <LockIcon />
      <p>{children}</p>
      <button className="notice-close" aria-label="Close" title="Close" onClick={onClose}>
        <CloseIcon />
      </button>
    </div>
  );
}

export default function Group() {
  const { groupId } = useParams();
  const { session, refreshProfile } = useAuth();
  const { setGroups, refreshReminders } = useOutletContext();
  const navigate = useNavigate();
  const [view, changeView] = useViewPreference();
  const [sort, changeSort] = useSortPreference();
  const [state, setState] = useState({ key: null, group: null, files: [], invites: [], error: "" });
  const [handedOver, setHandedOver] = useState([]);
  const [keyReplaced, setKeyReplaced] = useState(false);
  const [reloads, setReloads] = useState(0);
  const [info, setInfo] = useState("");
  const [status, setStatus] = useState("");
  const [actionError, setActionError] = useState("");
  const [dialog, setDialog] = useState(null);
  const [activeTag, setActiveTag] = useState(null);
  const fileInput = useRef(null);
  useLeaveWarning(Boolean(status));
  const { handleOpen, handleDownload } = useFileOpener(setStatus, setActionError);
  const toggleFavorite = useFavoriteToggle(
    (file, favorite) =>
      updateFiles((current) => current.map((other) => (other.id === file.id ? { ...other, favorite } : other))),
    setActionError,
  );

  const loading = state.key !== groupId;
  const { group, files, invites } = state;

  useEffect(() => {
    let cancelled = false;
    async function load() {
      let loaded = await loadGroup(session, groupId);
      const active = loaded.myStatus === "active" && !loaded.locked;
      const manages = active && (loaded.myRole === "owner" || loaded.myRole === "admin");
      const sentTo = [];
      const problems = [];
      let rotated = false;
      if (manages) {
        for (const member of loaded.members.filter((m) => m.status !== "active")) {
          try {
            await sendKeyToMember(loaded, member);
            sentTo.push(member.name);
            member.status = "active";
          } catch (err) {
            if (err.status === 409) member.status = "active";
            else problems.push(`Couldn't send the group key to ${member.name}. Reload the group to try again.`);
          }
        }
        if (loaded.needsRotation) {
          try {
            loaded = await replaceGroupKey(session, loaded);
            rotated = true;
          } catch (err) {
            problems.push(`Couldn't replace the group key: ${err.message}.`);
          }
        }
      }
      return {
        group: loaded,
        files: active ? await listGroupFiles(loaded) : [],
        invites: manages ? await listInvites(loaded) : [],
        sentTo,
        rotated,
        problems,
      };
    }
    Promise.resolve()
      .then(() => (cancelled ? null : load()))
      .then((result) => {
        if (cancelled) return;
        const { group: loaded, files: loadedFiles, invites, sentTo, rotated, problems } = result;
        setState({ key: groupId, group: loaded, files: loadedFiles, invites, error: "" });
        if (!loaded.locked) {
          setGroups((current) =>
            current?.map((other) => (other.id === loaded.id && other.locked ? { ...other, ...loaded, locked: false } : other)),
          );
        }
        setHandedOver(sentTo);
        setKeyReplaced(rotated);
        setActionError(problems.join(" "));
      })
      .catch((err) => {
        if (cancelled) return;
        const error = err.status === 404 ? "This group doesn't exist, or you're not a member of it." : err.message;
        setState({ key: groupId, group: null, files: [], invites: [], error });
      });
    return () => {
      cancelled = true;
    };
  }, [session, groupId, reloads, setGroups]);

  if (loading) return <p className="empty">Decrypting the group...</p>;
  if (state.error) return <p className="error">{state.error}</p>;

  const me = session.user.id;
  const active = group.myStatus === "active" && !group.locked;
  const manager = active && (group.myRole === "owner" || group.myRole === "admin");
  const canUpload = active && group.myRole !== "read-only" && !group.needsRotation;
  const activeMembers = group.members.filter((member) => member.status === "active");

  const tagCounts = new Map();
  for (const file of files) for (const tag of file.tags) tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
  const shownTag = tagCounts.has(activeTag) ? activeTag : null;
  const shownFiles = shownTag ? files.filter((file) => file.tags.includes(shownTag)) : files;

  function reloadInvites() {
    listInvites(group)
      .then((list) => setState((current) => ({ ...current, invites: list })))
      .catch(() => {});
  }

  async function copyInviteLink(invite) {
    try {
      await navigator.clipboard.writeText(invite.link);
      setActionError("");
      setInfo(`Invite link for ${invite.email} copied.`);
      setTimeout(() => setInfo(""), 2500);
    } catch {
      setActionError("Couldn't copy the link automatically.");
    }
  }

  function updateFiles(change) {
    setState((current) => ({ ...current, files: change(current.files) }));
  }

  function canManageMember(member) {
    if (!manager || member.userId === me || member.role === "owner") return false;
    return group.myRole === "owner" || member.role !== "admin";
  }

  function updateGroup(change) {
    setState((current) => ({ ...current, group: change(current.group) }));
  }

  async function handleRoleChange(member, role) {
    setActionError("");
    try {
      await changeRole(group, member, role);
      updateGroup((current) => ({
        ...current,
        members: current.members.map((other) => (other.userId === member.userId ? { ...other, role } : other)),
      }));
    } catch (err) {
      setActionError(`Couldn't change ${member.name}'s role: ${err.message}`);
    }
  }

  function memberActions(member) {
    const roles = group.myRole === "owner" ? ["admin", "member", "read-only"] : ["member", "read-only"];
    return [
      ...roles
        .filter((role) => role !== member.role)
        .map((role) => ({
          label: `Make ${ROLE_LABELS[role].toLowerCase()}`,
          onClick: () => handleRoleChange(member, role),
        })),
      ...(group.myRole === "owner" && member.status === "active"
        ? [{ label: "Make owner", onClick: () => setDialog({ action: "transfer", member }) }]
        : []),
      {
        label: "Remove",
        danger: true,
        onClick: () => setDialog({ action: "remove-member", member }),
      },
    ];
  }

  function canModify(file) {
    return manager || file.ownerId === me;
  }

  async function uploadFiles(chosen) {
    if (chosen.length === 0) return;
    const takenNames = new Set(files.map((file) => file.name));
    setActionError("");
    try {
      for (const file of chosen) {
        const name = uniqueName(file.name, takenNames);
        takenNames.add(name);
        setStatus(`Encrypting with the group key and uploading ${name}...`);
        const uploaded = await uploadGroupFile(group, file, name);
        updateFiles((current) => [...current, uploaded]);
      }
    } catch (err) {
      setActionError(err.message);
    } finally {
      setStatus("");
      refreshProfile().catch(() => {});
    }
  }

  async function copyFromVault(chosen) {
    const takenNames = new Set(files.map((file) => file.name));
    setActionError("");
    try {
      for (const [position, file] of chosen.entries()) {
        const name = uniqueName(file.name, takenNames);
        takenNames.add(name);
        setStatus(`Copying ${position + 1} of ${chosen.length}: re-encrypting ${name} with the group key...`);
        const copied = await copyToGroup(group, file, name);
        updateFiles((current) => [...current, copied]);
      }
    } catch (err) {
      setActionError(err.message);
    } finally {
      setStatus("");
      refreshProfile().catch(() => {});
    }
  }

  async function saveCopy(file, folderId, location) {
    setActionError("");
    setInfo("");
    setStatus(`Re-encrypting ${file.name} with a new key for your vault...`);
    try {
      const saved = await saveToVault(session, file, folderId);
      setInfo(`Saved ${saved.name} in ${location}.`);
      setTimeout(() => setInfo(""), 4000);
    } catch (err) {
      setActionError(`Couldn't save ${file.name} to your vault: ${err.message}`);
    } finally {
      setStatus("");
      refreshProfile().catch(() => {});
    }
  }

  function fileActions(file) {
    const actions = [];
    if (!file.unreadable) {
      if (canPreview(file)) actions.push({ label: "Open in new tab", onClick: () => handleOpen(file) });
      actions.push({ label: "Download", onClick: () => handleDownload(file) });
      actions.push({ label: "Save to my vault...", onClick: () => setDialog({ action: "save-to-vault", file }) });
    }
    if (canModify(file)) {
      if (!file.unreadable) {
        actions.push({ label: "Rename", onClick: () => setDialog({ action: "rename-file", file }) });
        actions.push({ label: "Edit tags", onClick: () => setDialog({ action: "tags", file }) });
        actions.push({
          label: file.expiry ? "Change expiry date" : "Set expiry date",
          onClick: () => setDialog({ action: "expiry", file }),
        });
      }
      actions.push({ label: "Delete", danger: true, onClick: () => setDialog({ action: "delete-file", file }) });
    }
    return actions;
  }

  function uploaderName(file) {
    if (file.ownerId === me) return "you";
    return group.members.find((member) => member.userId === file.ownerId)?.name ?? "a former member";
  }

  const groupActions = [
    ...(manager ? [{ label: "Rename group", onClick: () => setDialog({ action: "rename-group" }) }] : []),
    ...(group.myRole === "owner"
      ? [{ label: "Delete group", danger: true, onClick: () => setDialog({ action: "delete-group" }) }]
      : [{ label: "Leave group", danger: true, onClick: () => setDialog({ action: "leave-group" }) }]),
  ];

  return (
    <div className="vault">
      <div className="group-header">
        <div>
          <h2>{group.name}</h2>
          <p>
            {activeMembers.length} {activeMembers.length === 1 ? "member" : "members"} · {YOUR_ROLE[group.myRole]} ·
            created {formatFullDate(group.createdAt).split(" at")[0]}
          </p>
        </div>
        <div className="toolbar-actions">
          {active && <SortSelect sort={sort} onChange={changeSort} />}
          {active && <ViewToggle view={view} onChange={changeView} />}
          {manager && (
            <button className="secondary with-icon" onClick={() => setDialog({ action: "invite" })}>
              <PlusIcon />
              Invite
            </button>
          )}
          {canUpload && (
            <ItemMenu
              label="upload"
              className="item-menu upload-menu"
              triggerClassName="with-icon"
              disabled={Boolean(status)}
              trigger={
                <>
                  <UploadIcon />
                  Upload
                </>
              }
              items={[
                { label: "From your computer", onClick: () => fileInput.current.click() },
                { label: "From my vault...", onClick: () => setDialog({ action: "from-vault" }) },
              ]}
            />
          )}
          <input
            ref={fileInput}
            type="file"
            multiple
            hidden
            onChange={(event) => {
              const chosen = [...event.target.files];
              event.target.value = "";
              uploadFiles(chosen);
            }}
          />
          {groupActions.length > 0 && <ItemMenu label="the group" items={groupActions} />}
        </div>
      </div>

      {handedOver.length > 0 && (
        <SuccessNotice onClose={() => setHandedOver([])}>
          <strong>Group key sent to {handedOver.join(", ")}.</strong> Your browser encrypted it with their public key,
          so they can now read the group. The server never saw it.
        </SuccessNotice>
      )}
      {keyReplaced && (
        <SuccessNotice onClose={() => setKeyReplaced(false)}>
          <strong>Group key replaced.</strong> Someone left the group, so your browser created a new key and sent it to
          the remaining members. The old key can&apos;t open new files.
        </SuccessNotice>
      )}
      {!active && (
        <div className="notice">
          <LockIcon />
          <p>
            <strong>Waiting for access.</strong> You joined the group, but you don&apos;t have its key yet. An
            owner or admin sends it to you, encrypted with your public key, the next time they open the group.
          </p>
        </div>
      )}
      {active && Boolean(group.needsRotation) && (
        <div className="notice warning">
          <LockIcon />
          <p>
            <strong>Uploads are paused.</strong> Someone left the group, so its key has to be replaced before new
            files are added. This way, they can&apos;t read anything uploaded from now on.
            {!manager && " This happens the next time an owner or admin opens the group."}
          </p>
        </div>
      )}
      {active && group.myRole === "read-only" && (
        <p className="hint">You have read-only access: you can open and download files, but not add or change them.</p>
      )}

      {status && <p className="status">{status}</p>}
      {info && <p className="status">{info}</p>}
      {actionError && <p className="error">{actionError}</p>}

      <div className="group-layout">
        <section>
          {active && (
            <>
              <h3 className="section-label">Shared files · {files.length}</h3>
              {tagCounts.size > 0 && (
                <div className="tag-filter" role="group" aria-label="Filter by tag">
                  <button className={shownTag === null ? "active" : undefined} onClick={() => setActiveTag(null)}>
                    All · {files.length}
                  </button>
                  {[...tagCounts.entries()]
                    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
                    .map(([tag, count]) => (
                      <button
                        key={tag}
                        className={shownTag === tag ? "active" : undefined}
                        aria-pressed={shownTag === tag}
                        onClick={() => setActiveTag(shownTag === tag ? null : tag)}
                      >
                        #{tag} · {count}
                      </button>
                    ))}
                </div>
              )}
              {files.length > 0 ? (
                <FileCollection
                  files={sortItems(shownFiles, sort).map((file) => ({ ...file, uploader: uploaderName(file) }))}
                  view={view}
                  status={status}
                  onOpen={handleOpen}
                  onToggleFavorite={toggleFavorite}
                  actionsFor={fileActions}
                  titleFor={(file) => (file.unreadable ? "This file can't be decrypted" : "")}
                  showUploader
                />
              ) : (
                <div className="empty-drop">
                  <p className="empty-title">No shared files yet</p>
                  <p>
                    {canUpload
                      ? "Upload files from your computer or copy them from your vault: they are encrypted with the group key, so only members can read them."
                      : "Files shared in this group will appear here."}
                  </p>
                </div>
              )}
            </>
          )}
        </section>

        <aside>
          <h3 className="section-label">Members · {group.members.length}</h3>
          <ul className="member-list">
            {[...group.members].sort(byRole).map((member) => (
              <li key={member.userId}>
                <Avatar name={member.name} userId={member.userId === me ? null : member.userId} />
                <span className="member-name">
                  <ClippedText className="nav-label">
                    {member.name}
                    {member.userId === me && " (you)"}
                  </ClippedText>
                  {member.status !== "active" && <span className="member-status">waiting for the key</span>}
                </span>
                <span className="role">{ROLE_LABELS[member.role]}</span>
                {canManageMember(member) && <ItemMenu label={member.name} items={memberActions(member)} />}
              </li>
            ))}
          </ul>

          {manager && invites.length > 0 && (
            <>
              <h3 className="section-label">Pending invites · {invites.length}</h3>
              <ul className="member-list invite-list">
                {invites.map((invite) => (
                  <li key={invite.id}>
                    <span className="member-name">
                      <ClippedText className="nav-label">{invite.email}</ClippedText>
                      <span className="member-status muted">
                        {ROLE_LABELS[invite.role]} · expires {formatFullDate(invite.expiresAt).split(" at")[0]}
                      </span>
                    </span>
                    <ItemMenu
                      label={`invite for ${invite.email}`}
                      items={[
                        { label: "Copy link", onClick: () => copyInviteLink(invite) },
                        {
                          label: "Cancel invite",
                          danger: true,
                          onClick: () => setDialog({ action: "cancel-invite", invite }),
                        },
                      ]}
                    />
                  </li>
                ))}
              </ul>
            </>
          )}

          <GroupActivity key={group.id} groupId={group.id} me={me} files={files} version={state} />
        </aside>
      </div>

      {dialog?.action === "invite" && (
        <InviteDialog group={group} onCreated={reloadInvites} onClose={() => setDialog(null)} />
      )}

      {dialog?.action === "cancel-invite" && (
        <ConfirmDialog
          title="Cancel invite"
          confirmLabel="Cancel invite"
          busyLabel="Cancelling..."
          onConfirm={async () => {
            await cancelInvite(group, dialog.invite.id);
            setState((current) => ({
              ...current,
              invites: current.invites.filter((invite) => invite.id !== dialog.invite.id),
            }));
          }}
          onClose={() => setDialog(null)}
        >
          <p>
            Cancel the invite for <strong>{dialog.invite.email}</strong>? The link stops working immediately.
          </p>
        </ConfirmDialog>
      )}

      {dialog?.action === "remove-member" && (
        <ConfirmDialog
          title="Remove member"
          confirmLabel="Remove"
          busyLabel="Removing..."
          onConfirm={async () => {
            const { member } = dialog;
            await removeMember(group, member);
            updateGroup((current) => ({
              ...current,
              members: current.members.filter((other) => other.userId !== member.userId),
              needsRotation: current.needsRotation || member.status === "active",
            }));
            setReloads((count) => count + 1);
          }}
          onClose={() => setDialog(null)}
        >
          <p>
            Remove <strong>{dialog.member.name}</strong> from the group? They lose access to its files, but keep
            anything they already downloaded.
          </p>
        </ConfirmDialog>
      )}

      {dialog?.action === "transfer" && (
        <ConfirmDialog
          title="Transfer ownership"
          confirmLabel="Transfer"
          busyLabel="Transferring..."
          onConfirm={async () => {
            const { member } = dialog;
            await transferOwnership(group, member);
            const newRoles = { [member.userId]: "owner", [me]: "admin" };
            updateGroup((current) => ({
              ...current,
              myRole: "admin",
              members: current.members.map((other) => ({ ...other, role: newRoles[other.userId] ?? other.role })),
            }));
            setGroups((current) =>
              current?.map((other) => (other.id === group.id ? { ...other, myRole: "admin" } : other)),
            );
          }}
          onClose={() => setDialog(null)}
        >
          <p>
            Make <strong>{dialog.member.name}</strong> the owner of this group? You become an admin, and only the new
            owner can give the group back to you.
          </p>
        </ConfirmDialog>
      )}

      {dialog?.action === "leave-group" && (
        <ConfirmDialog
          title="Leave group"
          confirmLabel="Leave group"
          busyLabel="Leaving..."
          onConfirm={async () => {
            await leaveGroup(session, group);
            setGroups((current) => current?.filter((other) => other.id !== group.id));
            navigate("/vault");
          }}
          onClose={() => setDialog(null)}
        >
          <p>
            Leave <strong>{group.locked ? "this group" : group.name}</strong>? You lose access to its files, and the
            ones you shared stay in the group. To come back, you need a new invitation.
          </p>
        </ConfirmDialog>
      )}

      {dialog?.action === "from-vault" && (
        <VaultPicker
          session={session}
          title={`Copy files from your vault to "${group.name}"`}
          confirmLabel="Copy to group"
          onConfirm={copyFromVault}
          onClose={() => setDialog(null)}
        />
      )}

      {dialog?.action === "save-to-vault" && (
        <SaveToVaultDialog
          session={session}
          file={dialog.file}
          onConfirm={(folderId, location) => saveCopy(dialog.file, folderId, location)}
          onClose={() => setDialog(null)}
        />
      )}

      {dialog?.action === "rename-file" && (
        <RenameDialog
          title="Rename file"
          isFile
          initialName={dialog.file.name}
          takenNames={files.filter((file) => file.id !== dialog.file.id).map((file) => file.name)}
          onSave={async (name) => {
            const renamed = await renameFile(dialog.file, name);
            updateFiles((current) => current.map((file) => (file.id === renamed.id ? renamed : file)));
          }}
          onClose={() => setDialog(null)}
        />
      )}

      {dialog?.action === "tags" && (
        <TagsDialog
          fileName={dialog.file.name}
          initialTags={dialog.file.tags}
          onSave={async (tags) => {
            const updated = await setFileTags(dialog.file, tags);
            updateFiles((current) => current.map((file) => (file.id === updated.id ? updated : file)));
          }}
          onClose={() => setDialog(null)}
        />
      )}

      {dialog?.action === "expiry" && (
        <ExpiryDialog
          file={dialog.file}
          onSave={async (expiry) => {
            const updated = await setFileExpiry(dialog.file, expiry);
            updateFiles((current) => current.map((file) => (file.id === updated.id ? updated : file)));
            refreshReminders();
          }}
          onClose={() => setDialog(null)}
        />
      )}

      {dialog?.action === "delete-file" && (
        <ConfirmDialog
          title="Delete file"
          confirmLabel="Delete"
          busyLabel="Deleting..."
          onConfirm={async () => {
            await deleteFile(dialog.file);
            updateFiles((current) => current.filter((file) => file.id !== dialog.file.id));
            refreshProfile().catch(() => {});
          }}
          onClose={() => setDialog(null)}
        >
          <p>
            Delete <strong>{dialog.file.name}</strong> for everyone in the group? This can&apos;t be undone.
          </p>
        </ConfirmDialog>
      )}

      {dialog?.action === "rename-group" && (
        <RenameDialog
          title="Rename group"
          initialName={group.name}
          onSave={async (name) => {
            const renamed = await renameGroup(group, name);
            setState((current) => ({ ...current, group: renamed }));
            setGroups((current) => current?.map((other) => (other.id === renamed.id ? { ...other, name } : other)));
          }}
          onClose={() => setDialog(null)}
        />
      )}

      {dialog?.action === "delete-group" && (
        <ConfirmDialog
          title="Delete group"
          confirmLabel="Delete group"
          busyLabel="Deleting..."
          onConfirm={async () => {
            await deleteGroup(group);
            setGroups((current) => current?.filter((other) => other.id !== group.id));
            refreshProfile().catch(() => {});
            navigate("/vault");
          }}
          onClose={() => setDialog(null)}
        >
          <p>
            Delete <strong>{group.name}</strong>? All its {files.length} shared{" "}
            {files.length === 1 ? "file is" : "files are"} deleted for every member, and the group disappears for
            everyone. This can&apos;t be undone.
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}
