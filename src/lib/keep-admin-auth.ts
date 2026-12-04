import { activeKeepSession, readKeepSession, type KeepSession } from "@/lib/keep-cloud";

export const ADMIN_SESSION_KEY = "keep-admin-session-v1";
const endpoint = "https://lwkzhpwugtosbidxvdcr.supabase.co";
const apikey = "sb_publishable_K8_SWJByLhV78h7gY4NySw_4sgjEVTi";

export const activeKeepAdminSession = () => activeKeepSession(ADMIN_SESSION_KEY);
export async function authenticateKeepAdmin(email: string, password: string): Promise<KeepSession> {
  const response = await fetch(endpoint + "/auth/v1/token?grant_type=password", {
    method: "POST",
    headers: { apikey, "Content-Type": "application/json" },
    body: JSON.stringify({ email: email.trim(), password }),
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error("Unable to sign in. Check your administrator credentials.");
  const session = await response.json();
  if (!session.user?.id || !session.access_token || !session.refresh_token || !Number.isFinite(session.expires_in)) {
    throw new Error("Invalid administrator session. Please try again.");
  }
  return { ...session, expires_at: Math.floor(Date.now() / 1000) + session.expires_in };
}
// Called only after the backend has confirmed the account's administrator role.
export function saveKeepAdminSession(session: KeepSession) {
  localStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(session));
}
export async function signOutKeepAdmin() {
  const session = readKeepSession(ADMIN_SESSION_KEY);
  localStorage.removeItem(ADMIN_SESSION_KEY);
  if (!session?.access_token) return;
  // Local scope must not revoke a separate customer browser session.
  try {
    await fetch(endpoint + "/auth/v1/logout?scope=local", {
      method: "POST",
      headers: { apikey, Authorization: "Bearer " + session.access_token },
      signal: AbortSignal.timeout(5000),
    });
  } catch { /* Locally signed out even during a connectivity error. */ }
}
