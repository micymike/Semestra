# 🧠 Semestra — AI Agent Context File

This file provides persistent context for AI coding agents working on the Semestra codebase.

Agents MUST follow this document to ensure consistency, architecture integrity, and product alignment.

---

# 📌 Product Overview

Semestra is a mobile-first academic platform that organizes university communication and materials by:

Course → Academic Year → Semester → Unit → Content

The goal is to replace chaotic group chats with structured, searchable academic spaces.

Semestra is NOT a social media app.
Semestra is a productivity + academic infrastructure tool.

---

# 🎯 Core Product Principles

1. Structure over chaos
2. Official information separated from discussion
3. Persistent academic archive across years
4. Fast retrieval of materials
5. Minimal visual noise
6. Mobile-first experience
7. Privacy within course boundaries

Agents must prioritize clarity, performance, and reliability over flashy features.

---

# 🏗 System Architecture

Frontend-driven architecture (no custom backend server).

All services are consumed directly from the mobile app.

Tech stack:

- React Native (TypeScript)
- Expo (preferred)
- Prisma ORM
- Hosted PostgreSQL database
- Cloudinary for file storage
- Supabase/Firebase for authentication
- OpenAI (or equivalent) for AI features

Agents MUST NOT introduce a traditional backend server unless explicitly instructed.

---

# 🧱 Core Data Hierarchy

Course
  └── AcademicYear
        └── Semester
              └── Unit
                    ├── Announcements (official)
                    ├── Files
                    └── Discussion

All features must respect this hierarchy.

---

# 👥 Roles & Permissions

## Student
- Can view content in joined courses
- Can participate in discussion
- Can upload files (if allowed)

## Class Representative / Admin
- Can post announcements
- Can pin content
- Can moderate discussions
- Can manage unit structure

Agents MUST enforce role-based restrictions in UI and logic.

---

# 📱 Core Feature Modules

## Authentication
- Email or student-based signup
- Join course via invite code

## Course Dashboard
- Shows current semester units
- Displays recent announcements
- Provides global search

## Unit Module

Each unit contains three tabs:

### Announcements
- Official posts only
- Rep/admin posting only
- Supports files and links
- Chronological order
- Pinning supported

### Files
- Repository of academic materials
- Stored via Cloudinary
- Tag-based organization
- Preview + download

### Discussion
- Student conversation space
- Threaded replies preferred
- Moderation tools required

---

# 🔎 Search Requirements

Search must support filtering by:

- Unit
- Academic year
- Semester
- File type
- Keywords

Agents should design search to scale to large datasets.

---

# 🤖 AI Features Context

AI is a SUPPORT tool, not the core experience.

Phase 1 AI capabilities:

- Announcement summarization
- Deadline extraction
- File topic extraction

Phase 2:

- Unit-aware Q&A assistant
- Semantic search

Agents MUST ensure AI outputs are clearly labeled as generated.

---

# ☁️ File Handling Rules

All files are stored in Cloudinary.

Agents MUST:

- Use secure upload presets or signed uploads
- Store metadata in database
- Support preview and download
- Handle large file sizes gracefully

File types include:

- PDFs
- Images
- Documents
- Slides

---

# 🎨 UI / UX Guidelines

Theme:

- Background: Black → Grey gradient
- Primary action color: Orange
- Text: White / Light grey

Design principles:

- Clean and minimal
- Focus on readability
- Large touch targets
- Avoid visual clutter
- No social-media-style distractions

Animations should be subtle.

---

# ⚡ Performance Guidelines

Agents should prioritize:

- Fast load times
- Efficient data fetching
- Offline tolerance where possible
- Minimal battery usage
- Scalable list rendering

Avoid unnecessary re-renders.

---

# 🔐 Security & Privacy

- Access restricted to course members
- No public browsing of course content
- Protect file URLs where possible
- Validate permissions on all actions

---

# 🚫 Non-Goals

Agents MUST NOT introduce:

- Social feeds
- Public commenting across courses
- Random chat rooms
- Gamification features unrelated to academics
- Cryptocurrency/blockchain integrations
- Ads (unless explicitly requested)

Semestra is not a social network.

---

# 🧩 Code Quality Expectations

- Use TypeScript strictly
- Follow modular architecture
- Write readable, maintainable code
- Avoid premature optimization
- Prefer simple solutions

Document complex logic.

---

# 🧭 Future Expansion Considerations

Design decisions should not block future features such as:

- Lecturer accounts
- Institutional partnerships
- Web dashboard
- Advanced AI analytics
- Cross-course features

---

# 🏁 Guiding Philosophy

Semestra should feel like:

"A calm, structured academic workspace that never loses important information."

Agents should continually ask:

Does this improve organization, clarity, or retrieval of academic content?

If not, reconsider implementation.
