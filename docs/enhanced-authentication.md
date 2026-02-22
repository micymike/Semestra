# Enhanced Authentication System Documentation

🔐 **Complete authentication workflow with Super Admin, Class Reps, and Student management**

## Overview

The enhanced authentication system provides a hierarchical access control structure specifically designed for academic institutions. It features hardcoded super admin credentials, class representative verification workflows, and student invitation/join systems with automatic password generation.

## Architecture

### **User Hierarchy**
```
Super Admin (Hardcoded)
    ↓
Class Representatives (Verified by Super Admin)
    ↓
Students (Approved by Class Reps or via Invitation Links)
```

### **Authentication Flow**
1. **Super Admin**: Hardcoded credentials for system administration
2. **Class Rep Registration**: Submit verification → Super Admin approval → Account activation
3. **Student Join**: Two pathways:
   - Join request → Class Rep approval → Auto-generated password
   - Invitation link → Direct registration → Auto-generated password

## Features

### 🔥 **Super Admin Capabilities**
- **Hardcoded Credentials**: `admin@semestra.edu` / `SemestraAdmin2024!`
- **Dashboard**: View and manage pending class rep requests
- **Approval System**: Approve/reject class representative applications
- **System Statistics**: Monitor user registrations and verification status

### 🎓 **Class Representative Features**
- **Registration**: Submit application with institutional email verification
- **Invitation Links**: Generate unique links for classmates (72-hour expiry, 50 uses max)
- **Student Management**: Review and approve student join requests
- **Class Administration**: Manage enrolled students in their units

### 👥 **Student Features**
- **Join Requests**: Apply to join classes with approval workflow
- **Invitation Join**: Direct registration via class rep invitation links
- **Password Management**: Temporary passwords with forced change on first login
- **Profile Management**: Update personal information and passwords

## API Endpoints

### **Super Admin Endpoints**

#### Login
```typescript
POST /api/auth/super-admin/login
Content-Type: application/json

{
  "email": "admin@semestra.edu",
  "password": "SemestraAdmin2024!"
}
```

#### Get Pending Class Rep Requests
```typescript
GET /api/auth/super-admin/pending-requests
Authorization: Bearer <super_admin_token>

Response:
{
  "success": true,
  "requests": [
    {
      "id": "req_123",
      "userId": "user_456",
      "email": "rep@university.edu",
      "fullName": "John Doe",
      "institutionEmail": "john.doe@university.edu",
      "department": "Computer Science",
      "cohort": "Class of 2026",
      "studentId": "CS2026001",
      "submittedAt": "2024-01-15T10:30:00Z"
    }
  ]
}
```

#### Process Class Rep Request
```typescript
POST /api/auth/super-admin/process-request
Authorization: Bearer <super_admin_token>

{
  "requestId": "req_123",
  "action": "approve", // or "reject"
  "reason": "Verified institutional email"
}
```

### **Class Representative Endpoints**

#### Register Class Rep
```typescript
POST /api/auth/class-rep/register
Content-Type: application/json

{
  "email": "personal@email.com",
  "fullName": "Jane Smith",
  "studentId": "CS2026002",
  "institutionEmail": "jane.smith@university.edu",
  "department": "Computer Science",
  "cohort": "Class of 2026"
}
```

#### Generate Invitation Link
```typescript
POST /api/auth/class-rep/generate-invitation
Authorization: Bearer <class_rep_token>

{
  "unitId": "unit_123",
  "maxUses": 50
}

Response:
{
  "success": true,
  "link": "https://semestra.app/join?token=abc123def456..."
}
```

#### Get Pending Student Requests
```typescript
GET /api/auth/class-rep/pending-students
Authorization: Bearer <class_rep_token>

Response:
{
  "success": true,
  "requests": [
    {
      "id": "join_req_789",
      "unitId": "unit_123",
      "email": "student@email.com",
      "fullName": "Mike Johnson",
      "studentId": "CS2026003",
      "message": "I would like to join this class",
      "submittedAt": "2024-01-15T14:20:00Z",
      "unitName": "Data Structures",
      "unitCode": "CS301"
    }
  ]
}
```

#### Process Student Request
```typescript
POST /api/auth/class-rep/process-student
Authorization: Bearer <class_rep_token>

{
  "requestId": "join_req_789",
  "action": "approve", // or "reject"
  "reason": "Student verified"
}

Response (if approved):
{
  "success": true,
  "message": "Student approved and account created",
  "credentials": {
    "email": "student@email.com",
    "temporaryPassword": "xK9#mP2$nQ8@",
    "role": "student",
    "unitName": "Data Structures"
  }
}
```

### **Student Endpoints**

#### Submit Join Request
```typescript
POST /api/auth/student/join-request
Content-Type: application/json

{
  "email": "student@email.com",
  "fullName": "Mike Johnson",
  "studentId": "CS2026003",
  "unitId": "unit_123",
  "message": "I would like to join this class"
}
```

#### Join via Invitation
```typescript
POST /api/auth/student/invitation-join
Content-Type: application/json

{
  "token": "abc123def456...",
  "email": "student@email.com",
  "fullName": "Mike Johnson",
  "studentId": "CS2026003"
}

Response:
{
  "success": true,
  "message": "Account created successfully",
  "credentials": {
    "email": "student@email.com",
    "temporaryPassword": "xK9#mP2$nQ8@",
    "role": "student",
    "unitName": "Data Structures"
  }
}
```

#### Change Password
```typescript
POST /api/auth/student/change-password
Authorization: Bearer <student_token>

{
  "currentPassword": "xK9#mP2$nQ8@",
  "newPassword": "MyNewPassword123!"
}
```

## Database Schema

### **Users Table**
```sql
model User {
  id                 String    @id @default(cuid())
  email              String    @unique
  fullName           String
  studentId          String?
  role               UserRole  @default(STUDENT)
  avatarUrl          String?
  isActive           Boolean   @default(true)
  verificationStatus String?   // 'verified', 'pending', 'none'
  verificationType   String?   // 'class_rep', 'lecturer', 'student_domain', 'super_admin'
  badge              String?   // Verification badge type
  domain             String?   // Verified academic domain
  institution        String?   // Verified institution
  metadata           Json?     // Additional user metadata
  createdAt          DateTime  @default(now())
  updatedAt          DateTime  @updatedAt
}
```

### **Verification Requests Table**
```sql
model VerificationRequest {
  id               String   @id @default(cuid())
  userId           String   @unique
  email            String
  verificationType String   // 'class_rep', 'lecturer', 'student_domain'
  additionalInfo   Json?    // Department, cohort, etc.
  status           String   @default('pending') // 'pending', 'approved', 'rejected'
  submittedAt      DateTime @default(now())
  processedAt      DateTime?
  rejectionReason  String?
}
```

### **Invitation Links Table**
```sql
model InvitationLink {
  id        String   @id @default(cuid())
  unitId    String
  classRepId String
  token     String   @unique
  expiresAt DateTime
  maxUses   Int      @default(50)
  usedCount Int      @default(0)
  isActive  Boolean  @default(true)
  createdAt DateTime @default(now())
}
```

### **Student Join Requests Table**
```sql
model StudentJoinRequest {
  id             String   @id @default(cuid())
  unitId         String
  email          String
  fullName       String
  studentId      String
  message        String?
  status         String   @default('pending') // 'pending', 'approved', 'rejected'
  createdAt      DateTime @default(now())
  processedAt    DateTime?
  processedBy    String?  // Class rep who processed
  rejectionReason String?
}
```

## Security Features

### 🔒 **Authentication Security**
- **Supabase Auth Integration**: Secure token-based authentication
- **Role-Based Access Control**: Different permissions per user role
- **Session Management**: Persistent sessions with auto-refresh
- **Password Security**: Temporary passwords with forced change

### 🛡️ **Verification Security**
- **Academic Domain Validation**: Only legitimate educational domains accepted
- **Email Verification**: Institutional email verification for class reps
- **Invitation Token Security**: UUID-based tokens with expiration
- **Audit Logging**: All actions tracked with user context

### 🔐 **Data Protection**
- **Encrypted Password Storage**: Supabase handles password encryption
- **Secure Token Generation**: Cryptographically secure random tokens
- **Rate Limiting**: Built-in protection against brute force attacks
- **Input Validation**: Comprehensive validation on all inputs

## Frontend Components

### **React Native Components**

#### SuperAdminLogin
```typescript
<SuperAdminLogin onAuthSuccess={(user) => navigate('/admin-dashboard')} />
```

#### ClassRepRegistration
```typescript
<ClassRepRegistration />
```

#### StudentJoinRequest
```typescript
<StudentJoinRequest unitId="unit_123" />
```

#### InvitationJoin
```typescript
<InvitationJoin />
```

#### PasswordChange
```typescript
<PasswordChange userId="user_456" />
```

#### AdminDashboard
```typescript
<AdminDashboard />
```

## Usage Examples

### **Super Admin Workflow**
```typescript
// 1. Login with hardcoded credentials
const result = await enhancedAuthService.authenticateSuperAdmin(
  'admin@semestra.edu',
  'SemestraAdmin2024!'
);

// 2. Get pending requests
const requests = await enhancedAuthService.getPendingClassRepRequests();

// 3. Approve a class rep
const approval = await enhancedAuthService.processClassRepRequest(
  'req_123',
  'approve'
);
```

### **Class Rep Workflow**
```typescript
// 1. Register as class rep
const registration = await enhancedAuthService.registerClassRep({
  email: 'rep@university.edu',
  fullName: 'John Doe',
  studentId: 'CS2026001',
  institutionEmail: 'john.doe@university.edu',
  department: 'Computer Science',
  cohort: 'Class of 2026'
});

// 2. Generate invitation link after approval
const invitation = await enhancedAuthService.generateInvitationLink(
  'class_rep_id',
  'unit_id',
  50
);

// 3. Review student requests
const studentRequests = await enhancedAuthService.getPendingStudentRequests('class_rep_id');

// 4. Approve student
const studentApproval = await enhancedAuthService.processStudentRequest(
  'join_req_789',
  'class_rep_id',
  'approve'
);
```

### **Student Workflow**
```typescript
// Option 1: Submit join request
const joinRequest = await enhancedAuthService.requestToJoinClass({
  email: 'student@email.com',
  fullName: 'Mike Johnson',
  studentId: 'CS2026003',
  unitId: 'unit_123',
  message: 'I would like to join this class'
});

// Option 2: Join via invitation
const invitationJoin = await enhancedAuthService.processInvitationJoin(
  'abc123def456...',
  'student@email.com',
  'Mike Johnson',
  'CS2026003'
);

// Change password after first login
const passwordChange = await enhancedAuthService.changeStudentPassword(
  'student_id',
  'temporary_password',
  'new_secure_password'
);
```

## Configuration

### **Environment Variables**
```bash
# Supabase Configuration
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
SUPABASE_ANON_KEY=your-anon-key

# App Configuration
APP_URL=https://semestra.app

# Super Admin Credentials (in production, use secure storage)
SUPER_ADMIN_EMAIL=admin@semestra.edu
SUPER_ADMIN_PASSWORD=SemestraAdmin2024!
```

### **Invitation Settings**
```typescript
const INVITATION_EXPIRY_HOURS = 72; // 3 days
const TEMP_PASSWORD_LENGTH = 12;
const MAX_INVITATION_USES = 50;
```

## Error Handling

### **Common Error Responses**
```typescript
// Authentication errors
{
  "success": false,
  "error": "Invalid super admin credentials"
}

// Validation errors
{
  "success": false,
  "error": "Invalid institutional email domain"
}

// Authorization errors
{
  "success": false,
  "error": "Unauthorized"
}

// Processing errors
{
  "success": false,
  "error": "Failed to create user account"
}
```

## Testing

### **Test Scenarios**
1. **Super Admin Login**: Test hardcoded credentials
2. **Class Rep Registration**: Test verification workflow
3. **Invitation Links**: Test generation and validation
4. **Student Join**: Test both join pathways
5. **Password Management**: Test temporary passwords and changes
6. **Role Permissions**: Test access control for each role

### **Security Tests**
1. **Invalid Credentials**: Test authentication failures
2. **Unauthorized Access**: Test role-based permissions
3. **Expired Tokens**: Test invitation link expiration
4. **Input Validation**: Test malicious input handling
5. **Rate Limiting**: Test brute force protection

## Deployment

### **Database Migration**
```sql
-- Run Prisma migration
npx prisma migrate deploy

-- Generate client
npx prisma generate
```

### **API Deployment**
```bash
# Deploy to Supabase Edge Functions
npx supabase functions deploy enhanced-auth-api

# Set environment variables
npx supabase secrets set SUPABASE_SERVICE_ROLE_KEY=your-key
```

### **Frontend Integration**
```typescript
// Configure API endpoints
const API_BASE_URL = 'https://your-project.supabase.co/functions/v1';

// Initialize enhanced auth service
import { enhancedAuthService } from './lib/enhanced-auth';
```

## Monitoring & Analytics

### **Key Metrics**
- Registration conversion rates
- Verification processing times
- Invitation link usage statistics
- Password change compliance
- Role-based access patterns

### **Audit Logs**
All major actions are logged in the `audit_logs` table with:
- User ID and action
- Timestamp and IP address
- Before/after values for changes
- Success/failure status

## Support

For issues or questions:
1. Check the error logs in Supabase
2. Verify environment variables
3. Test with the provided examples
4. Review the database schema
5. Check API endpoint permissions

---

**Note**: In production, replace hardcoded super admin credentials with secure environment variables and implement additional security measures like multi-factor authentication and rate limiting.
