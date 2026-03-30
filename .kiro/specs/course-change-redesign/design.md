# Course Change & Content Visibility Redesign
## Design Document

**Version:** 1.0  
**Status:** Design Phase  
**Last Updated:** March 28, 2026

---

## 1. Executive Summary

This design establishes a safe, role-aware course-change mechanism and fixes content visibility logic to respect actual academic stage rather than cohort assumptions. The system distinguishes between **personal academic state** (user-specific, reset on course change) and **shared academic resources** (community-facing, preserved with attribution).

---

## 2. Core Architectural Principles

### 2.1 Personal vs Shared State Separation

**Personal Academic State** (reset/archived on course change):
- Enrolled units for the course
- Unit progress/completion records
- Personal notes/annotations on shared resources
- Course-specific bookmarks/starred items
- Personal dashboard customizations
- Learning recommendations
- Any course-bound personal tracking

**Shared Academic Resources** (preserved, ownership transferred):
- Uploaded notes/topics/materials
- Contributor attribution
- Course-level resources
- Community materials
- Public class resources

### 2.2 Role-Aware Transitions

**Normal Student Course Change:**
- Archive all personal academic state for old course
- Become fresh student in new course
- Preserve global account data

**Class Rep Course Change:**
- Lose `class_rep` role entirely (no longer class rep in old course)
- Become normal `student` in new course
- Preserve all uploaded shared resources with attribution
- Lose edit/delete permissions on old-course resources
- Cannot manage cohorts/periods in old course

### 2.3 Content Visibility Rule

Students see content based on **actual academic stage**, not cohort assumptions:
- **Visible:** Current year/semester + all previous years/semesters (for revision)
- **Hidden:** Future years/semesters
- **Filter by:** `course_id`, `current_year_of_study`, `current_semester`
- **NOT by:** `cohort_year`, `joining_year`, assumed progression

---

## 3. Data Model Changes

### 3.1 Schema Modifications

#### A. `student_academic_info` Table - Add Soft-Archive Fields

```sql
ALTER TABLE student_academic_info ADD COLUMN (
  -- Soft-archive fields for course-change safety
  is_archived BOOLEAN DEFAULT FALSE,
  archived_at TIMESTAMP WITH TIME ZONE,
  archived_reason TEXT,
  archived_by UUID REFERENCES auth.users(id),
  
  -- Previous course tracking (for audit/recovery)
  previous_course_id UUID REFERENCES courses(id),
  previous_joining_year INTEGER,
  
  -- Explicit current academic stage (not derived from cohort)
  current_year_of_study INTEGER NOT NULL DEFAULT 1,
  current_semester_id UUID REFERENCES academic_periods(id)
);

-- Index for active student queries
CREATE INDEX idx_student_academic_info_active 
  ON student_academic_info(user_id, course_id) 
  WHERE is_archived = FALSE;

-- Index for content visibility queries
CREATE INDEX idx_student_academic_info_visibility 
  ON student_academic_info(course_id, current_year_of_study) 
  WHERE is_archived = FALSE;
```

**Rationale:**
- `is_archived` + `archived_at` + `archived_reason` enable safe soft-delete
- `archived_by` tracks who initiated the archive (audit trail)
- `previous_course_id` + `previous_joining_year` allow recovery/debugging
- `current_year_of_study` + `current_semester_id` decouple actual stage from cohort
- Indexes optimize both active queries and visibility filtering

#### B. `enrollments` Table - Add Soft-Archive & Ownership Fields

```sql
ALTER TABLE enrollments ADD COLUMN (
  -- Soft-archive for course-change safety
  is_archived BOOLEAN DEFAULT FALSE,
  archived_at TIMESTAMP WITH TIME ZONE,
  archived_reason TEXT,
  archived_by UUID REFERENCES auth.users(id),
  
  -- Track role transitions
  previous_role TEXT CHECK (previous_role IN ('student', 'lecturer', 'class_rep')),
  role_changed_at TIMESTAMP WITH TIME ZONE
);

-- Index for active enrollments
CREATE INDEX idx_enrollments_active 
  ON enrollments(user_id, course_id) 
  WHERE is_archived = FALSE;

-- Index for role queries
CREATE INDEX idx_enrollments_role 
  ON enrollments(user_id, role) 
  WHERE is_archived = FALSE AND role = 'class_rep';
```

**Rationale:**
- Soft-archive allows recovery if course change is reversed
- `previous_role` tracks role transitions for audit
- `role_changed_at` timestamps role downgrades

#### C. `files` Table - Add Ownership & Archive Fields

```sql
ALTER TABLE files ADD COLUMN (
  -- Ownership & control after uploader course change
  is_archived BOOLEAN DEFAULT FALSE,
  archived_at TIMESTAMP WITH TIME ZONE,
  archived_reason TEXT,
  archived_by UUID REFERENCES auth.users(id),
  
  -- Track uploader's role at upload time
  uploader_role_at_upload TEXT CHECK (uploader_role_at_upload IN ('student', 'class_rep', 'lecturer')),
  
  -- Current maintainer (may differ from uploader after course change)
  current_maintainer_id UUID REFERENCES auth.users(id),
  
  -- Flag: uploader no longer has edit/delete rights
  uploader_permissions_revoked BOOLEAN DEFAULT FALSE,
  permissions_revoked_at TIMESTAMP WITH TIME ZONE,
  permissions_revoked_reason TEXT
);

-- Index for active files
CREATE INDEX idx_files_active 
  ON files(unit_id, course_id) 
  WHERE is_archived = FALSE;

-- Index for uploader queries (including revoked permissions)
CREATE INDEX idx_files_uploader 
  ON files(uploader_id) 
  WHERE is_archived = FALSE;

-- Index for maintainer queries
CREATE INDEX idx_files_maintainer 
  ON files(current_maintainer_id) 
  WHERE is_archived = FALSE;
```

**Rationale:**
- `uploader_permissions_revoked` prevents old class reps from editing/deleting
- `current_maintainer_id` allows admin/new class rep to take control
- `uploader_role_at_upload` preserves context for attribution
- Indexes support both uploader and maintainer queries

#### D. `units` Table - Add Soft-Archive Fields

```sql
ALTER TABLE units ADD COLUMN (
  is_archived BOOLEAN DEFAULT FALSE,
  archived_at TIMESTAMP WITH TIME ZONE,
  archived_reason TEXT,
  archived_by UUID REFERENCES auth.users(id)
);

-- Index for active units
CREATE INDEX idx_units_active 
  ON units(course_id, period_id) 
  WHERE is_archived = FALSE;
```

**Rationale:**
- Allows archiving of old course units without deletion
- Preserves historical record for debugging

#### E. Create `course_change_audit_log` Table

```sql
CREATE TABLE course_change_audit_log (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id),
  old_course_id UUID NOT NULL REFERENCES courses(id),
  new_course_id UUID NOT NULL REFERENCES courses(id),
  old_role TEXT CHECK (old_role IN ('student', 'class_rep', 'lecturer')),
  new_role TEXT CHECK (new_role IN ('student', 'class_rep', 'lecturer')),
  old_joining_year INTEGER,
  new_joining_year INTEGER,
  
  -- What was archived
  archived_units_count INTEGER DEFAULT 0,
  archived_progress_records INTEGER DEFAULT 0,
  archived_bookmarks_count INTEGER DEFAULT 0,
  archived_annotations_count INTEGER DEFAULT 0,
  
  -- Shared resources preserved
  preserved_uploads_count INTEGER DEFAULT 0,
  
  -- Metadata
  initiated_by UUID REFERENCES auth.users(id),
  initiated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  completed_at TIMESTAMP WITH TIME ZONE,
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'failed', 'rolled_back')),
  error_message TEXT,
  
  -- Recovery info
  is_reversible BOOLEAN DEFAULT TRUE,
  reversal_deadline TIMESTAMP WITH TIME ZONE,
  
  CONSTRAINT course_change_audit_log_pkey PRIMARY KEY (id)
);

-- Indexes for audit queries
CREATE INDEX idx_course_change_audit_user 
  ON course_change_audit_log(user_id, initiated_at DESC);

CREATE INDEX idx_course_change_audit_status 
  ON course_change_audit_log(status, initiated_at DESC);
```

**Rationale:**
- Complete audit trail of all course changes
- Tracks what was archived vs preserved
- Enables recovery/rollback if needed
- Supports debugging and compliance

---

## 4. Ownership & Permission Rules

### 4.1 File Ownership After Course Change

**Before Course Change:**
- Class rep can upload, edit, delete their own files
- Files belong to the course/unit

**After Class Rep Changes Course:**
1. **Immediate Actions:**
   - Set `uploader_permissions_revoked = TRUE`
   - Set `permissions_revoked_at = NOW()`
   - Set `permissions_revoked_reason = 'Uploader changed course'`
   - Set `current_maintainer_id = NULL` (or assign to new class rep)

2. **Permission Checks:**
   - Old class rep cannot edit/delete files where `uploader_permissions_revoked = TRUE`
   - New class rep (if assigned) can edit/delete via `current_maintainer_id`
   - Admin can always manage

3. **Attribution:**
   - Display: "Uploaded by [Name] (Former Class Rep)"
   - Preserve `uploader_id` for historical reference
   - Show `uploader_role_at_upload` in metadata

### 4.2 Unit Enrollment Ownership

**Before Course Change:**
- Student is enrolled in units for their course
- Enrollment records track progress

**After Course Change:**
1. **Immediate Actions:**
   - Set `is_archived = TRUE` on all old-course enrollments
   - Set `archived_at = NOW()`
   - Set `archived_reason = 'Student changed course'`
   - Set `archived_by = [admin_user_id]`

2. **Data Preservation:**
   - Old enrollment records remain queryable for audit
   - Progress/completion data preserved in archive
   - Can be recovered if course change is reversed

3. **New Course:**
   - Create fresh enrollment records
   - Start with `current_year_of_study = 1` (or appropriate level)
   - No progress/history from old course

---

## 5. Content Visibility Query Logic

### 5.1 Correct Visibility Rule

**Query Pattern for Fetching Content:**

```sql
-- Get all content visible to a student
SELECT * FROM files
WHERE 
  -- Must be in student's course
  course_id = $1
  
  -- Must be in student's current year or earlier (for revision)
  AND (
    SELECT current_year_of_study FROM student_academic_info 
    WHERE user_id = $2 AND is_archived = FALSE
  ) >= (
    SELECT year_level FROM academic_periods 
    WHERE id = files.period_id
  )
  
  -- Must not be archived
  AND files.is_archived = FALSE
  
  -- Must be in current semester or earlier
  AND (
    SELECT current_semester_id FROM student_academic_info 
    WHERE user_id = $2 AND is_archived = FALSE
  ) >= files.period_id
  
ORDER BY files.created_at DESC;
```

**Key Points:**
- Filter by `course_id` (not cohort_year)
- Filter by `current_year_of_study` (actual stage, not joining_year)
- Allow access to current + previous years (for revision)
- Exclude future content
- Exclude archived content

### 5.2 Incorrect Patterns to Avoid

❌ **DO NOT:**
```sql
-- WRONG: Assumes linear cohort progression
WHERE joining_year = 2024 AND YEAR(NOW()) - joining_year = 2
-- This forces 2024 cohort into Year 2 content regardless of actual stage

-- WRONG: Mixes cohort with current stage
WHERE cohort_year = $1 AND current_year = 2
-- These are different concepts

-- WRONG: Excludes previous years
WHERE current_year_of_study = $1
-- Students need access to Year 1 content even if in Year 2
```

### 5.3 Implementation in Services

**Academic Config Service:**
```typescript
// Get visible content for student
static async getVisibleContent(
  userId: string,
  courseId: string,
  options?: { includeArchived?: boolean }
): Promise<Content[]> {
  const studentInfo = await this.getStudentAcademicInfo(userId);
  
  if (!studentInfo || studentInfo.course.id !== courseId) {
    return [];
  }
  
  // Query: current_year_of_study + all previous years
  const maxYear = studentInfo.currentYear;
  
  return await supabase
    .from('files')
    .select('*')
    .eq('course_id', courseId)
    .lte('year_level', maxYear)  // Current + previous years
    .eq('is_archived', options?.includeArchived ? undefined : false)
    .order('created_at', { ascending: false });
}
```

---

## 6. Role Transition Mechanics

### 6.1 Class Rep → Student Transition

**Trigger:** Class rep initiates course change

**Atomic Operations:**

```sql
BEGIN TRANSACTION;

-- 1. Archive old course enrollment
UPDATE enrollments 
SET 
  is_archived = TRUE,
  archived_at = NOW(),
  archived_reason = 'Class rep changed course',
  archived_by = $admin_id,
  previous_role = 'class_rep',
  role_changed_at = NOW()
WHERE user_id = $user_id AND course_id = $old_course_id;

-- 2. Archive old course academic info
UPDATE student_academic_info 
SET 
  is_archived = TRUE,
  archived_at = NOW(),
  archived_reason = 'Class rep changed course',
  archived_by = $admin_id,
  previous_course_id = course_id,
  previous_joining_year = joining_year
WHERE user_id = $user_id AND course_id = $old_course_id;

-- 3. Archive all old-course units for this student
UPDATE unit_enrollments 
SET 
  is_archived = TRUE,
  archived_at = NOW(),
  archived_reason = 'Student changed course'
WHERE user_id = $user_id AND unit_id IN (
  SELECT id FROM units WHERE course_id = $old_course_id
);

-- 4. Revoke permissions on old-course uploads
UPDATE files 
SET 
  uploader_permissions_revoked = TRUE,
  permissions_revoked_at = NOW(),
  permissions_revoked_reason = 'Uploader changed course'
WHERE uploader_id = $user_id AND course_id = $old_course_id;

-- 5. Create new enrollment in new course
INSERT INTO enrollments (user_id, course_id, joining_year, role)
VALUES ($user_id, $new_course_id, $new_joining_year, 'student');

-- 6. Create new academic info in new course
INSERT INTO student_academic_info (
  user_id, course_id, course_code, course_name, 
  joining_year, current_year_of_study, current_semester_id
)
VALUES (
  $user_id, $new_course_id, $new_course_code, $new_course_name,
  $new_joining_year, 1, $new_current_semester_id
);

-- 7. Log the course change
INSERT INTO course_change_audit_log (
  user_id, old_course_id, new_course_id,
  old_role, new_role, old_joining_year, new_joining_year,
  archived_units_count, preserved_uploads_count,
  initiated_by, status
)
VALUES (
  $user_id, $old_course_id, $new_course_id,
  'class_rep', 'student', $old_joining_year, $new_joining_year,
  $archived_units_count, $preserved_uploads_count,
  $admin_id, 'completed'
);

COMMIT;
```

**Guarantees:**
- All old-course personal state archived atomically
- Role downgrade happens immediately
- Shared resources preserved with revoked permissions
- Audit trail complete
- Rollback possible if transaction fails

### 6.2 Student → Student Transition

**Trigger:** Normal student initiates course change

**Same as above, but:**
- `old_role = 'student'` (not class_rep)
- No permissions to revoke (students don't upload)
- Simpler operation

---

## 7. Data Integrity Constraints

### 7.1 Invariants

**I1: Active Enrollment Uniqueness**
```sql
-- Only one active enrollment per user per course
ALTER TABLE enrollments 
ADD CONSTRAINT unique_active_enrollment 
UNIQUE (user_id, course_id) 
WHERE is_archived = FALSE;
```

**I2: Active Academic Info Uniqueness**
```sql
-- Only one active academic info per user
ALTER TABLE student_academic_info 
ADD CONSTRAINT unique_active_academic_info 
UNIQUE (user_id) 
WHERE is_archived = FALSE;
```

**I3: Current Year Validity**
```sql
-- current_year_of_study must be between 1 and course duration
ALTER TABLE student_academic_info 
ADD CONSTRAINT valid_current_year 
CHECK (current_year_of_study >= 1 AND current_year_of_study <= 4);
```

**I4: Archived Records Immutable**
```sql
-- Archived records should not be updated (only created)
-- Enforce via application logic:
-- - Check is_archived = TRUE before UPDATE
-- - Reject if true
```

### 7.2 Referential Integrity

**Preserve on Archive:**
- Archived enrollments keep `course_id` reference
- Archived academic info keeps `course_id` reference
- Archived files keep `unit_id` reference
- No cascading deletes

**Prevent Orphans:**
- Cannot delete course if active enrollments exist
- Cannot delete unit if active files exist
- Use soft-delete for courses/units instead

---

## 8. Permission Boundaries

### 8.1 Who Can Change Course?

**Allowed:**
- Student (self-service via settings)
- Admin (on behalf of student)

**Not Allowed:**
- Class rep (must downgrade first)
- Lecturer (separate flow)

### 8.2 Who Can Edit/Delete Files?

**Before Course Change:**
- Uploader (class rep or lecturer)
- Course admin
- System admin

**After Uploader Changes Course:**
- Uploader: **NO** (permissions revoked)
- New class rep (if assigned): **YES** (via `current_maintainer_id`)
- Course admin: **YES**
- System admin: **YES**

### 8.3 Who Can View Archived Records?

**Allowed:**
- System admin (full audit access)
- Course admin (course-level audit)
- User themselves (for recovery requests)

**Not Allowed:**
- Other students
- Other class reps
- Lecturers (unless admin)

---

## 9. Recovery & Rollback

### 9.1 Course Change Reversal

**Scenario:** Course change was initiated by mistake

**Reversal Window:** 24 hours (configurable)

**Reversal Process:**
```sql
BEGIN TRANSACTION;

-- 1. Restore old enrollment
UPDATE enrollments 
SET is_archived = FALSE
WHERE user_id = $user_id AND course_id = $old_course_id;

-- 2. Restore old academic info
UPDATE student_academic_info 
SET is_archived = FALSE
WHERE user_id = $user_id AND course_id = $old_course_id;

-- 3. Restore old unit enrollments
UPDATE unit_enrollments 
SET is_archived = FALSE
WHERE user_id = $user_id AND unit_id IN (
  SELECT id FROM units WHERE course_id = $old_course_id
);

-- 4. Restore permissions on old-course uploads
UPDATE files 
SET 
  uploader_permissions_revoked = FALSE,
  permissions_revoked_at = NULL
WHERE uploader_id = $user_id AND course_id = $old_course_id;

-- 5. Archive new course records
UPDATE enrollments 
SET is_archived = TRUE
WHERE user_id = $user_id AND course_id = $new_course_id;

-- 6. Log the reversal
UPDATE course_change_audit_log 
SET status = 'rolled_back'
WHERE user_id = $user_id AND status = 'completed'
ORDER BY initiated_at DESC LIMIT 1;

COMMIT;
```

**Guarantees:**
- All state restored to pre-change condition
- Audit trail shows reversal
- No data loss

### 9.2 Admin Recovery

**Scenario:** Student needs to recover archived data

**Process:**
1. Admin queries `course_change_audit_log` for the change
2. Admin can view archived records via `is_archived = TRUE` filter
3. Admin can manually restore specific records
4. All actions logged with `archived_by` and `initiated_by`

---

## 10. Query Patterns Reference

### 10.1 Get Active Student Info

```typescript
// Get current active academic info (not archived)
const studentInfo = await supabase
  .from('student_academic_info')
  .select('*')
  .eq('user_id', userId)
  .eq('is_archived', false)
  .single();
```

### 10.2 Get Visible Content

```typescript
// Get content visible to student (current + previous years)
const content = await supabase
  .from('files')
  .select('*')
  .eq('course_id', studentInfo.course_id)
  .lte('year_level', studentInfo.current_year_of_study)
  .eq('is_archived', false)
  .order('created_at', { ascending: false });
```

### 10.3 Get Editable Files (for uploader)

```typescript
// Get files uploader can still edit
const editableFiles = await supabase
  .from('files')
  .select('*')
  .eq('uploader_id', userId)
  .eq('uploader_permissions_revoked', false)
  .eq('is_archived', false);
```

### 10.4 Get Course Change History

```typescript
// Get all course changes for a user
const history = await supabase
  .from('course_change_audit_log')
  .select('*')
  .eq('user_id', userId)
  .order('initiated_at', { ascending: false });
```

---

## 11. Edge Cases & Handling

### 11.1 Student Changes Course Mid-Semester

**Handling:**
- All in-flight uploads complete normally
- Permissions revoked after completion
- Progress archived immediately
- New course starts fresh

### 11.2 Class Rep Changes Course, Then Wants to Upload to Old Course

**Handling:**
- Cannot upload (permissions revoked)
- Must request new class rep to upload
- Or request admin to restore permissions (with audit)

### 11.3 Student Defers Year, Then Changes Course

**Handling:**
- `current_year_of_study` remains at deferred level
- Content visibility respects deferred year
- Course change archives deferred state
- New course starts at appropriate level

### 11.4 Multiple Course Changes in Succession

**Handling:**
- Each change creates new audit log entry
- Previous archives remain intact
- Only most recent active enrollment is active
- All previous states recoverable

---

## 12. Implementation Checklist

- [ ] Add soft-archive columns to `student_academic_info`
- [ ] Add soft-archive columns to `enrollments`
- [ ] Add ownership/permission columns to `files`
- [ ] Add soft-archive columns to `units`
- [ ] Create `course_change_audit_log` table
- [ ] Create indexes for performance
- [ ] Implement atomic course-change transaction
- [ ] Implement content visibility query logic
- [ ] Implement permission checks in file operations
- [ ] Implement recovery/rollback procedures
- [ ] Add audit logging to all course-change operations
- [ ] Create RLS policies for archived data access
- [ ] Add data integrity constraints
- [ ] Test edge cases and rollback scenarios

---

## 13. Success Criteria

✅ **Data Integrity:**
- No accidental deletion of shared resources
- All personal state safely archived
- Audit trail complete and immutable

✅ **Role Transitions:**
- Class reps lose permissions immediately
- Students become fresh in new course
- No lingering access to old course

✅ **Content Visibility:**
- Students see only appropriate content
- Visibility based on actual stage, not cohort
- Previous years accessible for revision

✅ **Recovery:**
- All archived data recoverable
- Course changes reversible within window
- Admin can restore specific records

✅ **Performance:**
- Active queries fast (indexed)
- Archive queries efficient
- No N+1 problems

