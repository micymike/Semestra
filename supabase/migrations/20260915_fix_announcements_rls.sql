-- Fix announcements RLS policy
-- Problem 1: Policy checked legacy `enrollments` table, but roles now live in
--            `class_enrollments` and `users.role`.
-- Problem 2: `e.course_id = announcements.course_id` always fails when
--            `course_id` is NULL (unit-scoped announcements), blocking all
--            unit-level announcements from class reps.
-- Fix: Allow class_rep / lecturer / admin users to manage announcements based
--      on their role in `users.role` or `class_enrollments`, without requiring
--      a matching course_id.

-- Drop the broken policies
DROP POLICY IF EXISTS "Lecturers can manage announcements" ON announcements;
DROP POLICY IF EXISTS "Users can view enrolled course announcements" ON announcements;

-- SELECT: Any authenticated user can view announcements (the app filters
-- by unit/course on the client side via the query).
CREATE POLICY "Users can view announcements" ON announcements
    FOR SELECT TO authenticated
    USING (true);

-- INSERT: class_rep, lecturer, or admin can create announcements.
-- Check users.role (global role) OR class_enrollments.role (class-level role).
CREATE POLICY "Class reps and lecturers can create announcements" ON announcements
    FOR INSERT TO authenticated
    WITH CHECK (
        -- Global role check
        EXISTS (
            SELECT 1 FROM users u
            WHERE u.id = auth.uid()
            AND u.role IN ('class_rep', 'lecturer', 'admin')
        )
        -- OR class-level role via class_enrollments
        OR EXISTS (
            SELECT 1 FROM class_enrollments ce
            WHERE ce.user_id = auth.uid()
            AND ce.role IN ('class_rep', 'lecturer')
        )
        -- OR legacy enrollments role (backward compat)
        OR EXISTS (
            SELECT 1 FROM enrollments e
            WHERE e.user_id = auth.uid()
            AND e.role IN ('class_rep', 'lecturer')
        )
    );

-- UPDATE: same role check
CREATE POLICY "Class reps and lecturers can update announcements" ON announcements
    FOR UPDATE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM users u
            WHERE u.id = auth.uid()
            AND u.role IN ('class_rep', 'lecturer', 'admin')
        )
        OR EXISTS (
            SELECT 1 FROM class_enrollments ce
            WHERE ce.user_id = auth.uid()
            AND ce.role IN ('class_rep', 'lecturer')
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM users u
            WHERE u.id = auth.uid()
            AND u.role IN ('class_rep', 'lecturer', 'admin')
        )
        OR EXISTS (
            SELECT 1 FROM class_enrollments ce
            WHERE ce.user_id = auth.uid()
            AND ce.role IN ('class_rep', 'lecturer')
        )
    );

-- DELETE: same role check
CREATE POLICY "Class reps and lecturers can delete announcements" ON announcements
    FOR DELETE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM users u
            WHERE u.id = auth.uid()
            AND u.role IN ('class_rep', 'lecturer', 'admin')
        )
        OR EXISTS (
            SELECT 1 FROM class_enrollments ce
            WHERE ce.user_id = auth.uid()
            AND ce.role IN ('class_rep', 'lecturer')
        )
    );