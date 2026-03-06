# Firebase Cloud Messaging (FCM) Setup Guide

## Overview
Semestra now uses Firebase Cloud Messaging for push notifications instead of Expo Push Notifications. This provides better delivery rates and more control over notification handling.

## Prerequisites
- Firebase project already created: `semestra-6457c`
- Service account JSON file with private key
- React Native Firebase installed

## Installation

### 1. Install Firebase Dependencies
```bash
npm install @react-native-firebase/messaging @react-native-firebase/app
# or
yarn add @react-native-firebase/messaging @react-native-firebase/app
```

### 2. Configure Supabase Edge Function

Set the Firebase private key as an environment variable in your Supabase project:

```bash
supabase secrets set FIREBASE_PRIVATE_KEY "$(cat semestra-6457c-firebase-adminsdk-fbsvc-c2d9f0d86c.json | jq -r '.private_key')"
```

Or manually in Supabase Dashboard:
1. Go to Project Settings → Edge Functions → Secrets
2. Add new secret: `FIREBASE_PRIVATE_KEY`
3. Paste the private key from your service account JSON (the entire key including BEGIN/END markers)

### 3. Deploy Edge Function
```bash
supabase functions deploy send-push-notification
```

### 4. Update Database Schema

Run the migration to add the `fcm_token` column:

```bash
supabase db push
```

Or manually execute:
```sql
ALTER TABLE users ADD COLUMN IF NOT EXISTS fcm_token TEXT;
CREATE INDEX IF NOT EXISTS idx_users_fcm_token ON users(fcm_token) WHERE fcm_token IS NOT NULL;
```

### 5. Configure Android (google-services.json)

Your `google-services.json` is already configured. Ensure it's in the root directory and referenced in `app.json`:

```json
{
  "expo": {
    "android": {
      "googleServicesFile": "./google-services.json"
    }
  }
}
```

### 6. Configure iOS (GoogleService-Info.plist)

Download `GoogleService-Info.plist` from Firebase Console and add to your iOS project:
1. Go to Firebase Console → Project Settings → Download GoogleService-Info.plist
2. Add to `ios/` directory
3. Reference in `app.json` if needed

## Usage

### Automatic Token Registration

The token is automatically registered when users log in. The `registerAndSavePushToken()` function is called in your auth context.

### Sending Notifications

Use the existing `PushNotificationService`:

```typescript
import { PushNotificationService } from '@/lib/push-notification-service';

// Send to specific users
await PushNotificationService.sendToUsers(
  ['user-id-1', 'user-id-2'],
  'Notification Title',
  'Notification Body',
  { custom: 'data' }
);

// Send to entire course
await PushNotificationService.sendToCourse(
  'course-id',
  'Course Update',
  'New announcement posted'
);

// Send to group
await PushNotificationService.sendToGroup(
  'group-id',
  'Group Message',
  'Important update for your group'
);
```

## Testing

### Test on Physical Device
```bash
npx expo start
# Scan QR code with Expo Go or your built app
```

### Verify Token Registration
1. Log in to the app
2. Check Supabase database: `SELECT id, fcm_token FROM users WHERE id = '<your-user-id>'`
3. Confirm `fcm_token` is populated

### Send Test Notification
```bash
# Using Supabase CLI
supabase functions invoke send-push-notification --body '{
  "userIds": ["<user-id>"],
  "title": "Test",
  "body": "Test notification"
}'
```

## Troubleshooting

### Token not saving
- Verify user is authenticated
- Check database column exists: `\d users` in psql
- Check browser console for errors

### Notifications not received
- Ensure testing on physical device (not simulator)
- Verify notification permissions are granted
- Check FCM token is in database
- View edge function logs: `supabase functions logs send-push-notification`

### Firebase authentication errors
- Verify `FIREBASE_PRIVATE_KEY` environment variable is set correctly
- Ensure private key includes BEGIN/END markers
- Check project ID matches: `semestra-6457c`

### Edge function deployment issues
```bash
# Check function status
supabase functions list

# View detailed logs
supabase functions logs send-push-notification --limit 50
```

## Migration from Expo to FCM

If you have existing Expo tokens, you can migrate them:

```sql
-- Backup old tokens
ALTER TABLE users ADD COLUMN IF NOT EXISTS expo_push_token_backup TEXT;
UPDATE users SET expo_push_token_backup = expo_push_token WHERE expo_push_token IS NOT NULL;

-- After FCM tokens are registered, you can drop the old column
-- ALTER TABLE users DROP COLUMN expo_push_token;
```

## Production Considerations

1. **Rate Limiting**: FCM has rate limits; batch large notifications
2. **Token Refresh**: FCM tokens can change; implement token refresh logic
3. **Error Handling**: Log failed notifications for monitoring
4. **User Preferences**: Add notification settings in the app
5. **Quiet Hours**: Respect user time zones

## Next Steps

1. Install Firebase dependencies
2. Set `FIREBASE_PRIVATE_KEY` in Supabase
3. Deploy edge function
4. Run database migration
5. Test on physical device
6. Monitor edge function logs for issues
