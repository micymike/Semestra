import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient, SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Strict Typing for the Request Payload
interface NotificationPayload {
  userIds?: string[];
  courseId?: string;
  periodId?: string;
  groupId?: string;
  title: string;
  body: string;
  data?: Record<string, any>;
}

// Strict Typing for the Expo Push Message
interface ExpoPushMessage {
  to: string;
  title: string;
  body: string;
  data: Record<string, any>;
  sound: 'default';
}

const EXPO_PUSH_API = 'https://exp.host/--/api/v2/push/send';

/**
 * Sends a chunk of notifications to Expo (Max 100 per request).
 */
async function sendToExpo(messages: ExpoPushMessage[]): Promise<any> {
  const response = await fetch(EXPO_PUSH_API, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(messages),
  });
  return response.json();
}

serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const supabaseClient: SupabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    const payload: NotificationPayload = await req.json();
    const { userIds, courseId, periodId, groupId, title, body, data } = payload;

    let targetTokens: (string | null)[] = [];

    // 1. Database Querying with Type Safety
    if (userIds?.length) {
      const { data: users } = await supabaseClient
        .from('users')
        .select('fcm_token')
        .in('id', userIds)
        .not('fcm_token', 'is', null);
      targetTokens = users?.map((u: any) => u.fcm_token) || [];
    } else if (courseId) {
      const query = supabaseClient
        .from('enrollments')
        .select('users!inner(fcm_token)')
        .eq('course_id', courseId);
      if (periodId) query.eq('joining_year', periodId);
      
      const { data: enrollments } = await query;
      targetTokens = enrollments?.map((e: any) => e.users?.fcm_token) || [];
    } else if (groupId) {
      const { data: members } = await supabaseClient
        .from('enrollments')
        .select('users!inner(fcm_token)')
        .eq('group_id', groupId);
      targetTokens = members?.map((m: any) => m.users?.fcm_token) || [];
    }

    // 2. Validate and Deduplicate
    const validTokens = Array.from(new Set(
      targetTokens.filter((t): t is string => typeof t === 'string' && t.startsWith('ExponentPushToken'))
    ));

    if (validTokens.length === 0) {
      return new Response(JSON.stringify({ success: false, message: 'No valid tokens found' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      });
    }

    // 3. Batching Logic
    const messages: ExpoPushMessage[] = validTokens.map((token) => ({
      to: token,
      title,
      body,
      data: data || {},
      sound: 'default',
    }));

    const chunks: ExpoPushMessage[][] = [];
    for (let i = 0; i < messages.length; i += 100) {
      chunks.push(messages.slice(i, i + 100));
    }

    const chunkResults = await Promise.all(chunks.map(sendToExpo));

    return new Response(JSON.stringify({ 
      success: true, 
      totalProcessed: validTokens.length,
      batchCount: chunks.length,
      results: chunkResults 
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });

  } catch (error: any) {
    return new Response(JSON.stringify({ success: false, error: error.message }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 500,
    });
  }
});