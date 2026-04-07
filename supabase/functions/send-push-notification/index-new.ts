import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient, SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Version: 1.4 - Simplified for testing
interface NotificationPayload {
  userIds?: string[];
  courseId?: string;
  periodId?: string;
  groupId?: string;
  title: string;
  body: string;
  data?: Record<string, any>;
}

interface ExpoPushMessage {
  to: string;
  title: string;
  body: string;
  data: Record<string, any>;
  sound: 'default';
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

serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    // Debug: Check environment variables
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    
    console.log('SUPABASE_URL:', supabaseUrl?.substring(0, 20) + '...');
    console.log('SUPABASE_SERVICE_ROLE_KEY:', serviceRoleKey?.substring(0, 20) + '...');
    
    if (!supabaseUrl || !serviceRoleKey) {
      console.error('Missing environment variables');
      return new Response(JSON.stringify({ 
        success: false, 
        error: 'Missing environment variables' 
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500,
      });
    }
    
    const supabaseClient: SupabaseClient = createClient(supabaseUrl, serviceRoleKey);
    
    // Test database connection
    console.log('Testing database connection...');
    const { data: testData, error: testError } = await supabaseClient
      .from('users')
      .select('count')
      .limit(1);
    
    if (testError) {
      console.error('Database connection error:', testError);
      return new Response(JSON.stringify({ 
        success: false, 
        error: 'Database connection failed' 
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500,
      });
    }
    
    console.log('Database connection successful');
    
    const payload: NotificationPayload = await req.json();
    const { userIds, courseId, periodId, groupId, title, body, data } = payload;
    
    console.log('Received payload:', { userIds, courseId, periodId, groupId, title, body });

    let targetTokens: (string | null)[] = [];

    // 1. Database Querying with Type Safety
    if (userIds?.length) {
      console.log('Querying users by IDs:', userIds);
      const { data: users, error: usersError } = await supabaseClient
        .from('users')
        .select('expo_push_token')
        .in('id', userIds)
        .not('expo_push_token', 'is', null);
      
      if (usersError) {
        console.error('Users query error:', usersError);
        throw usersError;
      }
      
      console.log('Found users:', users?.length);
      targetTokens = users?.map((u: any) => u.expo_push_token) || [];
    } else if (courseId) {
      console.log('Querying enrollments for course:', courseId);
      const query = supabaseClient
        .from('enrollments')
        .select('users!inner(expo_push_token)')
        .eq('course_id', courseId);
      if (periodId) query.eq('joining_year', periodId);
      
      const { data: enrollments, error: enrollmentsError } = await query;
      
      if (enrollmentsError) {
        console.error('Enrollments query error:', enrollmentsError);
        throw enrollmentsError;
      }
      
      console.log('Found enrollments:', enrollments?.length);
      targetTokens = enrollments?.map((e: any) => e.users?.expo_push_token) || [];
    } else if (groupId) {
      console.log('Querying members for group:', groupId);
      const { data: members, error: membersError } = await supabaseClient
        .from('enrollments')
        .select('users!inner(expo_push_token)')
        .eq('group_id', groupId);
      
      if (membersError) {
        console.error('Members query error:', membersError);
        throw membersError;
      }
      
      console.log('Found members:', members?.length);
      targetTokens = members?.map((m: any) => m.users?.expo_push_token) || [];
    }

    // 2. Validate and Deduplicate
    const validTokens = Array.from(new Set(
      targetTokens.filter((t): t is string => typeof t === 'string' && t.startsWith('ExponentPushToken'))
    ));

    console.log('Valid tokens found:', validTokens.length);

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
