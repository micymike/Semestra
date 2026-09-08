import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient, SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    
    const supabaseClient: SupabaseClient = createClient(supabaseUrl, supabaseServiceKey);
    
    const payload: NotificationPayload = await req.json();
    const { userIds, courseId, periodId, groupId, title, body, data, categoryId } = payload;
    
    console.log('Received payload:', { userIds, courseId, periodId, groupId, title, body });

    let targetTokens: (string | null)[] = [];

    // 1. Database Querying with Type Safety
    if (userIds?.length) {
      console.log('Querying users by IDs:', userIds);
      const { data: users, error: usersError } = await supabaseClient
        .from('users')
        .select('fcm_token')
        .in('id', userIds)
        .not('fcm_token', 'is', null);
      
      if (usersError) {
        console.error('Users query error:', usersError);
        throw usersError;
      }
      
      console.log('Found users:', users?.length);
      targetTokens = users?.map((u: any) => u.fcm_token) || [];
    } else if (courseId) {
      console.log('Querying enrollments for unit:', courseId);
      // courseId is actually unitId - get the class_id from the unit first
      const { data: unitData, error: unitError } = await supabaseClient
        .from('units')
        .select('class_id')
        .eq('id', courseId)
        .single();
      
      if (unitError) {
        console.error('Unit fetch error:', unitError);
        throw unitError;
      }
      
      if (!unitData?.class_id) {
        console.error('Unit not found or no class_id');
        targetTokens = [];
      } else {
        console.log('Found unit with class_id:', unitData.class_id);
        
        // Query class_enrollments using class_id for perfect isolation
        const { data: classEnrollments, error: enrollmentsError } = await supabaseClient
          .from('class_enrollments')
          .select('users!inner(fcm_token)')
          .eq('class_id', unitData.class_id)
          .eq('is_active', true);
        
        if (enrollmentsError) {
          console.error('Class enrollments query error:', enrollmentsError);
          throw enrollmentsError;
        }
        
        console.log('Found class enrollments:', classEnrollments?.length);
        targetTokens = classEnrollments?.map((e: any) => e.users?.fcm_token) || [];
      }
    } else if (groupId) {
      console.log('Querying members for group:', groupId);
      const { data: members, error: membersError } = await supabaseClient
        .from('enrollments')
        .select('users!inner(fcm_token)')
        .eq('group_id', groupId);
      
      if (membersError) {
        console.error('Members query error:', membersError);
        throw membersError;
      }
      
      console.log('Found members:', members?.length);
      targetTokens = members?.map((m: any) => m.users?.fcm_token) || [];
    }

    // 2. Validate and Deduplicate
    const validTokens = Array.from(new Set(
      targetTokens.filter((t): t is string => typeof t === 'string' && t.length > 0)
    ));

    console.log('Valid tokens found:', validTokens.length);

    if (validTokens.length === 0) {
      return new Response(JSON.stringify({ success: false, message: 'No valid tokens found' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      });
    }

    // 3. Send to Expo (using FCM tokens for now)
    const messages: ExpoPushMessage[] = validTokens.map((token) => ({
      to: token,
      title,
      body,
      data: data || {},
      sound: 'default',
      ...(categoryId ? { categoryId } : {}),
    }));

    const chunks: ExpoPushMessage[][] = [];
    for (let i = 0; i < messages.length; i += 100) {
      chunks.push(messages.slice(i, i + 100));
    }

    console.log('Sending', chunks.length, 'chunks to Expo');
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
    console.error('Function error:', error);
    return new Response(JSON.stringify({ success: false, error: error.message }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 500,
    });
  }
});

// Type definitions
interface NotificationPayload {
  userIds?: string[];
  courseId?: string;
  periodId?: string;
  groupId?: string;
  title: string;
  body: string;
  data?: Record<string, any>;
  categoryId?: string;
}

interface ExpoPushMessage {
  to: string;
  title: string;
  body: string;
  data: Record<string, any>;
  sound: 'default';
  categoryId?: string;
}

const EXPO_PUSH_API = 'https://exp.host/--/api/v2/push/send';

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
