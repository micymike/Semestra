/**
 * Global JS error containment for Play crash `JavascriptException` /
 * `ExceptionsManagerModule.reportException`.
 *
 * Why this file exists:
 * - Play's crash signature for this app maps to render throws and
 *   unhandled promise rejections bubbling through React Native's
 *   ExceptionsManager. Without a global handler there is no dedupe, no
 *   local log, and no hook point for Sentry/Crashlytics.
 * - RN also reports unhandled promise rejections via the same path when
 *   code does `void asyncFn()` without a `.catch` (see
 *   hooks/use-notification-handler.ts before this hardening).
 *
 * What this does:
 * - Installs a single global handler (idempotent) that logs every fatal
 *   JS error via console.error in BOTH dev and prod (production logger
 *   must not swallow fatals), then forwards to `reportToCrashReporter`
 *   (currently a stub — wire Sentry/Crashlytics there).
 * - Dedupes/throttles identical messages within 5s so a render loop on
 *   every frame does not storm reportException / logcat.
 * - Never throws itself; a broken handler must not become a second crash.
 * - Preserves and chains the previous global handler (Expo dev overlay
 *   still works in __DEV__).
 *
 * Install order matters: `app/_layout.tsx` imports this FIRST so module
 * scope side effects (supabase createClient, splash prevent) run after
 * the handler is installed.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { reportFatal } from './logger';

type GlobalHandler = (error: unknown, isFatal?: boolean) => void;

let installed = false;
const recentFingerprints = new Map<string, number>();
const DEDUPE_WINDOW_MS = 5_000;

/** AsyncStorage key holding the last JS fatal — read + cleared on next boot. */
export const LAST_FATAL_KEY = 'semestra.lastFatal.v1';

/** Stub for Sentry / Crashlytics — hook production reporting here. */
export function reportToCrashReporter(error: Error, isFatal: boolean): void {
  try {
    // TODO(crash-reporting): initialize Sentry or Crashlytics and forward
    //   Sentry.captureException(error, { extra: { isFatal } })
    //   without blocking the JS thread. Until then, reportFatal keeps
    //   every fatal visible in logcat / adb (previously ErrorBoundary
    //   dropped prod errors on the floor — see components/ErrorBoundary).
    reportFatal('[CrashReporter]', error.message || String(error), isFatal ? 'fatal' : 'non-fatal');
  } catch {
    // Reporter must never throw.
  }
}

function fingerprint(error: unknown): string {
  try {
    if (error instanceof Error) return `${error.name}:${error.message}`;
    return `unknown:${String(error).slice(0, 200)}`;
  } catch {
    return 'unknown';
  }
}

function handleGlobalError(error: unknown, isFatal: boolean): void {
  try {
    const fp = fingerprint(error);
    const now = Date.now();
    const last = recentFingerprints.get(fp);
    if (last !== undefined && now - last < DEDUPE_WINDOW_MS) {
      return; // same throw stormed again inside 5s — collapse it.
    }
    recentFingerprints.set(fp, now);
    if (recentFingerprints.size > 50) {
      // Evict oldest entries if a render loop mints new messages.
      const oldest = recentFingerprints.keys().next().value;
      if (oldest) recentFingerprints.delete(oldest);
    }
    reportToCrashReporter(
      error instanceof Error ? error : new Error(fp),
      isFatal,
    );
    if (isFatal) {
      // Crash-catcher: persist the fatal so the NEXT boot can show it.
      // Fire-and-forget on purpose — the bridge may die right after this
      // returns, so never await. If the write doesn't survive, that itself
      // is signal (native/process death, not a JS fatal).
      try {
        const err = error instanceof Error ? error : new Error(fp);
        AsyncStorage.setItem(
          LAST_FATAL_KEY,
          JSON.stringify({
            message: err.message || fp,
            stack: (err.stack || '').slice(0, 1500),
            time: now,
          }),
        ).catch(() => {});
      } catch {
        // Storage must never throw inside the fatal path.
      }
    }
  } catch {
    // Never let error handling crash first.
  }
}

function handleUnhandledRejection(event: { reason?: unknown } | unknown): void {
  try {
    const reason = (event as { reason?: unknown })?.reason ?? event;
    handleGlobalError(reason, false);
  } catch {
    // Same rule — silent.
  }
}

/**
 * Install the global handler exactly once. Safe to call multiple times.
 * Defensive about RN versions: ErrorUtils shape changed across releases,
 * so every access is guarded and failure to install is a no-op (the app
 * must never die because error handling failed to install).
 */
export function installGlobalErrorHandling(): void {
  if (installed) return;
  installed = true;
  try {
    const g = globalThis as Record<string, unknown>;
    const ErrorUtils = g.ErrorUtils as
      | { getGlobalHandler?: () => GlobalHandler; setGlobalHandler?: (h: GlobalHandler) => void }
      | undefined;
    const previous =
      typeof ErrorUtils?.getGlobalHandler === 'function'
        ? ErrorUtils.getGlobalHandler()
        : undefined;
    if (typeof ErrorUtils?.setGlobalHandler === 'function') {
      ErrorUtils.setGlobalHandler((error, isFatal) => {
        handleGlobalError(error, isFatal ?? false);
        // Chain the previous handler (dev redbox / Expo overlay) after
        // our logging so __DEV__ behavior is unchanged.
        try {
          previous?.(error, isFatal);
        } catch {
          // Ignore — previous handler must not rethrow here.
        }
      });
    }
    // RN surfaces unhandled promise rejections through reportException in
    // release. Some RN/Hermes versions also emit the DOM-style event;
    // subscribe defensively so both paths are logged + deduped.
    const addEventListener = g.addEventListener as
      | ((type: string, cb: (e: unknown) => void) => void)
      | undefined;
    if (typeof addEventListener === 'function') {
      addEventListener.call(
        globalThis,
        'unhandledrejection',
        handleUnhandledRejection,
      );
    }
  } catch {
    // Install is best-effort by contract.
  }
}

// Side effect on import: this module is imported first in app/_layout.tsx
// specifically so the handler is live before supabase-client evaluates
// createClient at module scope.
installGlobalErrorHandling();
