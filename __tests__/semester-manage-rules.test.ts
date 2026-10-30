import {
  classifyUnitsForDeletion,
  isDefaultGeneralUnit,
  slugifyPeriodName,
  validatePeriodEditPatch,
} from '@/lib/semester-manage-rules';

describe('slugifyPeriodName', () => {
  it('derives stable slugs from human names', () => {
    expect(slugifyPeriodName('Year 1 Semester 1')).toBe('year-1-semester-1');
    expect(slugifyPeriodName('  Year  TWO   Special-Exam ')).toBe('year-two-special-exam');
  });

  it('falls back to "period" when nothing survives slugification', () => {
    expect(slugifyPeriodName('???')).toBe('period');
  });
});

describe('isDefaultGeneralUnit', () => {
  const classCode = 'BCS25V9D';

  it('recognizes the auto-created General unit in both generated forms', () => {
    expect(isDefaultGeneralUnit('GEN', classCode)).toBe(true);
    expect(isDefaultGeneralUnit(`gen-${classCode.toLowerCase()}`, classCode)).toBe(true);
  });

  it('never treats real units as scaffolding', () => {
    expect(isDefaultGeneralUnit('SMA2270', classCode)).toBe(false);
    expect(isDefaultGeneralUnit(null, classCode)).toBe(false);
    expect(isDefaultGeneralUnit('GENX', classCode)).toBe(false);
  });
});

describe('validatePeriodEditPatch', () => {
  it('normalizes whitespace in names and derives slug + legacy semester column', () => {
    const result = validatePeriodEditPatch({ name: '  Year   1   Semester 1 ' });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.normalized.name).toBe('Year 1 Semester 1');
      expect(result.normalized.slug).toBe('year-1-semester-1');
      expect(result.normalized.semester).toBe('Year 1 Semester 1');
    }
  });

  it('rejects empty names and overlong names', () => {
    expect(validatePeriodEditPatch({ name: '   ' })).toMatchObject({ ok: false });
    expect(validatePeriodEditPatch({ name: 'x'.repeat(81) })).toMatchObject({ ok: false });
  });

  it('rejects non-positive semester numbers and years', () => {
    expect(validatePeriodEditPatch({ name: 'Y1S1', sequence: 0 })).toMatchObject({ ok: false });
    expect(validatePeriodEditPatch({ name: 'Y1S1', sequence: 1.5 })).toMatchObject({ ok: false });
    expect(validatePeriodEditPatch({ name: 'Y1S1', currentYear: -2 })).toMatchObject({ ok: false });
  });

  it('accepts null to clear optional date columns', () => {
    const result = validatePeriodEditPatch({ name: 'Y1S1', startDate: null, endDate: null });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.normalized.startDate).toBeNull();
      expect(result.normalized.endDate).toBeNull();
    }
  });

  it('rejects malformed dates and inverted ranges', () => {
    expect(validatePeriodEditPatch({ name: 'Y1S1', startDate: '2026/09/14' })).toMatchObject({ ok: false });
    expect(validatePeriodEditPatch({ name: 'Y1S1', startDate: '2026-13-01' })).toMatchObject({ ok: false });
    expect(
      validatePeriodEditPatch({ name: 'Y1S1', startDate: '2026-09-14', endDate: '2026-01-01' }),
    ).toMatchObject({ ok: false });
  });

  it('keeps untouched columns undefined so the service can patch surgically', () => {
    const result = validatePeriodEditPatch({ sequence: 2 }, { requireName: false });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.normalized.name).toBeUndefined();
      expect(result.normalized.sequence).toBe(2);
      expect(result.normalized.startDate).toBeUndefined();
    }
  });
});

describe('classifyUnitsForDeletion', () => {
  const classCode = 'CS2020';

  it('allows deletion when only the scaffold General unit exists', () => {
    const readiness = classifyUnitsForDeletion(
      [{ code: 'GEN', name: 'General Group' }],
      classCode,
    );
    expect(readiness).toMatchObject({ ok: true, generalUnitCount: 1 });
  });

  it('allows deletion of an empty period', () => {
    expect(classifyUnitsForDeletion([], classCode)).toMatchObject({ ok: true, generalUnitCount: 0 });
  });

  it('blocks deletion when real units are attached and names them', () => {
    const readiness = classifyUnitsForDeletion(
      [
        { code: 'GEN', name: 'General Group' },
        { code: 'SMA2270', name: 'Linear Algebra' },
      ],
      classCode,
    );
    expect(readiness.ok).toBe(false);
    if (!readiness.ok) {
      expect(readiness.reason).toContain('Linear Algebra');
      expect(readiness.reason).toContain('1 real unit');
    }
  });

  it('blocks scaffold lookalike codes written by real units', () => {
    // A typed unit "GENS" or "GENERATOR-MATH" is real content, never deletable.
    expect(
      classifyUnitsForDeletion([{ code: 'GENS2270', name: 'Generators' }], classCode).ok,
    ).toBe(false);
  });
});
