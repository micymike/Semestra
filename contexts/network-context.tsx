import { Platform } from "react-native";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { AppState, AppStateStatus } from "react-native";

const CHECK_URLS = [
  "https://www.google.com/generate_204",
  "https://connectivitycheck.platform.hadron.cloud/generate_204",
];
const CHECK_INTERVAL = 30000;

interface NetworkContextValue {
  isConnected: boolean;
}

const NetworkContext = createContext<NetworkContextValue>({ isConnected: true });

async function checkConnectivity(): Promise<boolean> {
  for (const url of CHECK_URLS) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      const res = await fetch(url, {
        method: "GET",
        signal: controller.signal,
        cache: "no-store",
        mode: "no-cors",
      });
      clearTimeout(timer);
      if (res.status === 204 || res.ok || res.type === "opaque") return true;
    } catch {
      continue;
    }
  }
  return false;
}

export function NetworkProvider({ children }: { children: React.ReactNode }) {
  const [isConnected, setIsConnected] = useState(true);
  const appStateRef = useRef<AppStateStatus>(AppState.currentState);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const runCheck = () => {
    void checkConnectivity().then((online) => {
      // Only update state on change to avoid render thrash during startup.
      setIsConnected((prev) => (prev === online ? prev : online));
    });
  };

  useEffect(() => {
    // Deferred: firing two generate_204 probes on mount raced OTA + auth +
    // active-course for the radio/socket budget during cold start. Wait until
    // the first navigation settles; user sees isConnected=true optimistically
    // (matches prior default).
    let cancelled = false;
    const firstTimer = setTimeout(() => {
      if (cancelled) return;
      // eslint-disable-next-line global-require
      void (async () => {
        const { InteractionManager } = await import('react-native');
        if (cancelled) return;
        InteractionManager.runAfterInteractions(() => {
          if (!cancelled) runCheck();
        });
      })();
    }, 3000);

    // Polling starts after the first check so we never stack probes.
    const startPollingTimer = setTimeout(() => {
      if (cancelled) return;
      timerRef.current = setInterval(runCheck, CHECK_INTERVAL);
    }, 8000);

    const appSub = AppState.addEventListener("change", (next: AppStateStatus) => {
      if (appStateRef.current.match(/inactive|background/) && next === "active") {
        runCheck();
      }
      appStateRef.current = next;
    });

    return () => {
      cancelled = true;
      clearTimeout(firstTimer);
      clearTimeout(startPollingTimer);
      if (timerRef.current) clearInterval(timerRef.current);
      appSub.remove();
    };
  }, []);

  return (
    <NetworkContext.Provider value={{ isConnected }}>
      {children}
    </NetworkContext.Provider>
  );
}

export function useNetwork(): NetworkContextValue {
  return useContext(NetworkContext);
}

export { checkConnectivity };
