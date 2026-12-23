import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KeepAdminInbox } from "@/components/keep-admin-inbox";
import type { KeepSession } from "@/lib/keep-cloud";

const mock = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("@/lib/keep-commerce-client", () => ({ keepCommerceRequest: mock.request }));
const session = { access_token: "synthetic", user: { id: "admin" } } as KeepSession;
const date = "2026-12-04T20:00:00Z";
function message(id: string, subject: string, archived_at: string | null = null) {
  return {
    id,
    sender: "Example Vendor <vendor@example.invalid>",
    subject,
    preview: "Synthetic quote",
    body: "Synthetic quote",
    received_at: date,
    read_at: null as string | null,
    archived_at,
    trashed_at: null as string | null,
    category: "Suppliers",
    attachment_count: 1,
    attachments: [{ id: "attach", filename: "quote.pdf", size: 100, saved: true }],
    reply_address: "vendor@example.invalid",
    recipients: ["support@mykeepcard.com"],
  };
}
let messages: ReturnType<typeof message>[],
  unread: ReturnType<typeof vi.fn<(count: number) => void>>,
  failMove: boolean;
const requests: unknown[] = [];
function mount() {
  return render(
    <KeepAdminInbox verifiedSession={async () => session} onUnread={unread} refresh={0} />,
  );
}
beforeEach(() => {
  vi.clearAllMocks();
  requests.length = 0;
  unread = vi.fn<(count: number) => void>();
  failMove = false;
  messages = [
    message("id-1", "First quote"),
    message("id-2", "Second quote"),
    message("id-3", "Old quote", date),
  ];
  mock.request.mockImplementation(
    async (path: string, _session: KeepSession, options?: RequestInit) => {
      let body = JSON.parse(String(options?.body || "{}"));
      requests.push({ path, body, method: options?.method });
      if (path.includes("keep_inbox_list")) {
        const rows = messages
          .filter((m) =>
            body.p_filter === "trash"
              ? m.trashed_at
              : !m.trashed_at &&
                (body.p_filter === "archived"
                  ? m.archived_at
                  : !m.archived_at && (body.p_filter !== "unread" || !m.read_at)),
          )
          .filter(
            (m) => !body.p_search || m.subject.toLowerCase().includes(body.p_search.toLowerCase()),
          );
        return {
          rows,
          unread: messages.filter((m) => !m.trashed_at && !m.archived_at && !m.read_at).length,
        };
      }
      if (path.includes("keep-inbox"))
        return {
          configured: true,
          hasReceived: true,
          replyEnabled: true,
          replyAttachmentsEnabled: true,
        };
      if (path.includes("keep_inbox_replies"))
        return [
          {
            id: "reply",
            recipient: "vendor@example.invalid",
            body: "Previous reply",
            status: "sent",
            created_at: date,
          },
        ];
      if (path.includes("keep_inbox_messages")) {
        const ids =
          path.match(/id=eq\.([^&]+)/)?.[1]?.split(",") ||
          path.match(/id=in\.\(([^)]+)\)/)?.[1]?.split(",") ||
          [];
        const selection = messages.filter((m) => ids.includes(m.id));
        if (options?.method === "PATCH") {
          if (failMove && Object.hasOwn(body, "trashed_at")) throw new Error("Update denied");
          selection.forEach((m) => Object.assign(m, body));
        }
        return selection.map((m) => ({ ...m }));
      }
      throw Error("Unexpected request: " + path);
    },
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
describe("Keep admin mailbox folders", () => {
  it("trashes one unread email, updates counts, and restores with Undo without deleting content", async () => {
    mount();
    await screen.findByRole("button", { name: /First quote Synthetic quote/ });
    fireEvent.click(screen.getByRole("button", { name: "Move to Trash: First quote" }));
    expect(await screen.findByText("Email moved to Trash.")).toBeTruthy();
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /First quote Synthetic quote/ })).toBeNull(),
    );
    expect(messages[0]!.body).toBe("Synthetic quote");
    expect(messages[0]!.attachments).toHaveLength(1);
    expect(messages[0]!.read_at).toBeNull();
    await waitFor(() => expect(unread).toHaveBeenLastCalledWith(1));
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(await screen.findByRole("button", { name: /First quote Synthetic quote/ })).toBeTruthy();
    await waitFor(() => expect(unread).toHaveBeenLastCalledWith(2));
    expect(requests.some((r) => (r as { method?: string }).method === "DELETE")).toBe(false);
  });
  it("supports bulk selection and restore, including preserving an archived email's folder", async () => {
    mount();
    await screen.findByRole("button", { name: /First quote Synthetic quote/ });
    fireEvent.click(screen.getByRole("checkbox", { name: "Select all messages on this page" }));
    fireEvent.click(screen.getByRole("button", { name: "Move selected emails to Trash" }));
    expect(await screen.findByText("2 emails moved to Trash.")).toBeTruthy();
    await screen.findByText("Your inbox is empty");
    fireEvent.click(screen.getByRole("button", { name: "Archived folder" }));
    fireEvent.click(await screen.findByRole("button", { name: "Move to Trash: Old quote" }));
    await screen.findByText("No archived emails");
    fireEvent.click(screen.getByRole("button", { name: "Trash folder" }));
    await screen.findByRole("button", { name: "Restore Old quote" });
    fireEvent.click(screen.getByRole("checkbox", { name: "Select all messages on this page" }));
    fireEvent.click(screen.getByRole("button", { name: "Restore selected emails" }));
    await screen.findByText("Trash is empty");
    expect(messages[2]!.archived_at).toBe(date);
    expect(messages.every((m) => m.trashed_at === null)).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Archived folder" }));
    await screen.findByRole("button", { name: /Old quote Synthetic quote/ });
  });
  it("opens the detail view, preserves unsent draft when declining Trash, and shows reply history in Trash", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    mount();
    fireEvent.click(await screen.findByRole("button", { name: /First quote Synthetic quote/ }));
    await screen.findByRole("heading", { name: "First quote" });
    expect(screen.getByText("Previous reply")).toBeTruthy();
    fireEvent.change(screen.getByRole("textbox", { name: /Reply from/ }), {
      target: { value: "Draft" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Move email to Trash" }));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(messages[0]!.trashed_at).toBeNull();
    expect(screen.getByRole("textbox", { name: /Reply from/ })).toHaveValue("Draft");
    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Move email to Trash" }));
    await screen.findByText("Email moved to Trash.");
    fireEvent.click(screen.getByRole("button", { name: "Trash folder" }));
    fireEvent.click(await screen.findByRole("button", { name: /First quote Synthetic quote/ }));
    await screen.findByRole("heading", { name: "First quote" });
    expect(screen.getByText("Previous reply")).toBeTruthy();
    expect(screen.getByRole("button", { name: /quote.pdf/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Send reply" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Restore" }));
    await screen.findByText("Trash is empty");
  });
  it("does not report a successful removal if the backend rejects it", async () => {
    failMove = true;
    mount();
    await screen.findByRole("button", { name: /First quote Synthetic quote/ });
    fireEvent.click(screen.getByRole("button", { name: "Move to Trash: First quote" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Update denied");
    expect(await screen.findByRole("button", { name: /First quote Synthetic quote/ })).toBeTruthy();
    expect(screen.queryByText("Email moved to Trash.")).toBeNull();
  });
});
