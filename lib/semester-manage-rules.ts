/**
 * Pure decision rules for semester/period management (delete + edit).
 *
 * These helpers contain NO I/O — they are deterministic functions shared by
 * SemesterArchiveService (client) and covered directly by Jest. Keeping prod
 * guardrails here means the destructive paths can be regression-tested
 * without a database.
 */

export interface PeriodEditPatch {
  name?: string;
  sequence?: number;
  currentYear?: number;
  startDate?: string | null;
  endDate?: string | null;
}

export interface NormalizedPeriodEditPatch {
  name?: string;
  slug: string | undefined;
  semester: string | undefined;
  sequence?: number;
  currentYear?: number;
  startDate?: string | null;
  endDate?: string | null;
}

export type ValidatedPatch =
  | { ok: true; normalized: NormalizedPeriodEditPatch }
  | { ok: false; error: string };

/**
 * Explicit predicate — the project's tsconfig runs with strictNullChecks off,
 * which disables truthy/negated narrowing on discriminant properties.
 */
export function isValidationFailure(v: ValidatedPatch): v is { ok: false; error: string } {
  return !v.ok;
}

/** Mirrors what class-creation generates: `GEN` or `GEN-<classCode>`. */
const DEFAULT_UNIT_PREFIX = 'GEN';
const MAX_NAME_LENGTH = 80;

export function isDefaultGeneralUnit(code: string | null | undefined, classCode: string): boolean {
  const normalized = (code || '').trim().toUpperCase();
  if (!normalized) return false;
  return normalized === DEFAULT_UNIT_PREFIX || normalized === `${DEFAULT_UNIT_PREFIX}-${classCode.trim().toUpperCase()}`;
}

export function slugifyPeriodName(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return slug || 'period';
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function isValidDateString(value: string): boolean {
  if (!DATE_PATTERN.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const asPositiveInt = (value: unknown): number | null => {
  const parsed = typeof value === 'number' ? value : parseInt(String(value), 10);
  if (!Number.isFinite(parsed) || parsed < 1 || Math.trunc(parsed) !== parsed) return null;
  return parsed;
};

/**
 * Validate + normalize an edit patch. `null` dates clear the column;
 * `undefined` leaves it untouched. setName === false means the name was not
 * part of the patch (slug/semester are then untouched).
 */
export function validatePeriodEditPatch(
  patch: PeriodEditPatch,
  opts: { requireName?: boolean } = {},
): ValidatedPatch {
  const normalized: NormalizedPeriodEditPatch = { slug: undefined, semester: undefined };
  const requireName = opts.requireName !== false;

  if (patch.name !== undefined) {
    const name = patch.name.trim().replace(/\s+/g, ' ');
    if (name.length === 0) return { ok: false, error: 'Semester name cannot be empty.' };
    if (name.length > MAX_NAME_LENGTH) {
      return { ok: false, error: `Semester name is too long (max ${MAX_NAME_LENGTH} characters).` };
    }
    normalized.name = name;
    normalized.slug = slugifyPeriodName(name);
    normalized.semester = name; // `semester` column mirrors the full name for backwards compat
  } else if (requireName) {
    return { ok: false, error: 'Semester name is required.' };
  }

  if (patch.sequence !== undefined) {
    const sequence = asPositiveInt(patch.sequence);
    if (sequence === null) return { ok: false, error: 'Semester number must be a whole number of 1 or more.' };
    normalized.sequence = sequence;
  }

  if (patch.currentYear !== undefined) {
    const year = asPositiveInt(patch.currentYear);
    if (year === null) return { ok: false, error: 'Year of study must be a whole number of 1 or more.' };
    normalized.currentYear = year;
  }

  for (const key of ['startDate', 'endDate'] as const) {
    const value = patch[key];
    if (value === undefined) continue;
    if (value === null || value === '') {
      normalized[key] = null;
      continue;
    }
    const text = String(value).trim();
    if (!isValidDateString(text)) {
      return { ok: false, error: `Dates must use the YYYY-MM-DD format (e.g. 2026-09-14).` };
    }
    normalized[key] = text;
  }

  if (
    normalized.startDate
    && normalized.endDate
    && normalized.endDate < normalized.startDate
  ) {
    return { ok: false, error: 'End date cannot fall before the start date.' };
  }

  return { ok: true, normalized };
}

export interface ClassifiableUnit {
  code: string | null;
  name?: string | null;
}

export type DeletionReadiness =
  | { ok: true; generalUnitCount: number }
  | { ok: false; reason: string };

/** Companion to isValidationFailure for classifyUnitsForDeletion results. */
export function isDeletionBlocked(r: DeletionReadiness): r is { ok: false; reason: string } {
  return !r.ok;
}

/**
 * Decide whether a period can be deleted.
 *
 * Deleting a period must not strand or silently destroy student work, so:
 * - The auto-created "General" unit (GEN / GEN-<classCode>) is treated as
 *   scaffolding and may be removed with the period.
 * - Any real unit blocks deletion — those need explicit handling.
 */
export function classifyUnitsForDeletion(
  units: ClassifiableUnit[],
  classCode: string,
): DeletionReadiness {
  const realUnits = units.filter((unit) => !isDefaultGeneralUnit(unit.code, classCode));
  if (realUnits.length > 0) {
    const names = realUnits.slice(0, 3).map((unit) => unit.name || unit.code).filter(Boolean);
    const preview = names.length ? ` (${names.join(', ')}${realUnits.length > 3 ? '…' : ''})` : '';
    return {
      ok: false,
      reason: `This semester has ${realUnits.length} real unit${realUnits.length === 1 ? '' : 's'} attached${preview}. Remove those units first, or archive the semester instead of deleting it.`,
    };
  }
  return { ok: true, generalUnitCount: units.length };
}
