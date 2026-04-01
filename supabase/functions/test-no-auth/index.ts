import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Version: 1.7 - No auth required for testing
serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    console.log('🧪 No-auth test function called');
    console.log('Request method:', req.method);
    console.log('Request URL:', req.url);
    
    const payload = await req.json();
    console.log('Received payload:', payload);
    
    // Simple test response
    return new Response(JSON.stringify({ 
      success: true, 
      message: 'No-auth test function working!',
      received: payload 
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
