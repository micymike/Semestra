# Push Notification Integration Guide

## Overview
This guide covers the complete push notification system integrated into Semestra using Expo Push Notifications.

## Database Changes

### 1. Add expo_push_token column to users table
Run the SQL migration:
```bash
psql -h <your-db-host> -U postgres -d postgres -f database/add-push-token.sql
```

Or manually execute:
```sql
ALTER TABLE users ADD COLUMN IF NOT EXISTS expo_push_token TEXT;
CREATE INDEX IF NOT EXISTS idx_users_expo_push_token ON users(expo_push_token) WHERE expo_push_token IS NOT NULL;
```

## Files Modified/Created

### Core Services
1. **lib/notification-service.ts** - Core notification registration and sending
2. **lib/push-notification-service.ts** - High-level service for sending notifications
3. **contexts/auth-context.tsx** - Auto-registers push token on login

### Edge Function
4. **supabase/functions/send-push-notification/index.ts** - Server-side notification sender

### UI Components
5. **src/screens/BulletinManagement.tsx** - Sends notifications when posting announcements

## Setup Instructions

### 1. Configure app.json
Already configured with:
```json
{
  "expo": {
    "extra": {
      "eas": {
        "projectId": "6bf7392a-75b1-45ea-a5bc-11c11b59038b"
      }
    }
  }
}
```

### 2. Deploy Edge Function
```bash
supabase functions deploy send-push-notification
```

### 3. Test Push Notifications

#### On Physical Device
```bash
npx expo start
# Scan QR code with Expo Go app
```

#### Send Test Notification
```typescript
import { PushNotificationService } from '@/lib/push-notification-service';

// Send to specific users
await PushNotificationService.sendToUsers(
  ['user-id-1', 'user-id-2'],
  'Test Title',
  'Test Body',
  { custom: 'data' }
);

// Send to entire course
await PushNotificationService.sendToCourse(
  'course-id',
  'Course Announcement',
  'Important update for all students'
);

// Send to specific group
await PushNotificationService.sendToGroup(
  'group-id',
  'Group Update',
  'Message for your group'
);
```

## Usage Examples

### 1. Bulletin Announcements (Already Implemented)
When a class rep posts an announcement, all students in the course receive a push notification.

### 2. File Upload Notifications
```typescript
// In vault-tab.tsx or file upload component
import { PushNotificationService } from '@/lib/push-notification-service';

const handleFileUpload = async (file) => {
  // Upload file logic...
  
  await PushNotificationService.sendToCourse(
    courseId,
    '📁 New File Uploaded',
    `${fileName} has been added to the vault`,
    { type: 'file', fileId: file.id }
  );
};
```

### 3. Deadline Reminders
```typescript
// In a background task or scheduled job
import { PushNotificationService } from '@/lib/push-notification-service';

const sendDeadlineReminder = async (assignmentId: string, dueDate: Date) => {
  await PushNotificationService.sendToCourse(
    courseId,
    '⏰ Assignment Due Soon',
    `Assignment due in 24 hours: ${assignmentTitle}`,
    { type: 'deadline', assignmentId }
  );
};
```

### 4. Invite Code Notifications
```typescript
// In InviteSystem.tsx
import { PushNotificationService } from '@/lib/push-notification-service';

const handleInviteAccepted = async (userId: string) => {
  await PushNotificationService.sendToUsers(
    [classRepId],
    '👋 New Member Joined',
    `${userName} has joined your class`,
    { type: 'member_joined', userId }
  );
};
```

## Handling Notifications in App

### Listen for Notifications
Add to your root layout or main app component:

```typescript
import * as Notifications from 'expo-notifications';
import { useEffect } from 'react';
import { useRouter } from 'expo-router';

export default function RootLayout() {
  const router = useRouter();

  useEffect(() => {
    // Handle notification received while app is foregrounded
    const subscription = Notifications.addNotificationReceivedListener(notification => {
      console.log('Notification received:', notification);
    });

    // Handle notification tapped
    const responseSubscription = Notifications.addNotificationResponseReceivedListener(response => {
      const data = response.notification.request.content.data;
      
      // Navigate based on notification type
      if (data.type === 'announcement') {
        router.push(`/bulletin/${data.id}`);
      } else if (data.type === 'file') {
        router.push(`/vault/${data.fileId}`);
      }
    });

    return () => {
      subscription.remove();
      responseSubscription.remove();
    };
  }, []);

  return <>{/* Your app content */}</>;
}
```

## Testing Checklist

- [ ] Run database migration
- [ ] Deploy edge function
- [ ] Test on physical device (push notifications don't work in simulator)
- [ ] Verify token is saved to database after login
- [ ] Post an announcement and verify notifications are received
- [ ] Test notification tap navigation
- [ ] Test with multiple users

## Troubleshooting

### Token not saving
- Check user is authenticated
- Verify database column exists
- Check console for errors

### Notifications not received
- Ensure testing on physical device
- Check notification permissions are granted
- Verify tokens are in database
- Check edge function logs: `supabase functions logs send-push-notification`

### Edge function errors
- Verify SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set
- Check function deployment: `supabase functions list`
- View logs for detailed errors

## Production Considerations

1. **Rate Limiting**: Expo has rate limits on push notifications
2. **Batch Processing**: For large user bases, batch notifications in chunks of 100
3. **Error Handling**: Log failed notifications for retry
4. **User Preferences**: Add settings to let users control notification types
5. **Quiet Hours**: Respect user time zones and quiet hours

## Next Steps

1. Add notification preferences UI in settings
2. Implement notification history/inbox
3. Add rich notifications with images
4. Set up scheduled notifications for deadlines
5. Add notification badges and counts
