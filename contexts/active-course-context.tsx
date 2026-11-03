import React, { createContext, useContext, useCallback, useEffect, useMemo, useState } from 'react';
import { storage } from '@/lib/storage';
import { supabase } from '@/lib/supabase-client';

export interface ActiveClass {
  id: string;
  code: string;
  name: string;
  course_name: string;
}

interface ActiveCourseContextType {
  /** All classes the user is actively enrolled in. */
  classes: ActiveClass[];
  /** Enrolled member count per class id. */
  counts: Record<string, number>;
  /** Currently active class id (null until loaded). */
  activeClassId: string | null;
  /** Full row of the active class (falls back to first enrollment). */
  activeClass: ActiveClass | null;
  /** Switch active class — persists across restarts. */
  setActiveClass: (classId: string) => void;
  /** Reload enrollments (call after joining a new class). */
  refresh: () => Promise<void>;
  loading: boolean;
}

const STORAGE_KEY = '@semestra_active_class_id';

const ActiveCourseContext = createContext<ActiveCourseContextType | undefined>(undefined);

export function ActiveCourseProvider({ userId, children }: { userId: string | null | undefined; children: React.ReactNode }) {
  const [classes, setClasses] = useState<ActiveClass[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [activeClassId, setActiveClassId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!userId) {
      setClasses([]);
      setCounts({});
      setActiveClassId(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const { data: enrollments } = await supabase
        .from('class_enrollments')
        .select('class_id')
        .eq('user_id', userId)
        .eq('is_active', true);

      const ids = (enrollments ?? []).map((e) => e.class_id);
      if (ids.length === 0) {
        setClasses([]);
        setCounts({});
        setActiveClassId(null);
        return;
      }
      const { data: rows } = await supabase
        .from('classes')
        .select('id, code, name, course_name')
        .in('id', ids);

      const list = (rows ?? []) as ActiveClass[];
      setClasses(list);

      const nextCounts: Record<string, number> = {};
      for (const c of list) {
        const { count } = await supabase
          .from('class_enrollments')
          .select('*', { count: 'exact', head: true })
          .eq('class_id', c.id)
          .eq('is_active', true);
        if (count !== null && count !== undefined) nextCounts[c.id] = count;
      }
      setCounts(nextCounts);

      const saved = await storage.getRawData<string>(STORAGE_KEY).catch(() => null);
      const valid = saved && list.some((c) => c.id === saved) ? saved : list[0]?.id ?? null;
      setActiveClassId(valid);
      if (valid !== saved) {
        await storage.saveRawData(STORAGE_KEY, valid).catch(() => {});
      }
    } catch (e) {
      console.warn('[ActiveCourse] load failed:', (e as Error)?.message);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    load();
  }, [load]);

  const setActiveClass = useCallback((classId: string) => {
    setActiveClassId(classId);
    storage.saveRawData(STORAGE_KEY, classId).catch(() => {});
  }, []);

  const value = useMemo(() => ({
    classes,
    counts,
    activeClassId,
    activeClass: classes.find((c) => c.id === activeClassId) ?? classes[0] ?? null,
    setActiveClass,
    refresh: load,
    loading,
  }), [classes, counts, activeClassId, setActiveClass, load, loading]);

  return (
    <ActiveCourseContext.Provider value={value}>
      {children}
    </ActiveCourseContext.Provider>
  );
}

export function useActiveCourse() {
  const ctx = useContext(ActiveCourseContext);
  if (!ctx) throw new Error('useActiveCourse must be used within ActiveCourseProvider');
  return ctx;
}
