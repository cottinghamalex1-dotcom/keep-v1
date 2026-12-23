import { useEffect, useRef, useState } from "react";
import {
  Archive,
  ArrowLeft,
  Inbox,
  Mail,
  MailOpen,
  Paperclip,
  RefreshCw,
  Search,
  Send,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { keepCommerceRequest } from "@/lib/keep-commerce-client";
import type { KeepSession } from "@/lib/keep-cloud";
import "./keep-admin-inbox.css";

const categories = ["General", "Suppliers", "Customer support", "Partnerships"] as const;
const folders = [
  { id: "inbox", label: "Inbox", icon: Inbox },
  { id: "unread", label: "Unread", icon: Mail },
  { id: "archived", label: "Archived", icon: Archive },
  { id: "trash", label: "Trash", icon: Trash2 },
] as const;
type Folder = (typeof folders)[number]["id"];
type Summary = {
  id: string;
  sender: string;
  subject: string;
  preview: string;
  received_at: string;
  read_at: string | null;
  archived_at: string | null;
  trashed_at: string | null;
  category: string;
  attachment_count: number;
};
type Message = Omit<Summary, "preview" | "attachment_count"> & {
  body: string;
  reply_address: string | null;
  recipients: string[];
  attachments: { id: string; filename: string; size: number | null; saved: boolean }[];
};
type Reply = { id: string; recipient: string; body: string; status: string; created_at: string };
type RowResult = { rows: Summary[]; unread: number };
type Status = {
  configured: boolean;
  replyEnabled: boolean;
  replyAttachmentsEnabled?: boolean;
  hasReceived: boolean;
};
type Session = () => Promise<KeepSession>;
const maxReplyBytes = 15 * 1024 * 1024;
const maxReplyFiles = 20;
const fileSize = (size: number) =>
  size >= 1024 * 1024
    ? (size / (1024 * 1024)).toFixed(1) + " MB"
    : (size === 0 ? 0 : Math.max(1, Math.round(size / 1024))) + " KB";
const encodeFile = (file: File) =>
  new Promise<{ filename: string; content: string }>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () =>
      reject(new Error("Could not read " + file.name + ". Please select the file again."));
    reader.onabort = () => reject(new Error("File reading was interrupted."));
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== "string" || !result.includes(",")) {
        reject(new Error("Could not encode " + file.name));
        return;
      }
      resolve({ filename: file.name, content: result.slice(result.indexOf(",") + 1) });
    };
    reader.readAsDataURL(file);
  });
const date = (value: string) => new Date(value).toLocaleString();
const compactDate = (value: string) => {
  const time = new Date(value),
    now = new Date();
  return time.toDateString() === now.toDateString()
    ? time.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    : time.toLocaleDateString([], {
        month: "short",
        day: "numeric",
        ...(time.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
      });
};
const senderName = (sender: string) =>
  sender
    .replace(/\s*<[^>]+>\s*$/, "")
    .replace(/^"|"$/g, "")
    .trim() || sender;
type MessageChanges = Partial<Pick<Message, "read_at" | "archived_at" | "trashed_at" | "category">>;
const rpc = (session: KeepSession, args: Record<string, unknown>) =>
  keepCommerceRequest<RowResult>("/rest/v1/rpc/keep_inbox_list", session, {
    method: "POST",
    body: JSON.stringify(args),
  });
const action = <T,>(session: KeepSession, body: Record<string, unknown>) =>
  keepCommerceRequest<T>("/functions/v1/keep-inbox", session, {
    method: "POST",
    body: JSON.stringify(body),
  });
export const inboxUnread = async (session: KeepSession) =>
  (
    await keepCommerceRequest<RowResult>("/rest/v1/rpc/keep_inbox_list?p_filter=unread", session, {
      cache: "no-store",
    })
  ).unread;

export function KeepAdminInbox({
  verifiedSession,
  onUnread,
  refresh,
}: {
  verifiedSession: Session;
  onUnread: (count: number) => void;
  refresh: number;
}) {
  const [filter, setFilter] = useState<Folder>("inbox"),
    [category, setCategory] = useState(""),
    [search, setSearch] = useState(""),
    [page, setPage] = useState(0);
  const [rows, setRows] = useState<Summary[]>([]),
    [selected, setSelected] = useState<Message | null>(null),
    [replies, setReplies] = useState<Reply[]>([]);
  const [status, setStatus] = useState<Status | null>(null),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [sentNotice, setSentNotice] = useState("");
  const [draft, setDraft] = useState(""),
    [next, setNext] = useState(false),
    [reload, setReload] = useState(0);
  const [files, setFiles] = useState<File[]>([]);
  const [checked, setChecked] = useState<string[]>([]),
    [notice, setNotice] = useState<{ text: string; undo?: string[] } | null>(null);
  const [unread, setUnread] = useState(0);
  const bulkCheckbox = useRef<HTMLInputElement>(null);
  const selectedCount = checked.filter((id) => rows.some((row) => row.id === id)).length;
  const allChecked = rows.length > 0 && selectedCount === rows.length;
  const folderLabel = folders.find((item) => item.id === filter)?.label || "Inbox";
  useEffect(() => {
    if (bulkCheckbox.current) bulkCheckbox.current.indeterminate = selectedCount > 0 && !allChecked;
  }, [selectedCount, allChecked, selected]);
  const fileInput = useRef<HTMLInputElement>(null);
  const fileBytes = files.reduce((sum, file) => sum + file.size, 0);
  const addFiles = (incoming: FileList | File[]) => {
    const nextFiles = [...files, ...Array.from(incoming)];
    if (nextFiles.length > maxReplyFiles) {
      setError("Attach up to 20 files per reply.");
      return;
    }
    if (
      nextFiles.some(
        (file) =>
          !file.size ||
          !file.name.trim() ||
          file.name.length > 255 ||
          /[\\/\x00-\x1f\x7f]/.test(file.name),
      )
    ) {
      setError("Select non-empty files with valid filenames.");
      return;
    }
    if (nextFiles.reduce((sum, file) => sum + file.size, 0) > maxReplyBytes) {
      setError("Attachments must total 15 MB or less.");
      return;
    }
    setFiles(nextFiles);
    setError("");
  };
  const sessionRef = useRef(verifiedSession),
    unreadRef = useRef(onUnread);
  sessionRef.current = verifiedSession;
  unreadRef.current = onUnread;
  const selectionVersion = useRef(0);
  const fetchRows = async () => {
    const s = await sessionRef.current();
    return rpc(s, {
      p_filter: filter,
      p_category: category,
      p_search: search.trim(),
      p_offset: page * 50,
    });
  };
  const refreshRows = () => {
    setLoading(true);
    setReload((n) => n + 1);
  };
  useEffect(() => {
    let active = true;
    let sequence = 0;
    setLoading(true);
    const fetchPage = async (showLoading: boolean) => {
      const seq = ++sequence;
      if (showLoading) setLoading(true);
      try {
        const result = await fetchRows();
        if (active && seq === sequence) {
          if (result.rows.length)
            setStatus((previous) => (previous ? { ...previous, hasReceived: true } : previous));
          setRows(result.rows.slice(0, 50));
          setNext(result.rows.length > 50);
          setUnread(result.unread);
          unreadRef.current(result.unread);
          setChecked((old) =>
            old.filter((id) => result.rows.slice(0, 50).some((row) => row.id === id)),
          );
        }
      } catch (e) {
        if (active && seq === sequence)
          setError(e instanceof Error ? e.message : "Could not load email.");
      } finally {
        if (active && seq === sequence) setLoading(false);
      }
    };
    const delay = window.setTimeout(() => void fetchPage(true), search ? 250 : 0);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void fetchPage(false);
    }, 15000);
    return () => {
      active = false;
      window.clearTimeout(delay);
      window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, category, search, page, reload, refresh]);
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const result = await action<Status>(await sessionRef.current(), { action: "status" });
        if (active) setStatus(result);
      } catch {
        if (active) setStatus(null);
      }
    })();
    return () => {
      active = false;
    };
  }, [refresh, reload]);
  const fetchReplies = (s: KeepSession, id: string) =>
    keepCommerceRequest<Reply[]>(
      "/rest/v1/keep_inbox_replies?select=id,recipient,body,status,created_at&message_id=eq." +
        id +
        "&order=created_at.asc",
      s,
    );
  const update = async (s: KeepSession, id: string, changes: MessageChanges) => {
    const [result] = await keepCommerceRequest<Message[]>(
      "/rest/v1/keep_inbox_messages?id=eq." + id + "&select=*",
      s,
      {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify(changes),
      },
    );
    if (!result) throw new Error("Email could not be updated.");
    return result;
  };
  const open = async (row: Pick<Summary, "id">) => {
    if (busy) return;
    if (
      (draft.trim() || files.length) &&
      selected?.id !== row.id &&
      !window.confirm("Discard your unsent reply and attachments?")
    )
      return;
    const version = ++selectionVersion.current;
    setBusy(true);
    setError("");
    setSentNotice("");
    if (selected?.id !== row.id) {
      setDraft("");
      setFiles([]);
    }
    try {
      const s = await sessionRef.current();
      const [messages, history] = await Promise.all([
        keepCommerceRequest<Message[]>("/rest/v1/keep_inbox_messages?select=*&id=eq." + row.id, s),
        fetchReplies(s, row.id),
      ]);
      let message = messages[0];
      if (!message) throw new Error("Email not found.");
      if (!message.read_at && !message.trashed_at) {
        message = await update(s, row.id, { read_at: new Date().toISOString() });
        refreshRows();
      }
      if (version === selectionVersion.current) {
        setSelected(message);
        setReplies(history);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not open email.");
    } finally {
      setBusy(false);
    }
  };
  const discardDraft = () =>
    (!draft.trim() && !files.length) ||
    window.confirm("Discard your unsent reply and attachments?");
  const closeDetail = () => {
    selectionVersion.current++;
    setSelected(null);
    setReplies([]);
    setDraft("");
    setFiles([]);
    setSentNotice("");
  };
  const leaveDetail = () => {
    if (busy || !discardDraft()) return;
    closeDetail();
  };
  const chooseFolder = (value: Folder) => {
    if (busy || value === filter) return;
    if (selected && !discardDraft()) return;
    closeDetail();
    setChecked([]);
    setError("");
    setLoading(true);
    setFilter(value);
    setPage(0);
  };
  const move = async (ids: string[], changes: MessageChanges, label: string, undo?: string[]) => {
    if (!ids.length || busy) return;
    const movingSelected = !!selected && ids.includes(selected.id);
    if (movingSelected && !discardDraft()) return;
    setBusy(true);
    setError("");
    setNotice(null);
    try {
      const s = await sessionRef.current();
      // Use one atomic, scoped update. Never use DELETE: email/reply history and attachments are retained.
      const query =
        ids.length === 1
          ? "id=eq." + encodeURIComponent(ids[0]!)
          : "id=in.(" + ids.map(encodeURIComponent).join(",") + ")";
      const updated = await keepCommerceRequest<{ id: string }[]>(
        "/rest/v1/keep_inbox_messages?" + query + "&select=id",
        s,
        {
          method: "PATCH",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify(changes),
        },
      );
      if (updated.length !== ids.length || ids.some((id) => !updated.some((row) => row.id === id)))
        throw new Error("Not every email could be updated. Refresh and try again.");
      if (movingSelected) closeDetail();
      setChecked([]);
      setNotice({ text: label, ...(undo ? { undo } : {}) });
      // The next authoritative page supplies the global unread count and any newly visible rows.
      if (page > 0 && rows.length <= ids.filter((id) => rows.some((row) => row.id === id)).length)
        setPage((p) => p - 1);
      refreshRows();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not move email.");
      refreshRows();
    } finally {
      setBusy(false);
    }
  };
  const moveToTrash = (ids: string[]) =>
    move(
      ids,
      { trashed_at: new Date().toISOString() },
      ids.length === 1 ? "Email moved to Trash." : `${ids.length} emails moved to Trash.`,
      ids,
    );
  const restoreFromTrash = (ids: string[]) =>
    move(
      ids,
      { trashed_at: null },
      ids.length === 1
        ? "Email restored to its previous folder."
        : `${ids.length} emails restored to their previous folders.`,
    );
  const patch = async (changes: MessageChanges) => {
    if (!selected || busy) return;
    setBusy(true);
    setError("");
    try {
      setSelected(await update(await sessionRef.current(), selected.id, changes));
      refreshRows();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update email.");
    } finally {
      setBusy(false);
    }
  };
  const send = async () => {
    if (
      !selected ||
      selected.trashed_at ||
      busy ||
      (!draft.trim() && !files.length) ||
      !selected.reply_address ||
      !status?.replyEnabled ||
      (files.length && !status.replyAttachmentsEnabled)
    )
      return;
    // Explicit recipient confirmation prevents accidental replies to forwarded/spam messages.
    if (
      !window.confirm(
        "Send this reply from support@mykeepcard.com to " +
          selected.reply_address +
          (files.length ? " with " + files.length + " attachment(s)" : "") +
          "?",
      )
    )
      return;
    const requestId = crypto.randomUUID();
    setBusy(true);
    setError("");
    setSentNotice("");
    let attachments: { filename: string; content: string }[];
    try {
      attachments = await Promise.all(files.map(encodeFile));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read attachments.");
      setBusy(false);
      return;
    }
    try {
      const s = await sessionRef.current();
      const result = await action<{ status: string }>(s, {
        action: "reply",
        messageId: selected.id,
        requestId,
        body: draft,
        attachments,
      });
      setReplies(await fetchReplies(s, selected.id));
      if (result.status === "sent") {
        setDraft("");
        setFiles([]);
        setSentNotice("Reply accepted for delivery.");
      } else if (result.status === "failed")
        setError("The provider rejected this reply. Review the status before trying again.");
      else {
        setDraft("");
        setFiles([]);
        setError(
          "Delivery could not be confirmed. Check sent email in Resend before sending again.",
        );
      }
    } catch {
      setError(
        "Delivery could not be confirmed. Refresh this message and check sent email before retrying.",
      );
      setDraft("");
      setFiles([]);
    } finally {
      setBusy(false);
    }
  };
  const download = async (item: Message["attachments"][number]) => {
    if (!selected || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await action<{ url: string }>(await sessionRef.current(), {
        action: "attachment",
        messageId: selected.id,
        attachmentId: item.id,
      });
      const link = document.createElement("a");
      link.href = result.url;
      link.rel = "noreferrer";
      link.download = item.filename;
      link.click();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not retrieve attachment.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="keep-admin-section keep-inbox" aria-labelledby="mail-inbox-heading">
      <div className="keep-admin-section-heading">
        <span className="keep-admin-icon">
          <Inbox size={22} />
        </span>
        <div>
          <h2 id="mail-inbox-heading">Inbox</h2>
          <p>support@mykeepcard.com</p>
        </div>
      </div>
      <div className="keep-inbox-status">
        <span>
          {status?.configured
            ? status.hasReceived
              ? "Connected · incoming mail"
              : "Receiving credentials configured · awaiting first incoming delivery"
            : "Incoming routing is not verified. Your existing mailbox remains the source of truth."}
        </span>
      </div>
      {error && (
        <p className="keep-admin-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <div className="keep-inbox-notice" role="status">
          <span>{notice.text}</span>
          {notice.undo && (
            <button
              type="button"
              className="keep-admin-button"
              disabled={busy}
              onClick={() => void restoreFromTrash(notice.undo!)}
            >
              <Undo2 size={15} /> Undo
            </button>
          )}
          <button
            type="button"
            className="keep-inbox-icon-button"
            aria-label="Dismiss notification"
            onClick={() => setNotice(null)}
          >
            <X size={17} />
          </button>
        </div>
      )}
      <div className="keep-inbox-layout">
        <nav className="keep-inbox-folders" aria-label="Email folders">
          {folders.map(({ id, label, icon: Icon }) => (
            <button
              className="keep-inbox-folder"
              aria-pressed={filter === id}
              aria-label={label + " folder"}
              key={id}
              disabled={busy}
              onClick={() => chooseFolder(id)}
            >
              <Icon size={18} />
              <span>{label}</span>
              {id === "inbox" && unread > 0 && (
                <span className="keep-inbox-folder-count">{unread}</span>
              )}
            </button>
          ))}
        </nav>
        {!selected ? (
          <div className="keep-admin-panel keep-inbox-list" aria-label="Messages">
            <div className="keep-inbox-searchbar">
              <label className="keep-admin-search">
                <Search size={19} />
                <span className="sr-only">Search email</span>
                <input
                  className="keep-admin-field"
                  placeholder="Search mail"
                  value={search}
                  disabled={busy}
                  onChange={(e) => {
                    setLoading(true);
                    setSearch(e.target.value);
                    setChecked([]);
                    setPage(0);
                  }}
                />
              </label>
              <label className="keep-inbox-category">
                <span className="sr-only">Category</span>
                <select
                  className="keep-admin-field"
                  value={category}
                  disabled={busy}
                  onChange={(e) => {
                    setLoading(true);
                    setCategory(e.target.value);
                    setChecked([]);
                    setPage(0);
                  }}
                >
                  <option value="">All categories</option>
                  {categories.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="keep-inbox-list-toolbar">
              <label className="keep-inbox-checkbox">
                <input
                  ref={bulkCheckbox}
                  type="checkbox"
                  aria-label="Select all messages on this page"
                  checked={allChecked}
                  disabled={busy || loading || !rows.length}
                  onChange={() => setChecked(allChecked ? [] : rows.map((row) => row.id))}
                />
              </label>
              {selectedCount > 0 ? (
                <>
                  <span className="keep-inbox-selection-count">{selectedCount} selected</span>
                  {filter === "trash" ? (
                    <button
                      className="keep-inbox-icon-button"
                      aria-label="Restore selected emails"
                      title="Restore selected emails"
                      disabled={busy || loading}
                      onClick={() => void restoreFromTrash(checked)}
                    >
                      <Undo2 size={18} />
                    </button>
                  ) : (
                    <>
                      <button
                        className="keep-inbox-icon-button"
                        aria-label="Move selected emails to Trash"
                        title="Move selected emails to Trash"
                        disabled={busy || loading}
                        onClick={() => void moveToTrash(checked)}
                      >
                        <Trash2 size={18} />
                      </button>
                      {filter !== "archived" && (
                        <button
                          className="keep-inbox-icon-button"
                          aria-label="Archive selected emails"
                          title="Archive selected emails"
                          disabled={busy || loading}
                          onClick={() =>
                            void move(
                              checked,
                              { archived_at: new Date().toISOString() },
                              `${selectedCount} email${selectedCount === 1 ? "" : "s"} archived.`,
                            )
                          }
                        >
                          <Archive size={18} />
                        </button>
                      )}
                    </>
                  )}
                </>
              ) : (
                <button
                  className="keep-inbox-icon-button"
                  aria-label="Refresh inbox"
                  title="Refresh"
                  disabled={loading || busy}
                  onClick={() => {
                    setError("");
                    refreshRows();
                  }}
                >
                  <RefreshCw size={18} />
                </button>
              )}
              <span className="keep-inbox-list-range">
                {rows.length ? `${page * 50 + 1}–${page * 50 + rows.length}` : folderLabel}
              </span>
            </div>
            {filter === "trash" && (
              <p className="keep-inbox-trash-info">
                Emails in Trash can be restored. They are not permanently deleted from Keep or the
                original mailbox.
              </p>
            )}
            {loading ? (
              <p className="keep-inbox-empty">Loading mail…</p>
            ) : rows.length === 0 ? (
              <div className="keep-inbox-empty">
                <Mail size={25} />
                <strong>
                  {search
                    ? "No results for your search"
                    : filter === "trash"
                      ? "Trash is empty"
                      : filter === "archived"
                        ? "No archived emails"
                        : filter === "unread"
                          ? "You’re all caught up"
                          : "Your inbox is empty"}
                </strong>
              </div>
            ) : (
              rows.map((row) => (
                <div
                  className={
                    "keep-inbox-row " +
                    (!row.read_at ? "unread " : "") +
                    (checked.includes(row.id) ? "selected" : "")
                  }
                  key={row.id}
                >
                  <label className="keep-inbox-checkbox">
                    <input
                      type="checkbox"
                      aria-label={"Select " + (row.subject || "(No subject)")}
                      checked={checked.includes(row.id)}
                      disabled={busy}
                      onChange={() =>
                        setChecked((old) =>
                          old.includes(row.id)
                            ? old.filter((id) => id !== row.id)
                            : [...old, row.id],
                        )
                      }
                    />
                  </label>
                  <button
                    type="button"
                    className="keep-inbox-row-open"
                    disabled={busy}
                    onClick={() => void open(row)}
                  >
                    <span className="keep-inbox-sender" title={row.sender}>
                      {!row.read_at && <span className="keep-inbox-dot" aria-label="Unread" />}
                      {senderName(row.sender)}
                    </span>
                    <span className="keep-inbox-row-content">
                      <strong>{row.subject || "(No subject)"}</strong>
                      <span className="keep-inbox-preview-line">
                        <span className="keep-inbox-preview">
                          {row.preview || "No text preview"}
                        </span>
                        {row.category !== "General" && (
                          <span className="keep-inbox-row-category">{row.category}</span>
                        )}
                      </span>
                    </span>
                    <span className="keep-inbox-row-meta">
                      {row.attachment_count > 0 && (
                        <Paperclip size={15} aria-label={`${row.attachment_count} attachments`} />
                      )}
                      <time dateTime={row.received_at}>{compactDate(row.received_at)}</time>
                    </span>
                  </button>
                  {filter === "trash" ? (
                    <button
                      type="button"
                      className="keep-inbox-icon-button keep-inbox-row-action"
                      aria-label={"Restore " + (row.subject || "(No subject)")}
                      title="Restore"
                      disabled={busy}
                      onClick={() => void restoreFromTrash([row.id])}
                    >
                      <Undo2 size={18} />
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="keep-inbox-icon-button keep-inbox-row-action"
                      aria-label={"Move to Trash: " + (row.subject || "(No subject)")}
                      title="Move to Trash"
                      disabled={busy}
                      onClick={() => void moveToTrash([row.id])}
                    >
                      <Trash2 size={18} />
                    </button>
                  )}
                </div>
              ))
            )}
            {(page > 0 || next) && (
              <div className="keep-inbox-pagination">
                <button
                  className="keep-admin-button"
                  disabled={!page || loading || busy}
                  onClick={() => {
                    setChecked([]);
                    setPage((p) => p - 1);
                  }}
                >
                  Previous
                </button>
                <span>Page {page + 1}</span>
                <button
                  className="keep-admin-button"
                  disabled={!next || loading || busy}
                  onClick={() => {
                    setChecked([]);
                    setPage((p) => p + 1);
                  }}
                >
                  Next
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="keep-admin-panel keep-inbox-detail">
            <div className="keep-inbox-tools keep-inbox-detail-toolbar">
              <button
                className="keep-inbox-icon-button"
                aria-label={"Back to " + folderLabel}
                title={"Back to " + folderLabel}
                disabled={busy}
                onClick={leaveDetail}
              >
                <ArrowLeft size={20} />
              </button>
              <button
                className="keep-inbox-icon-button"
                aria-label="Refresh email"
                title="Refresh email"
                disabled={busy}
                onClick={() => {
                  refreshRows();
                  void open(selected);
                }}
              >
                <RefreshCw size={17} />
              </button>
              {selected.trashed_at ? (
                <button
                  className="keep-admin-button"
                  disabled={busy}
                  onClick={() => void restoreFromTrash([selected.id])}
                >
                  <Undo2 size={16} /> Restore
                </button>
              ) : (
                <>
                  <button
                    className="keep-inbox-icon-button"
                    aria-label={selected.archived_at ? "Move to Inbox" : "Archive email"}
                    title={selected.archived_at ? "Move to Inbox" : "Archive"}
                    disabled={busy}
                    onClick={() =>
                      void move(
                        [selected.id],
                        { archived_at: selected.archived_at ? null : new Date().toISOString() },
                        selected.archived_at ? "Email moved to Inbox." : "Email archived.",
                      )
                    }
                  >
                    <Archive size={19} />
                  </button>
                  <button
                    className="keep-inbox-icon-button"
                    aria-label="Move email to Trash"
                    title="Move to Trash"
                    disabled={busy}
                    onClick={() => void moveToTrash([selected.id])}
                  >
                    <Trash2 size={19} />
                  </button>
                  <button
                    className="keep-inbox-icon-button"
                    aria-label={selected.read_at ? "Mark unread" : "Mark read"}
                    title={selected.read_at ? "Mark unread" : "Mark read"}
                    disabled={busy}
                    onClick={() =>
                      void patch({ read_at: selected.read_at ? null : new Date().toISOString() })
                    }
                  >
                    {selected.read_at ? <Mail size={19} /> : <MailOpen size={19} />}
                  </button>
                  <label className="keep-inbox-category">
                    <span className="sr-only">Message category</span>
                    <select
                      className="keep-admin-field"
                      value={selected.category}
                      disabled={busy}
                      onChange={(e) => void patch({ category: e.target.value })}
                    >
                      {categories.map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                  </label>
                </>
              )}
            </div>
            <div className="keep-inbox-header">
              <h3>{selected.subject || "(No subject)"}</h3>
              <div className="keep-inbox-from">
                <span className="keep-inbox-avatar" aria-hidden="true">
                  {senderName(selected.sender).charAt(0).toUpperCase() || "?"}
                </span>
                <div>
                  <strong>{selected.sender}</strong>
                  <p>To: {selected.recipients.join(", ") || "support@mykeepcard.com"}</p>
                  <p>Reply to: {selected.reply_address || "No valid reply address"}</p>
                </div>
                <time dateTime={selected.received_at}>{date(selected.received_at)}</time>
              </div>
            </div>
            <div className="keep-inbox-body">{selected.body || "(No text content)"}</div>
            {!!selected.attachments.length && (
              <div className="keep-inbox-attachments">
                <strong>Attachments</strong>
                {selected.attachments.map((item) => (
                  <button
                    key={item.id}
                    className="keep-admin-button"
                    disabled={busy || !item.saved}
                    title={item.saved ? "Download attachment" : "Retrieve from original mailbox"}
                    onClick={() => void download(item)}
                  >
                    <Paperclip size={15} />
                    {item.filename}
                    {!item.saved ? " — original mailbox only" : ""}
                  </button>
                ))}
                <small>Attachments are untrusted files. Open only if you trust the sender.</small>
              </div>
            )}
            {replies.map((reply) => (
              <div key={reply.id} className="keep-inbox-reply-history">
                <small>
                  Keep → {reply.recipient} · {date(reply.created_at)} · {reply.status}
                </small>
                <p>{reply.body}</p>
              </div>
            ))}
            {!selected.trashed_at && (
              <div className="keep-inbox-compose">
                <label className="keep-admin-field-label" htmlFor="keep-inbox-reply">
                  Reply from support@mykeepcard.com
                </label>
                <textarea
                  id="keep-inbox-reply"
                  className="keep-admin-field"
                  rows={5}
                  placeholder="Write your reply…"
                  value={draft}
                  disabled={busy || !status?.replyEnabled || !selected.reply_address}
                  onChange={(e) => setDraft(e.target.value)}
                  maxLength={50000}
                />
                <input
                  ref={fileInput}
                  type="file"
                  multiple
                  hidden
                  aria-label="Choose email attachments"
                  disabled={
                    busy ||
                    !status?.replyEnabled ||
                    !status?.replyAttachmentsEnabled ||
                    !selected.reply_address
                  }
                  onChange={(e) => {
                    if (e.target.files) addFiles(e.target.files);
                    e.target.value = "";
                  }}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    className="keep-admin-button"
                    disabled={
                      busy ||
                      !status?.replyEnabled ||
                      !status?.replyAttachmentsEnabled ||
                      !selected.reply_address
                    }
                    onClick={() => fileInput.current?.click()}
                  >
                    <Paperclip size={15} /> Attach files
                  </button>
                  <span className="text-xs text-muted-foreground">
                    {status?.replyAttachmentsEnabled
                      ? "Up to 15 MB total · " + fileSize(fileBytes) + " selected"
                      : "Attachment service unavailable"}
                  </span>
                </div>
                {!!files.length && (
                  <div className="w-full flex flex-col gap-2" aria-label="Selected attachments">
                    {files.map((file, index) => (
                      <div
                        key={index}
                        className="flex min-w-0 items-center gap-2 rounded-lg border p-2"
                      >
                        <Paperclip size={15} aria-hidden="true" />
                        <span className="min-w-0 flex-1 break-all text-sm">{file.name}</span>
                        <small className="shrink-0 text-muted-foreground">
                          {fileSize(file.size)}
                        </small>
                        <button
                          type="button"
                          className="keep-admin-button shrink-0"
                          aria-label={"Remove " + file.name}
                          disabled={busy}
                          onClick={() => setFiles((old) => old.filter((_, i) => i !== index))}
                        >
                          <X size={15} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <button
                  className="keep-admin-button keep-admin-button--primary"
                  disabled={
                    busy ||
                    (!draft.trim() && !files.length) ||
                    !status?.replyEnabled ||
                    !selected.reply_address ||
                    (!!files.length && !status.replyAttachmentsEnabled)
                  }
                  onClick={() => void send()}
                >
                  <Send size={15} /> Send reply
                </button>
                {sentNotice && <p role="status">{sentNotice}</p>}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
