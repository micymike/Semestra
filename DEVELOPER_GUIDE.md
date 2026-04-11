# Semestra Developer Guide

## Overview

Semestra is an academic management platform that has been **simplified from a complex 5-step onboarding flow to a streamlined invite code system**. This guide explains the current architecture, how the system works, and what developers need to know.

## Current Architecture

### **Simplified User Flow**

**Before (Complex):**
```
Sign Up/In Welcome Profile Setup Course Selection Academic Info Group Selection Complete
```

**Now (Simplified):**
```
Sign Up/In Invite Code Screen (if no enrollments) Main App
```

### **Key Changes Made**

1. **Removed Complex Onboarding**: Eliminated the 5-step onboarding process
2. **Invite Code System**: Class Representatives generate 4-character alphanumeric codes
3. **Direct Unit Access**: Students join units by entering invite codes
4. **Simplified Auth Flow**: No more complex academic info requirements
5. **Clean Architecture**: Removed OnboardingProvider and related complexity

## Core Components

### **Authentication System**

**Files:**
- `contexts/auth-context.tsx` - Main authentication context
- `app/auth.tsx` - Authentication screen
- `app/auth/invite-code-screen.tsx` - Invite code input for new users

**Flow:**
1. User signs up with email/password or Google
2. If user has no enrollments, they see invite code screen
3. User enters 4-character code to join a unit
4. Once enrolled, full app access is granted

### **Invite Code System**

**Files:**
- `lib/admin-service.ts` - Invite code generation and validation
- `components/admin/ClassRepInviteModal.tsx` - Code generation UI for class reps
- `components/admin/StudentJoinModal.tsx` - Code input UI for students
- `app/(tabs)/settings.tsx` - Integration point for invite codes

**How It Works:**
1. **Class Reps** generate invite codes with:
   - 4-character alphanumeric codes (e.g., "A7X9")
   - Maximum usage limits
   - Expiration dates
   - Associated with specific units

2. **Students** join units by:
   - Entering the 4-character code
   - System validates code and enrolls them
   - Automatic role assignment (student)

### **Role Management**

**Roles:**
- `student` - Default role for all new users
- `class_rep` - Can generate invite codes and manage unit members
- `lecturer` - Can manage unit content
- `admin` - System administrator (assigned manually in database)

**Role Assignment:**
- Students start with `student` role
- Class Reps and Lecturers are assigned via Admin Panel
- Admin role requires database-level assignment

## Database Schema

### **Key Tables**

```sql
-- Core authentication
users (id, email, full_name, role, is_active)

-- Unit management
units (id, name, code, course_id, created_by)
enrollments (id, user_id, unit_id, role, is_active, enrolled_at)

-- Invite codes
invite_codes (id, unit_id, code, max_uses, uses_count, expires_at, is_active)

-- Academic info (optional in simplified flow)
student_academic_info (id, user_id, course_id, course_name, joining_year, current_year)
```

### **Relationships**

- `users` 1:N `enrollments`
- `units` 1:N `enrollments`
- `units` 1:N `invite_codes`
- `enrollments` links users to units with roles

## File Structure

### **Authentication**
```
contexts/
  auth-context.tsx          # Main auth logic, simplified onboarding
app/
  auth.tsx                  # Auth screen with invite code routing
  auth/
    invite-code-screen.tsx  # Invite code input UI
```

### **Admin Components**
```
components/admin/
  AdminPanel.tsx           # Member management, role assignment
  ClassRepInviteModal.tsx  # Invite code generation
  StudentJoinModal.tsx     # Invite code input
```

### **Services**
```
lib/
  admin-service.ts          # Invite code CRUD, member management
  notification-service.ts  # Push notifications
  supabase-client.ts       # Database client
```

## Development Guidelines

### **Adding New Features**

1. **Authentication Changes**:
   - Modify `contexts/auth-context.tsx`
   - Update `app/auth.tsx` if needed
   - Test both email and Google auth flows

2. **Invite Code Features**:
   - Add methods to `lib/admin-service.ts`
   - Update UI components in `components/admin/`
   - Test code generation and validation

3. **Role-Based Features**:
   - Check roles using `useAuth()` hook
   - Implement role checks in UI components
   - Test with different user roles

### **Common Patterns**

**Authentication Check:**
```typescript
const { user, role } = useAuth();
if (!user) {
  // Redirect to auth
}
if (role !== 'class_rep') {
  // Hide class rep features
}
```

**Invite Code Generation:**
```typescript
const code = await AdminService.generateInviteCode(unitId, {
  maxUses: 10,
  expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) // 7 days
});
```

**Unit Enrollment:**
```typescript
const result = await AdminService.joinUnitWithCode('A7X9');
if (result.success) {
  // User joined unit successfully
}
```

### **State Management**

**Simplified Approach:**
- Use local state for simple UI state
- Use `useAuth()` for authentication
- Use `useDataWithCache()` for data fetching
- Avoid complex context providers

**Example:**
```typescript
const [selectedCourse, setSelectedCourse] = useState(null);
const { user, role } = useAuth();
```

## Testing Guidelines

### **Authentication Testing**
1. Test email/password signup and login
2. Test Google OAuth flow
3. Test invite code flow with new users
4. Test session persistence

### **Invite Code Testing**
1. Generate codes as Class Rep
2. Test code validation
3. Test enrollment limits
4. Test code expiration

### **Role Testing**
1. Test student access (limited features)
2. Test class rep access (invite codes, member management)
3. Test admin access (full system access)

## Deployment Notes

### **Environment Variables**
```bash
EXPO_PUBLIC_SUPABASE_URL=your-supabase-url
EXPO_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
EXPO_PUBLIC_EAS_PROJECT_ID=your-eas-project-id
```

### **Database Setup**
1. Run migrations in `supabase/migrations/`
2. Set up Row Level Security (RLS) policies
3. Create initial admin users manually

### **Build Process**
```bash
# Install dependencies
npm install

# Build for production
expo build:android
expo build:ios
```

## Troubleshooting

### Common Issues

**Invite code not working**
- **Solution**: Check if code exists in `invite_codes` table and is active

**Role not showing correctly**
- **Solution**: Check `users` table role field and `enrollments` table

**Google OAuth failing**
- **Solution**: Check Supabase auth configuration and redirect URLs

### **Debug Tools**

**Console Logs:**
- Auth events are logged with user emails
- Invite code operations show success/failure status
- Role checks are logged for debugging

**Database Queries:**
- Use Supabase dashboard to inspect tables
- Check `enrollments` for user unit associations
- Verify `invite_codes` for active codes

## Migration from Old System

### **What Was Removed**
- `app/(onboarding)` folder and routes
- `OnboardingProvider` context
- Complex 5-step onboarding flow
- Academic info requirements

### **What Was Simplified**
- Onboarding now means "has at least one enrollment"
- Academic info is optional
- Course selection happens via invite codes

### **Data Migration**
- Existing users with enrollments continue to work
- No data migration required for existing users
- New users follow simplified flow

## Future Enhancements

### **Potential Improvements**
1. **Bulk Invite Codes**: Generate multiple codes at once
2. **Code Analytics**: Track code usage and expiration
3. **Unit Templates**: Pre-configured unit setups
4. **Advanced Role Management**: More granular permissions

### **Scaling Considerations**
- Database indexes on frequently queried fields
- Caching for invite code validation
- Rate limiting for code generation
- Audit logging for admin actions

---

## Quick Start for New Developers

1. **Clone and Install:**
```bash
git clone <repository>
cd Semestra
npm install
```

2. **Set Up Environment:**
```bash
cp .env.example .env
# Add your Supabase credentials
```

3. **Run Development:**
```bash
npx expo start
```

4. **Test Key Flows:**
- Create account with email/password
- Generate invite code as admin
- Join unit with invite code as student
- Test role-based features

5. **Read This Guide:**
- Understand the simplified invite code flow
- Check role-based access patterns
- Follow the development guidelines above

Welcome to Semestra! The simplified invite code system makes onboarding much cleaner and more user-friendly. Happy coding!
