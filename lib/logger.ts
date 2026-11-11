/**
 * Lightweight logger that suppresses output in production builds.
 * Usage: import { log, warn, error } from '@/lib/logger';
 */
const isDev = __DEV__;

export const log = (...args: unknown[]) => {
  if (isDev) console.log(...args);
};

export const warn = (...args: unknown[]) => {
  if (isDev) console.warn(...args);
};

export const error = (...args: unknown[]) => {
  // Errors are always logged — they indicate real problems.
  console.error(...args);
};

/**
 * Fatal-path logger for the global error handler and ErrorBoundary.
 * Unlike log/warn it is NOT silenced in production: a release crash must
 * remain visible in logcat even after babel strips console.log.
 */
export const reportFatal = (...args: unknown[]) => {
  try {
    console.error(...args);
  } catch {
    // Logger itself must never throw.
  }
};
