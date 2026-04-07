# Course Change & Content Visibility Redesign
## Design Document (Design-First Workflow)

**Feature Name:** course-change-redesign  
**Status:** Design Phase  
**Last Updated:** April 4, 2026  

---

## 1. PROBLEM STATEMENT

### Current Issues

1. **Unsafe Course Change Logic**
   - No confirmation modal with proper warnings
   - No role-aware handling for class representatives
   - No distinction between personal academic state vs shared resources
   - Potential data loss without recovery mechanism

2. **Broken Content Visibility**
   - System relies on `joining_year`/`cohort_year` instead of actual academic stage
   - Students forced into content for their cohort's expected level, not their actual level
   - No support for deferred/repeated students or off-cycle progression
   - Mixing of identity data (cohort_year) with visibility data (current_year_of_study)

3. **Class Rep Transition Issues**
   - No mechanism to preserve shared resources when class rep changes course
   - No role downgrade logic
   - Potential loss of community-facing academic materials

---

## 2. DESIGN PRINCIPLES

### A. Data Integrity First
- Use soft-delete/archive patterns, never hard-delete
- Preserve all shared/public resources
- Maintain creator attribution
- Enable recovery for debugging/admin intervention

### B. Role-Aware Operations
- Different workflows for students vs class reps
- Clear permission boundaries
- Immediate revocation of class-rep permissions on course change

### C. Separation of Concerns
- **Identity Data:** `cohort_year`, `joining_year` (historical, immutable)
- **Academic Stage Data:** `current_year_of_study`, `current_semester` (mutable, for visibility)
- **Personal State:** User-specific progress, bookmarks, annotations (course-bound, archivable)
- **Shared Resources:** Uploaded materials, community content (course-independent, preserved)

### D. Content Visibility
- Students see content up to their current academic stage
- Previous years available for reference/revision
- Future content hidden by default
- Based on actual stage, not cohort expectations

---

## 3. DATA MODEL CHANGES

### 3.1 Schema Updates Required

#### A. Extend `student_academic_info` table

```sql
-- Add soft-archive fields
ALTER TABLE student_academic_info ADD COLUMN IF NOT EXISTS (
    is_archived BOOLEAN DEFAULT FALSE,
    archived_at TIMESTAMP WITH TIME ZONE,
    archived_reason TEXT,
    archived_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    previous_course_id UUID REFERENCES courses(id) ON DELETE SET NULL,
    previous_joining_year INTEGER,
    previous_current_year INTEGER
);

-- Index for active records queries
CREATE INDEX IF NOT EXISTS idx_student_academic_info_active 
    ON student_academic_info(user_id, is_archived) 
    WHERE is_archived = FALSE;
```

**Rationale:**
- `is_archived` allows soft-delete without data loss
- `archived_at`, `archived_reason`, `archived_by` enable audit trail
- `previous_*` fields preserve history for recovery/debugging

#### B. Extend `enrollments` table

```sql
ALTER TABLE enrollments ADD COLUMN IF NOT EXISTS (
    is_archived BOOLEAN DEFAULT FALSE,
    archived_at TIMESTAMP WITH TIME ZONE,
    archived_reason TEXT,
    archived_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_enrollments_active 
    ON enrollments(user_id, course_id, is_archived) 
    WHERE is_archived = FALSE;
```

**Rationale:**
- Track which enrollments are active vs archived
- Preserve enrollment history for audit

#### C. Extend `files` table (for shared resources)

```sql
ALTER TABLE files ADD COLUMN IF NOT EXISTS (
    is_legacy_contributor BOOLEAN DEFAULT FALSE,
    original_uploader_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    original_uploader_role TEXT,
    original_course_id UUID REFERENCES courses(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_files_legacy_contributor 
    ON files(original_uploader_id, is_legacy_contributor);
```

**Rationale:**
- Track when uploader is no longer active class rep
- Preserve original course context
- Enable "Legacy Contributor" badge

#### D. Create `course_change_audit` table

```sql
CREATE TABLE IF NOT EXISTS course_change_audit (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    old_course_id UUID REFERENCES courses(id) ON DELETE SET NULL,
    new_course_id UUID REFERENCES courses(id) ON DELETE SET NULL,
    old_role TEXT,
    new_role TEXT,
    archived_records_count INTEGER,
    preserved_resources_count INTEGER,
    reason TEXT,
    initiated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    completed_at TIMESTAMP WITH TIME ZONE
);

CREATE INDEX IF NOT EXISTS idx_course_change_audit_user_id 
    ON course_change_audit(user_id, created_at DESC);
```

**Rationale:**
- Complete audit trail of all course changes
- Track what was archived vs preserved
- Enable recovery and debugging

---

### 3.2 Data Model Clarity

| Field | Purpose | Mutability | Usage |
|-------|---------|-----------|-------|
| `cohort_year` | Year student joined (identity) | Immutable | Historical reference, audit |
| `joining_year` | Year enrolled in course | Immutable | Cohort grouping, period management |
| `current_year_of_study` | Actual academic year now | Mutable | **Content visibility filtering** |
| `current_semester` | Actual semester now | Mutable | **Content visibility filtering** |
| `course_id` | Active course enrollment | Mutable on change | **Content filtering** |
| `role` | User role (student/class_rep) | Mutable on change | **Permission checks** |

---

## 4. COURSE CHANGE WORKFLOW

### 4.1 Normal Student Course Change

#### Flow Diagram
```
Student initiates course change
    ↓
Show confirmation modal with warning
    ↓
User confirms (explicit action required)
    ↓
[Backend] Archive personal academic state
    ├─ Mark old enrollment as archived
    ├─ Archive unit enrollments
    ├─ Archive progress records
    ├─ Archive bookmarks/starred items
    ├─ Archive personal annotations
    ├─ Archive dashboard customizations
    └─ Create audit record
    ↓
[Backend] Create new enrollment
    ├─ Insert new student_academic_info
    ├─ Set current_year_of_study = 1
    ├─ Set current_semester = first active period
    └─ Set role = 'student'
    ↓
[Frontend] Refresh UI
    ├─ Show success message
    ├─ Reload dashboard
    └─ Redirect to new course content
```

#### Data Operations

**Archive Old Course State:**
```typescript
async archiveStudentCourseState(userId: string, oldCourseId: string): Promise<void> {
  const now = new Date().toISOString();
  
  // 1. Archive student_academic_info
  await supabase
    .from('student_academic_info')
    .update({
      is_archived: true,
      archived_at: now,
      archived_reason: 'Course change',
      archived_by: userId
    })
    .eq('user_id', userId)
    .eq('course_id', oldCourseId);
  
  // 2. Archive enrollments
  await supabase
    .from('enrollments')
    .update({
      is_archived: true,
      archived_at: now,
      archived_reason: 'Course change',
      archived_by: userId
    })
    .eq('user_id', userId)
    .eq('course_id', oldCourseId);
  
  // 3. Archive unit enrollments (if exists)
  await supabase
    .from('unit_enrollments')
    .update({
      is_archived: true,
      archived_at: now,
      archived_reason: 'Course change'
    })
    .eq('user_id', userId)
    .in('unit_id', 
      supabase
        .from('units')
        .select('id')
        .eq('course_id', oldCourseId)
    );
  
  // 4. Archive personal annotations/bookmarks
  await supabase
    .from('file_annotations')
    .update({
      is_archived: true,
      archived_at: now
    })
    .eq('user_id', userId)
    .in('file_id',
      supabase
        .from('files')
        .select('id')
        .eq('course_id', oldCourseId)
    );
  
  // 5. Create audit record
  await supabase
    .from('course_change_audit')
    .insert({
      user_id: userId,
      old_course_id: oldCourseId,
      old_role: 'student',
      new_role: 'student',
      archived_records_count: 5, // Placeholder
      preserved_resources_count: 0,
      reason: 'Student initiated course change',
      initiated_by: userId,
      created_at: now
    });
}
```

**Create New Course Enrollment:**
```typescript
async enrollStudentInNewCourse(
  userId: string,
  newCourseId: string,
  joiningYear: number
): Promise<StudentAcademicInfo> {
  // 1. Create new enrollment
  await supabase
    .from('enrollments')
    .insert({
      user_id: userId,
      course_id: newCourseId,
      joining_year: joiningYear,
      role: 'student'
    });
  
  // 2. Get first active period for course
  const { data: firstPeriod } = await supabase
    .from('academic_periods')
    .select('id')
    .eq('course_id', newCourseId)
    .eq('is_active', true)
    .order('sequence')
    .limit(1)
    .single();
  
  // 3. Create new student_academic_info
  const newInfo: StudentAcademicInfo = {
    user_id: userId,
    course_id: newCourseId,
    joining_year: joiningYear,
    current_year_of_study: 1,
    current_semester: firstPeriod?.id || null,
    current_period_id: firstPeriod?.id || null,
    group_name: 'General Class',
    is_archived: false
  };
  
  const { data } = await supabase
    .from('student_academic_info')
    .insert(newInfo)
    .select()
    .single();
  
  return data;
}
```

---

### 4.2 Class Representative Course Change

#### Flow Diagram
```
Class rep initiates course change
    ↓
Show confirmation modal with warning
    ├─ "You will lose class_rep status"
    ├─ "Your uploads will be preserved"
    └─ "You'll become a student in the new course"
    ↓
User confirms
    ↓
[Backend] Archive personal academic state (same as student)
    ↓
[Backend] Downgrade role
    ├─ Set role = 'student' in old course
    ├─ Mark as legacy contributor in files
    ├─ Update files table: is_legacy_contributor = true
    └─ Create audit record with role change
    ↓
[Backend] Create new enrollment
    ├─ Insert new enrollment with role = 'student'
    ├─ Create new student_academic_info
    └─ Set current_year_of_study = 1
    ↓
[Frontend] Show success message
    ├─ "Your uploads are preserved"
    ├─ "You're now a student in [New Course]"
    └─ Redirect to new course
```

#### Data Operations

**Downgrade Class Rep Role:**
```typescript
async downgradeClassRepRole(userId: string, oldCourseId: string): Promise<void> {
  const now = new Date().toISOString();
  
  // 1. Update enrollment role to student
  await supabase
    .from('enrollments')
    .update({ role: 'student' })
    .eq('user_id', userId)
    .eq('course_id', oldCourseId);
  
  // 2. Mark all their uploads as legacy
  const { data: userFiles } = await supabase
    .from('files')
    .select('id')
    .eq('uploader_id', userId)
    .eq('course_id', oldCourseId);
  
  if (userFiles && userFiles.length > 0) {
    await supabase
      .from('files')
      .update({
        is_legacy_contributor: true,
        original_uploader_id: userId,
        original_uploader_role: 'class_rep',
        original_course_id: oldCourseId
      })
      .in('id', userFiles.map(f => f.id));
  }
  
  // 3. Revoke class-rep permissions
  // (Remove from any class_rep_permissions table if exists)
  
  // 4. Update audit record
  await supabase
    .from('course_change_audit')
    .update({
      old_role: 'class_rep',
      new_role: 'student',
      preserved_resources_count: userFiles?.length || 0,
      completed_at: now
    })
    .eq('user_id', userId)
    .eq('old_course_id', oldCourseId)
    .is('completed_at', null);
}
```

---

## 5. CONTENT VISIBILITY LOGIC

### 5.1 Visibility Rules

**A student should see content based on:**
- `course_id` = their current course
- `current_year_of_study` ≤ content's year level
- `current_semester` = content's semester (or all semesters if viewing year overview)

**Students should NOT see:**
- Content from courses they're not enrolled in
- Content from future academic years
- Content marked as archived/deleted

### 5.2 Query Implementation

#### Get Visible Content for Student

```typescript
async getVisibleContentForStudent(
  userId: string,
  contentType: 'notes' | 'topics' | 'resources' | 'all' = 'all'
): Promise<Content[]> {
  // 1. Get student's current academic info
  const { data: studentInfo } = await supabase
    .from('student_academic_info')
    .select('*')
    .eq('user_id', userId)
    .eq('is_archived', false)
    .single();
  
  if (!studentInfo) {
    throw new Error('Student academic info not found');
  }
  
  const {
    course_id,
    current_year_of_study,
    current_semester
  } = studentInfo;
  
  // 2. Build visibility query
  let query = supabase
    .from('files')
    .select('*')
    .eq('course_id', course_id)
    .eq('is_archived', false)
    .lte('year_level', current_year_of_study); // ← KEY: Use actual stage, not cohort
  
  // 3. Filter by semester if specified
  if (current_semester) {
    query = query.eq('semester_id', current_semester);
  }
  
  // 4. Filter by content type
  if (contentType !== 'all') {
    query = query.eq('category', contentType.toUpperCase());
  }
  
  const { data } = await query.order('created_at', { ascending: false });
  
  return data || [];
}
```

#### Get Content by Academic Stage (Admin/Class Rep View)

```typescript
async getContentByAcademicStage(
  courseId: string,
  yearOfStudy: number,
  semester?: string
): Promise<Content[]> {
  let query = supabase
    .from('files')
    .select('*')
    .eq('course_id', courseId)
    .eq('year_level', yearOfStudy)
    .eq('is_archived', false);
  
  if (semester) {
    query = query.eq('semester_id', semester);
  }
  
  const { data } = await query.order('created_at', { ascending: false });
  
  return data || [];
}
```

### 5.3 Content Metadata Requirements

Files table must include:
```sql
ALTER TABLE files ADD COLUMN IF NOT EXISTS (
    year_level INTEGER NOT NULL DEFAULT 1,
    semester_id UUID REFERENCES academic_periods(id),
    is_archived BOOLEAN DEFAULT FALSE,
    archived_at TIMESTAMP WITH TIME ZONE,
    archived_reason TEXT
);

CREATE INDEX IF NOT EXISTS idx_files_visibility 
    ON files(course_id, year_level, semester_id, is_archived);
```

---

## 6. PERMISSION BOUNDARIES

### 6.1 Student Permissions

| Action | Allowed | Notes |
|--------|---------|-------|
| View own course content | ✅ | Up to current academic stage |
| Change own course | ✅ | With confirmation modal |
| Edit own annotations | ✅ | On shared resources only |
| Delete own annotations | ✅ | Personal data only |
| Upload resources | ❌ | Students cannot upload |
| Manage cohorts | ❌ | Class rep only |
| Edit shared resources | ❌ | Class rep only |

### 6.2 Class Rep Permissions (Before Course Change)

| Action | Allowed | Notes |
|--------|---------|-------|
| View course content | ✅ | All years/semesters |
| Upload resources | ✅ | For their course |
| Edit own uploads | ✅ | Before course change |
| Delete own uploads | ✅ | Before course change |
| Manage cohorts | ✅ | For their course |
| Create periods | ✅ | For their course |
| Change course | ✅ | With confirmation modal |

### 6.3 Class Rep Permissions (After Course Change)

| Action | Allowed | Notes |
|--------|---------|-------|
| View course content | ✅ | As student (up to current stage) |
| Upload resources | ❌ | Lost class rep status |
| Edit old uploads | ❌ | Marked as legacy |
| Delete old uploads | ❌ | Marked as legacy |
| Manage cohorts | ❌ | Lost class rep status |
| Create periods | ❌ | Lost class rep status |

---

## 7. FRONTEND UX FLOWS

### 7.1 Student Course Change Modal

```
┌─────────────────────────────────────────────────────┐
│  ⚠️  CHANGE COURSE                                  │
├─────────────────────────────────────────────────────┤
│                                                     │
│  Changing your course will reset your academic     │
│  progress, enrolled units, and course-specific     │
│  learning data for your current course.            │
│                                                     │
│  This action should only be done if you are sure.  │
│                                                     │
│  ✓ Your account and profile will remain intact     │
│  ✓ Your settings and preferences are preserved     │
│  ✗ Enrolled units will be archived                 │
│  ✗ Academic progress will be reset                 │
│  ✗ Personal notes and bookmarks will be archived   │
│                                                     │
│  Current Course: [Computer Science]                │
│  New Course:     [Data Science]                    │
│                                                     │
│  [CANCEL]                    [CONFIRM CHANGE]      │
│                                                     │
└─────────────────────────────────────────────────────┘
```

### 7.2 Class Rep Course Change Modal

```
┌─────────────────────────────────────────────────────┐
│  ⚠️  CHANGE COURSE (CLASS REP)                      │
├─────────────────────────────────────────────────────┤
│                                                     │
│  Changing your course will:                        │
│                                                     │
│  ✗ Remove your class representative status         │
│  ✗ Archive your course-specific academic state     │
│  ✓ Preserve all your uploaded materials            │
│  ✓ Preserve your contributor attribution           │
│                                                     │
│  You will become a student in the new course.      │
│  To regain class rep status, you'll need to be     │
│  assigned by an administrator.                     │
│                                                     │
│  Current Course: [Computer Science] (Class Rep)    │
│  New Course:     [Data Science] (Student)          │
│                                                     │
│  [CANCEL]                    [CONFIRM CHANGE]      │
│                                                     │
└─────────────────────────────────────────────────────┘
```

---

## 8. SAFETY MECHANISMS

### 8.1 Soft-Delete Pattern

All archival uses soft-delete:
```typescript
// Never do this:
await supabase.from('enrollments').delete().eq('user_id', userId);

// Always do this:
await supabase
  .from('enrollments')
  .update({
    is_archived: true,
    archived_at: new Date().toISOString(),
    archived_reason: 'Course change',
    archived_by: userId
  })
  .eq('user_id', userId);
```

### 8.2 Audit Trail

Every course change creates an audit record:
```typescript
await supabase
  .from('course_change_audit')
  .insert({
    user_id: userId,
    old_course_id: oldCourseId,
    new_course_id: newCourseId,
    old_role: oldRole,
    new_role: newRole,
    archived_records_count: count,
    preserved_resources_count: resourceCount,
    reason: 'User initiated course change',
    initiated_by: userId,
    created_at: new Date().toISOString()
  });
```

### 8.3 Recovery Procedures

**Admin can recover archived state:**
```typescript
async recoverArchivedCourseState(
  userId: string,
  courseId: string,
  reason: string
): Promise<void> {
  const now = new Date().toISOString();
  
  // Unarchive all records
  await supabase
    .from('student_academic_info')
    .update({
      is_archived: false,
      archived_at: null,
      archived_reason: null,
      archived_by: null
    })
    .eq('user_id', userId)
    .eq('course_id', courseId);
  
  // Log recovery
  await supabase
    .from('course_change_audit')
    .insert({
      user_id: userId,
      old_course_id: courseId,
      reason: `Recovery: ${reason}`,
      initiated_by: getCurrentAdminId()
    });
}
```

---

## 9. IMPLEMENTATION PHASES

### Phase 1: Database Schema
- Add soft-archive columns to tables
- Create course_change_audit table
- Create indexes for performance
- Add year_level/semester_id to files

### Phase 2: Backend Services
- Implement archiveStudentCourseState()
- Implement enrollStudentInNewCourse()
- Implement downgradeClassRepRole()
- Implement content visibility queries
- Add audit logging

### Phase 3: Frontend UX
- Create course change confirmation modals
- Update settings screen
- Add role-aware messaging
- Implement success/error handling

### Phase 4: Testing & Validation
- Property-based tests for data integrity
- Role-based permission tests
- Content visibility tests
- Recovery/rollback tests

---

## 10. EDGE CASES & HANDLING

| Scenario | Handling |
|----------|----------|
| Student changes course mid-semester | Archive current semester progress, start fresh in new course |
| Class rep with pending uploads changes course | Allow uploads to complete, mark as legacy after |
| Student re-enrolls in old course | Create new enrollment, restore from archive if needed |
| Admin needs to recover archived state | Use recovery procedure with audit trail |
| Multiple course changes in short time | Each creates separate audit record |
| Class rep becomes student, then class rep again | Separate enrollments, no automatic restoration |

---

## 11. ACCEPTANCE CRITERIA

- [ ] All course-specific personal state is archived (not deleted)
- [ ] Shared resources are preserved with legacy contributor badge
- [ ] Class reps lose permissions immediately on course change
- [ ] Content visibility uses actual academic stage, not cohort year
- [ ] Students see content up to current year, not beyond
- [ ] All course changes create audit records
- [ ] Recovery procedures work for admin intervention
- [ ] No data loss in any scenario
- [ ] Role-aware UX messaging is clear and accurate
- [ ] Confirmation modals require explicit user action

---

## 12. QUESTIONS FOR REQUIREMENTS PHASE

1. Should we implement "Legacy Contributor" badge UI immediately, or defer?
2. Should admins have UI for recovery, or CLI-only for now?
3. Should we notify students/class reps via email on course change?
4. Should there be a cooldown period before re-enrolling in same course?
5. Should we preserve learning recommendations across course changes?

