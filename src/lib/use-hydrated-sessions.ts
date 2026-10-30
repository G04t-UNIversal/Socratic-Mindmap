import { useEffect, useState } from "react";
import { useSessions } from "./session-store";

/** Loads saved maps from this browser after the page hydrates. */
export function useHydratedSessions() {
  const [ready, setReady] = useState(() => useSessions.persist.hasHydrated());
  useEffect(() => {
    if (useSessions.persist.hasHydrated()) {
      setReady(true);
      return;
    }
    const unsub = useSessions.persist.onFinishHydration(() => setReady(true));
    void useSessions.persist.rehydrate();
    return unsub;
  }, []);
  return ready;
}
