import { useEffect, useState } from "react";
import { activeKeepSession, readKeepSession, SESSION_KEY } from "@/lib/keep-cloud";
import { isKeepAdmin } from "@/lib/keep-commerce-client";

/** The QA build rewrites the admin origin to the isolated sandbox. The ID is not a viewing credential. */
export function KeepNfcAdminEntry({ keepId }: { keepId: string }) {
  const [allowed, setAllowed] = useState(false);
  useEffect(() => {
    let request = 0;
    let active = true;
    const refresh = async () => {
      const attempt = ++request;
      setAllowed(false);
      try {
        if (!readKeepSession()?.access_token) return;
        const session = await activeKeepSession();
        const admin = session && await isKeepAdmin(session);
        if (active && request === attempt && admin === true &&
          readKeepSession()?.access_token === session?.access_token) setAllowed(true);
      } catch { /* No admin navigation without a confirmed role. */ }
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === SESSION_KEY || event.key === null) void refresh();
    };
    void refresh();
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  if (!allowed) return null;
  const href = new URL("/admin", "https://admin.mykeepcard.com");
  href.searchParams.set("keep", keepId);
  return <a className="flex min-h-11 items-center justify-center text-sm font-medium underline underline-offset-4 focus-visible:outline-2" href={href.href}>
    Manage permanent NFC link
  </a>;
}
