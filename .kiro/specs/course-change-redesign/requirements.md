# Course Change & Content Visibility Redesign
## Requirements Document

**Version:** 1.0  
**Status:** Requirements Phase  
**Derived From:** Design Document  
**Last Updated:** March 28, 2026

---

## 1. Overview

This document specifies the functional and non-functional requirements for safely redesigning course-change logic and fixing content visibility to respect actual academic stage rather than cohort assumptions.

---

## 2. Functional Requirements

### 2.1 Course Change Workflow - Normal Student

**FR-2.1.1: Course Change Initiation**
- Student can initiate course change from Settings screen
- System displays strong confirmation modal with clear warning
- Warning text: "Changing your course will reset your academic progress, enrolled units, and course-specific learning data for your current course. This action should only be done if you are sure."
- Student must explicitly confirm (not just dismiss)

**FR-2.1.2: Course Change Execution**
- Upon confirmation, system atomically:
  - Archives all old-course personal academic state
  - Creates fresh enrollment in new course
  - Resets academic progress to Year 1
  - Preserves global account data (profile, auth, settings)
- Operation completes or fails entirely (no partial states)

**FR-2.1.3: Data Preservation**
- All archived data remains queryable for audit/recovery
- Student can request recovery within 24 hours
- Admin can view and restore archived records

**FR-2.1.4: Confirmation & Feedback**
- System confirms successful course change
- Shows new course details
- Displays what was archived (units, progress, etc.)
- Provides recovery instructions if needed

### 2.2 Course Change Workflow - Class Representative

**FR-2.2.1: Class Rep Course Change Initiation**
- Class rep can initiate course change from Settings
- System displays role-specific warning:
  - "You are a Class Representative. Changing your course will:"
  - "• Remove your Class Rep role"
  - "• Archive your course-specific academic progress"
  - "• Preserve all materials you uploaded (with 'Former Class Rep' attribution)"
  - "• Revoke your ability to edit/delete old-course materials"
  - "This action cannot be undone immediately."

**FR-2.2.2: Role Downgrade**
- Upon confirmation, class rep role is removed entirely
- User becomes normal `student` in new course
- User does NOT remain class rep in old course
- If class rep status needed in new course, must go through fresh assignment

**FR-2.2.3: Shared Resource Preservation**
- All uploaded notes, topics, materials preserved
- Contributor attribution maintained
- Display as: "Uploaded by [Name] (Former Class Rep)"
- Resources remain accessible to course community

**FR-2.2.4: Permission Revocation**
- Class rep can no longer edit/delete old-course uploads
- New class rep (if assigned) can manage old uploads
- Admin can always manage
- Revocation is immediate and irreversible

**FR-2.2.5: Audit Trail**
- Course change logged with:
  - Old role, new role
  - Old course, new course
  - Timestamp, initiated by
  - Count of archived items
  - Count of preserved uploads

### 2.3 Content Visibility - Correct Filtering

**FR-2.3.1: Visibility Based on Actual Stage**
- Content shown to student based on:
  - `course_id` (must match student's current course)
  - `current_year_of_study