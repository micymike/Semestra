import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface NotificationPayload {
  userIds?: string[];
  courseId?: string;
  periodId?: string;
  groupId?: string;
  title: string;
  body: string;
  data?: any;
}

const FIREBASE_PROJECT_ID = 'semestra-6457c';
const FIREBASE_CLIENT_EMAIL = 'firebase-adminsdk-fbsvc@semestra-6457c.iam.gserviceaccount.com';
const FIREBASE_PRIVATE_KEY = Deno.env.get('FIREBASE_PRIVATE_KEY') || '';

async function getAccessToken(): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'RS256', typ: 'JWT' };
  const payload = {
    iss: FIREBASE_CLIENT_EMAIL,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token',
    exp: now + 3600,
    iat: now,
  };

  const headerEncoded = btoa(JSON.stringify(header));
  const payloadEncoded = btoa(JSON.stringify(payload));
  const signatureInput = `${headerEncoded}.${payloadEncoded}`;

  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToArrayBuffer(FIREBASE_PRIVATE_KEY),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    key,
    new TextEncoder().encode(signatureInput)
  );

  const signatureEncoded = btoa(String.fromCharCode(...new Uint8Array(signature)));
  const jwt = `${signatureInput}.${signatureEncoded}`;

  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${jwt}`,
  });

  const { access_token } = await response.json();
  return access_token;
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const b64 = pem
    .replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----/g, '')
    .replace(/\s/g, '');
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    const payload: NotificationPayload = await req.json();
    const { userIds, courseId, periodId, groupId, title, body, data } = payload;

    let tokens: string[] = [];

    if (userIds && userIds.length > 0) {
      console.log('Fetching users for IDs:', userIds);
      const { data: users, error: userError } = await supabaseClient
        .from('users')
        .select('fcm_token')
        .in('id', userIds)
        .not('fcm_token', 'is', null);

      if (userError) {
        console.error('Error fetching users:', userError);
        throw userError;
      }
      
      console.log('Found users:', users);
      tokens = users?.map((u: any) => u.fcm_token).filter(Boolean) || [];
      console.log('Extracted tokens:', tokens);
    } else if (courseId) {
      const query = supabaseClient
        .from('enrollments')
        .select('users!inner(fcm_token)')
        .eq('course_id', courseId);

      if (periodId) {
        query.eq('joining_year', periodId);
      }

      const { data: enrollments } = await query;
      tokens = enrollments?.map((e: any) => e.users?.fcm_token).filter(Boolean) || [];
    } else if (groupId) {
      const { data: groupMembers } = await supabaseClient
        .from('enrollments')
        .select('users!inner(fcm_token)')
        .eq('group_id', groupId);

      tokens = groupMembers?.map((m: any) => m.users?.fcm_token).filter(Boolean) || [];
    }

    if (tokens.length === 0) {
      return new Response(
        JSON.stringify({ success: false, message: 'No valid FCM tokens found' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 }
      );
    }

    const accessToken = await getAccessToken();
    const results = [];

    for (const token of tokens) {
      let response;
      
      // Check if it's an Expo token (starts with "ExponentPushToken[")
      if (token.startsWith('ExponentPushToken[')) {
        // Send via Expo Push Service
        const expoMessage = {
          to: token,
          title,
          body,
          data: data || {},
          sound: 'default',
          priority: 'high',
        };

        response = await fetch('https://exp.host/--/api/v2/push/send', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(expoMessage),
        });
      } else {
        // Send via Firebase FCM
        const fcmMessage = {
          message: {
            token,
            notification: { title, body },
            data: data || {},
            android: { priority: 'high' },
          },
        };

        response = await fetch(
          `https://fcm.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/messages:send`,
          {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(fcmMessage),
          }
        );
      }

      results.push({ 
        token: token.slice(-10), 
        type: token.startsWith('ExponentPushToken[') ? 'Expo' : 'FCM',
        status: response.status, 
        success: response.ok 
      });
    }

    return new Response(
      JSON.stringify({ success: true, sent: tokens.length, results }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (error) {
    return new Response(
      JSON.stringify({ success: false, error: error.message }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
    );
  }
});
