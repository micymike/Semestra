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
