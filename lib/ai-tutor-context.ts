import { enhancedAIContext } from "./enhanced-ai-context.service";
import { supabase } from "./supabase-client";
import { toExcerpt, type TutorNoteSource } from "./tutor-note-sources";
import { vaultAIContext } from "./vault-ai-context.service";

type TutorUnit = {
  id: string;
  name: string;
  code: string;
  class_id?: string | null;
  course_id?: string | null;
  period_id?: string | null;
};

type TutorAnnouncement = {
  id: string;
  title: string;
  content?: string | null;
  unit_id?: string | null;
  course_id?: string | null;
  class_id?: string | null;
  period_id?: string | null;
  priority?: number;
  is_pinned?: boolean;
  created_at?: string;
  updated_at?: string;
};

type TutorAcademicInfo = {
  courseId?: string | null;
  courseName?: string | null;
  courseCode?: string | null;
  currentYear?: number | null;
  joiningYear?: number | null;
  currentPeriodId?: string | null;
  currentPeriod?: string | null;
  groupName?: string | null;
};

export type AITutorContextPayload = {
  academicContext?: TutorAcademicInfo;
  units: TutorUnit[];
  announcements: TutorAnnouncement[];
  notifications: TutorAnnouncement[];
  vaultContext: string;
  /** Structured notes injected into vaultContext — stamped onto answers as "Sources". */
  vaultSources: TutorNoteSource[];
};

const byCreatedAtDesc = (a: TutorAnnouncement, b: TutorAnnouncement) => {
  const pinnedDelta = Number(!!b.is_pinned) - Number(!!a.is_pinned);
  if (pinnedDelta !== 0) return pinnedDelta;
  return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
};

const uniqById = <T extends { id: string }>(items: T[]) => {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (!item.id || seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
};

async function fetchAcademicInfo(userId: string): Promise<TutorAcademicInfo | null> {
  const { data, error } = await supabase
    .from("student_academic_info")
    .select("course_id, course_name, course_code, current_year, joining_year, current_period_id, group_name")
    .eq("user_id", userId)
    .eq("is_archived", false)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error("[AITutorContext] Academic info fetch failed:", error);
  }

  if (!data) {
    const { data: enrollment, error: enrollmentError } = await supabase
      .from("class_enrollments")
      .select("class_id")
      .eq("user_id", userId)
      .eq("is_active", true)
      .limit(1)
      .maybeSingle();

    if (enrollmentError) {
      console.error("[AITutorContext] Class enrollment fallback failed:", enrollmentError);
      return null;
    }

    if (!enrollment?.class_id) return null;

    const { data: classData, error: classError } = await supabase
      .from("classes")
      .select("id, name, code, course_name")
      .eq("id", enrollment.class_id)
      .maybeSingle();

    if (classError) {
      console.error("[AITutorContext] Class fallback fetch failed:", classError);
      return { courseId: enrollment.class_id };
    }

    return {
      courseId: enrollment.class_id,
      courseName: classData?.course_name || classData?.name || null,
      courseCode: classData?.code || null,
    };
  }

  let currentPeriod: string | null = null;
  if (data.current_period_id) {
    const { data: period } = await supabase
      .from("academic_periods")
      .select("name")
      .eq("id", data.current_period_id)
      .maybeSingle();
    currentPeriod = period?.name ?? null;
  }

  return {
    courseId: data.course_id,
    courseName: data.course_name,
    courseCode: data.course_code,
    currentYear: data.current_year,
    joiningYear: data.joining_year,
    currentPeriodId: data.current_period_id,
    currentPeriod,
    groupName: data.group_name,
  };
}

async function fetchUnitScope(userId: string, unitId?: string): Promise<{
  academicInfo: TutorAcademicInfo | null;
  units: TutorUnit[];
  activeUnit?: TutorUnit | null;
}> {
  const academicInfo = await fetchAcademicInfo(userId);
  let units: TutorUnit[] = [];
  let activeUnit: TutorUnit | null = null;

  if (unitId) {
    const { data: unit, error } = await supabase
      .from("units")
      .select("id, name, code, class_id, course_id, period_id")
      .eq("id", unitId)
      .maybeSingle();

    if (error) console.error("[AITutorContext] Active unit fetch failed:", error);
    activeUnit = unit ?? null;
  }

  const classOrCourseId = academicInfo?.courseId || activeUnit?.class_id || activeUnit?.course_id;

  if (classOrCourseId) {
    const { data, error } = await supabase
      .from("units")
      .select("id, name, code, class_id, course_id, period_id")
      .or(`class_id.eq.${classOrCourseId},course_id.eq.${classOrCourseId}`)
      .order("code");

    if (error) {
      console.error("[AITutorContext] Units fetch failed:", error);
    } else {
      units = data || [];
    }
  }

  if (activeUnit && !units.some((unit) => unit.id === activeUnit?.id)) {
    units = [activeUnit, ...units];
  }

  return { academicInfo, units: uniqById(units), activeUnit };
}

async function fetchAnnouncements(
  unitId: string | undefined,
  academicInfo: TutorAcademicInfo | null,
  units: TutorUnit[],
): Promise<TutorAnnouncement[]> {
  const queries: Promise<{ data: TutorAnnouncement[] | null; error: any }>[] = [];
  const unitIds = uniqById(units).map((unit) => unit.id);

  if (unitId) {
    queries.push(
      supabase
        .from("announcements")
        .select("id, title, content, unit_id, course_id, class_id, period_id, priority, is_pinned, created_at, updated_at")
        .eq("unit_id", unitId)
        .order("created_at", { ascending: false })
        .limit(20) as any,
    );
  }

  if (unitIds.length > 0) {
    queries.push(
      supabase
        .from("announcements")
        .select("id, title, content, unit_id, course_id, class_id, period_id, priority, is_pinned, created_at, updated_at")
        .in("unit_id", unitIds)
        .order("created_at", { ascending: false })
        .limit(30) as any,
    );
  }

  if (academicInfo?.courseId) {
    queries.push(
      supabase
        .from("announcements")
        .select("id, title, content, unit_id, course_id, class_id, period_id, priority, is_pinned, created_at, updated_at")
        .or(`class_id.eq.${academicInfo.courseId},course_id.eq.${academicInfo.courseId}`)
        .order("created_at", { ascending: false })
        .limit(20) as any,
    );
  }

  const results = await Promise.all(queries);
  results.forEach(({ error }) => {
    if (error) console.error("[AITutorContext] Announcement fetch failed:", error);
  });

  return uniqById(results.flatMap(({ data }) => data || []))
    .sort(byCreatedAtDesc)
    .slice(0, 30);
}

function buildAcademicVaultSummary(
  academicInfo: TutorAcademicInfo | null,
  units: TutorUnit[],
  announcements: TutorAnnouncement[],
): string {
  const lines: string[] = ["STUDENT ACADEMIC CONTEXT:"];

  if (academicInfo) {
    lines.push(
      `Course/Class: ${academicInfo.courseName || "Unknown"}${academicInfo.courseCode ? ` (${academicInfo.courseCode})` : ""}`,
    );
    if (academicInfo.currentYear) lines.push(`Current year: ${academicInfo.currentYear}`);
    if (academicInfo.currentPeriod) lines.push(`Current period: ${academicInfo.currentPeriod}`);
    if (academicInfo.groupName) lines.push(`Group: ${academicInfo.groupName}`);
  }

  if (units.length > 0) {
    lines.push("\nEnrolled/available units:");
    units.slice(0, 20).forEach((unit, index) => {
      lines.push(`${index + 1}. ${unit.code ? `${unit.code} - ` : ""}${unit.name}`);
    });
  }

  if (announcements.length > 0) {
    lines.push("\nRecent announcements from the announcements table:");
    announcements.slice(0, 15).forEach((announcement, index) => {
      const date = announcement.created_at
        ? new Date(announcement.created_at).toLocaleString()
        : "Unknown date";
      lines.push(
        `${index + 1}. [${date}] ${announcement.title}${announcement.content ? `: ${announcement.content}` : ""}`,
      );
    });
  }

  return lines.join("\n");
}

/**
 * Intents that never need announcements or the unit roster — pure generation
 * from the question plus vault notes. Skipping those fetches saves 3-4
 * Supabase queries and keeps the prompt focused.
 */
const GENERATION_ONLY_INTENTS = new Set(['math', 'essay', 'report', 'quiz', 'vision']);

export async function buildAITutorContext(
  userId: string,
  query: string,
  unitId?: string,
  options?: { intent?: string },
): Promise<AITutorContextPayload> {
  await enhancedAIContext.initialize(userId);
  await vaultAIContext.initialize(userId);

  const generationOnly = !!options?.intent && GENERATION_ONLY_INTENTS.has(options.intent);
  const scopePromise = generationOnly
    ? (async () => ({
        academicInfo: await fetchAcademicInfo(userId),
        units: [] as TutorUnit[],
      }))()
    : fetchUnitScope(userId, unitId);

  const [{ academicInfo, units }, vaultPack] = await Promise.all([
    scopePromise,
    (async () => {
      await enhancedAIContext.syncEnhancedContext(unitId);
      return enhancedAIContext.getContextWithSourcesForAI(query, unitId, {
        maxSemanticResults: 5,
      });
    })().catch(async (error) => {
      console.error("[AITutorContext] Enhanced context failed:", error);
      await vaultAIContext.syncWithVault(unitId);
      return {
        text: vaultAIContext.getContextForAI(),
        sources: vaultAIContext.getSurfacedNotes().map((note): TutorNoteSource => ({
          id: note.id,
          title: note.title || "Untitled",
          excerpt: toExcerpt(note.description),
          via: 'vault',
        })),
      };
    }),
  ]);

  const announcements = generationOnly
    ? []
    : await fetchAnnouncements(unitId, academicInfo, units);
  const academicSummary = buildAcademicVaultSummary(academicInfo, units, announcements);

  return {
    academicContext: academicInfo || undefined,
    units,
    announcements,
    notifications: [],
    vaultContext: [academicSummary, vaultPack.text].filter(Boolean).join("\n\n"),
    vaultSources: vaultPack.sources,
  };
}
