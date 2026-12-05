import { useEffect, useState } from "react";

// Require a real laptop/desktop pointer and enough room for two comfortable
// columns. Desktop-mode iPads (even with a trackpad) keep their tablet UI.
export const KEEP_DESKTOP_QUERY = "(min-width: 1024px) and (hover: hover) and (pointer: fine)";

export function isKeepTablet(userAgent: string, platform: string, maxTouchPoints: number): boolean {
  return /iPad|Tablet/i.test(userAgent)
    || (/Android/i.test(userAgent) && !/Mobile/i.test(userAgent))
    || (platform === "MacIntel" && maxTouchPoints > 1);
}

export function isKeepDesktopWorkspace(userAgent: string, platform: string, maxTouchPoints: number, widePointer: boolean): boolean {
  return widePointer && !isKeepTablet(userAgent, platform, maxTouchPoints)
    && !/iPhone|iPod|Windows Phone|Android.*Mobile/i.test(userAgent);
}

/** Server and initial hydration retain the compact layout. */
export function useKeepDesktopWorkspace(): boolean {
  const [desktop, setDesktop] = useState(false);
  useEffect(() => {
    const media = window.matchMedia(KEEP_DESKTOP_QUERY);
    const update = () => setDesktop(isKeepDesktopWorkspace(
      navigator.userAgent, navigator.platform, navigator.maxTouchPoints, media.matches,
    ));
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return desktop;
}
