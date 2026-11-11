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
  const cancelledRef = React.useRef(false);
  const loadGenRef = React.useRef(0);

  // Counts are fetched AFTER the critical path (classes + activeClassId) so
  // first paint does not wait for N network round-trips. Kept separate so
  // `loading` only gates the two queries needed to render.
  const loadCounts = React.useCallback(async (ids: string[], gen?: number) => {
    if (ids.length === 0 || cancelledRef.current) return;
    if (gen !== undefined && loadGenRef.current !== gen) return;
    try {
      // Parallel exact head-counts — PostgREST caps .select() row returns at
      // 1000, so a single .in() + client tally truncates large classes.
      // head:true returns `count` without rows, so each query is cheap and
      // exact regardless of class size.
      const results = await Promise.all(
        ids.map((id) =>
          supabase
            .from('class_enrollments')
            .select('class_id', { count: 'exact', head: true })
            .eq('class_id', id)
            .eq('is_active', true),
        ),
      );
      if (gen !== undefined && loadGenRef.current !== gen) return;
      if (cancelledRef.current) return;
      const nextCounts: Record<string, number> = {};
      results.forEach((res, i) => {
        if (!res.error && typeof res.count === 'number') {
          nextCounts[ids[i]] = res.count;
        }
      });
      if (!cancelledRef.current && (gen === undefined || loadGenRef.current === gen)) {
        setCounts(nextCounts);
      }
    } catch (e) {
      if (__DEV__) console.warn('[ActiveCourse] counts load failed:', (e as Error)?.message);
    }
  }, []);

  const load = useCallback(async () => {
    cancelledRef.current = false;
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

      const saved = await storage.getRawData<string>(STORAGE_KEY).catch(() => null);
      const valid = saved && list.some((c) => c.id === saved) ? saved : list[0]?.id ?? null;
      setActiveClassId(valid);
      if (valid !== saved) {
        await storage.saveRawData(STORAGE_KEY, valid).catch(() => {});
      }

      // Defer member counts until after first paint — non-critical for render.
      const idsCopy = [...ids];
      const gen = ++loadGenRef.current;
      setTimeout(() => {
        if (cancelledRef.current) return;
        if (loadGenRef.current !== gen) return;
        void loadCounts(idsCopy, gen);
      }, 400);
    } catch (e) {
      if (__DEV__) console.warn('[ActiveCourse] load failed:', (e as Error)?.message);
    } finally {
      if (!cancelledRef.current) setLoading(false);
    }
  }, [userId, loadCounts]);

  React.useEffect(() => {
    cancelledRef.current = false;
    void load();
    return () => {
      cancelledRef.current = true;
    };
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
