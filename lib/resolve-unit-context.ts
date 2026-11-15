import { supabase } from '@/lib/supabase-client';

export class UnitContextError extends Error {
  code: 'NOT_ENROLLED' | 'NO_COURSE' | 'NO_PERIOD' | 'DB_ERROR';
  constructor(code: UnitContextError['code'], message: string) {
    super(message);
    this.code = code;
  }
}

/**
 * Single source of truth for "which class/course/period do new units attach to".
 *
 * Why this exists: create-unit.tsx, import-units.tsx and create-unit-modal.tsx
 * each resolved the active period differently (class_id OR course_id vs
 * class_id-only vs course_id-only), and create-unit picked an arbitrary
 * enrollment with limit(1) when a rep belongs to several classes. A rep whose
 * period is linked via course_id only would pass one screen and fail another
 * with "No active semester found".
 *
 * Strategy (matches unit-dashboard rep path):
 *  1. Load ALL active enrollments for the user (never limit(1)).
 *  2. Prefer the passed preferredClassId (ActiveCourse activeClassId when
 *     callers have it), else try each enrollment in order until one yields an
 *     active period.
 *  3. Period lookup is class_id-first (dashboard rep path), with a course_id
 *     fallback for legacy periods that were created course-scoped.
 */
export async function resolveUnitContext(
  userId: string,
  preferredClassId?: string | null,
): Promise<{ classId: string; courseId: string; periodId: string; periodName: string }> {
  const { data: enrollments, error: enrollmentError } = await supabase
    .from('class_enrollments')
    .select('class_id')
    .eq('user_id', userId)
    .eq('is_active', true);

  if (enrollmentError) {
    throw new UnitContextError('DB_ERROR', `Could not check your enrollments (${enrollmentError.message}). Check your connection and try again.`);
  }
  const ids = (enrollments ?? []).map((e: { class_id: string }) => e.class_id).filter(Boolean);
  if (ids.length === 0) {
    throw new UnitContextError(
      'NOT_ENROLLED',
      'You must be enrolled in a class before creating units. Join a class first using your class code.',
    );
  }

  // Preferred class first, then the rest in enrollment order.
  const ordered = [
    ...(preferredClassId && ids.includes(preferredClassId) ? [preferredClassId] : []),
    ...ids.filter((id) => id !== preferredClassId),
  ];

  let lastError: UnitContextError | null = null;

  for (const classId of ordered) {
    // Class -> course_name -> course id.
    const { data: classData, error: classError } = await supabase
      .from('classes')
      .select('id, course_name')
      .eq('id', classId)
      .maybeSingle();
    if (classError) {
      lastError = new UnitContextError('DB_ERROR', `Could not load your class (${classError.message}).`);
      continue;
    }
    if (!classData?.course_name) {
      lastError = new UnitContextError('NO_COURSE', 'This class is not linked to a course. Ask your admin to link it first.');
      continue;
    }
    const { data: courseData, error: courseError } = await supabase
      .from('courses')
      .select('id')
      .eq('name', classData.course_name)
      .maybeSingle();
    if (courseError) {
      lastError = new UnitContextError('DB_ERROR', `Could not load your course (${courseError.message}).`);
      continue;
    }
    if (!courseData?.id) {
      lastError = new UnitContextError('NO_COURSE', 'This class is not linked to a course. Ask your admin to link it first.');
      continue;
    }

    // Period: class_id first (dashboard rep path), course_id fallback.
    const { data: byClass } = await supabase
      .from('academic_periods')
      .select('id, name')
      .eq('class_id', classId)
      .eq('is_active', true)
      .eq('is_archived', false)
      .order('sequence', { ascending: false })
      .limit(1)
      .maybeSingle();

    let period = byClass ?? null;
    if (!period) {
      const { data: byCourse } = await supabase
        .from('academic_periods')
        .select('id, name')
        .eq('course_id', courseData.id)
        .eq('is_active', true)
        .eq('is_archived', false)
        .order('sequence', { ascending: false })
        .limit(1)
        .maybeSingle();
      period = byCourse ?? null;
    }

    if (!period?.id) continue; // try next enrollment before failing
    return { classId, courseId: courseData.id, periodId: period.id, periodName: period.name };
  }

  // Every enrollment exhausted with no active period.
  if (lastError && lastError.code !== 'NO_PERIOD') throw lastError;
  throw new UnitContextError(
    'NO_PERIOD',
    'No active semester found for your classes. Create the new semester in Config first.',
  );
}
