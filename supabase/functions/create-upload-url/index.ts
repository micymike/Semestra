// Follow this setup guide to integrate the Deno language server with your editor:
// https://deno.land/manual/getting_started/setup_your_environment
// This enables autocomplete, go to definition, etc.

// Setup type definitions for built-in Supabase Runtime APIs
import "@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

Deno.serve(async (req) => {
  try {
    console.log('[EdgeFunction] Request received:', req.method);
    
    // Handle CORS preflight requests
    if (req.method === 'OPTIONS') {
      console.log('[EdgeFunction] Handling OPTIONS request');
      return new Response(null, {
        status: 200,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        },
      });
    }

    if (req.method !== 'POST') {
      console.log('[EdgeFunction] Method not allowed:', req.method);
      return new Response(JSON.stringify({ error: 'Method not allowed' }), {
        status: 405,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const { fileName, unitId, fileSize, contentType } = await req.json();
    console.log('[EdgeFunction] Request body:', { fileName, unitId, fileSize, contentType });

    if (!fileName || !unitId) {
      console.log('[EdgeFunction] Missing required fields');
      return new Response(JSON.stringify({ error: 'Missing required fields' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Initialize Supabase client with service role key
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    console.log('[EdgeFunction] Supabase client initialized');

    // TEMPORARILY SKIP AUTH CHECKS FOR DEBUGGING
    console.log('[EdgeFunction] Skipping auth checks for debugging');
    
    // For debugging, we'll allow requests without auth for now
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      console.log('[EdgeFunction] No auth header provided, but continuing for debugging...');
    }

    // Generate unique file path
    const timestamp = Date.now();
    const fileExtension = fileName.split('.').pop() || '';
    const sanitizedName = fileName.replace(/[^a-zA-Z0-9.-]/g, '_');
    const path = `units/${unitId}/${timestamp}_${sanitizedName}`;

    console.log('[EdgeFunction] Generated path:', path);

    // Generate signed upload URL
    console.log('[EdgeFunction] Creating signed upload URL...');
    const { data, error } = await supabase
      .storage
      .from('files')
      .createSignedUploadUrl(path);

    if (error) {
      console.error('[EdgeFunction] Error creating signed upload URL:', error);
      return new Response(JSON.stringify({ error: 'Failed to generate upload URL', details: error.message }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    console.log('[EdgeFunction] ✅ Signed URL created successfully');

    // The supabase-js client points at the internal gateway (api-gw:8000),
    // whose host is unreachable from phones/browsers. Rewrite client-facing
    // URLs onto the public gateway so the app can actually PUT/GET them.
    const publicBase = (Deno.env.get("SUPABASE_PUBLIC_URL") || Deno.env.get("SUPABASE_URL")!).replace(/\/$/, "");
    const uploadUrl = data.signedUrl.replace(/^https?:\/\/[^/]+/, publicBase);
    const publicUrl = `${publicBase}/storage/v1/object/public/files/${path}`;

    // Return the signed URL and additional metadata
    const response = {
      uploadUrl,
      path,
      publicUrl,
      expiresIn: data.expiresIn,
    };

    console.log('[EdgeFunction] Response:', { ...response, uploadUrl: response.uploadUrl?.substring(0, 50) + '...' });

    return new Response(
      JSON.stringify(response),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
        },
      }
    );

  } catch (error) {
    console.error('[EdgeFunction] Unexpected error:', error);
    return new Response(
      JSON.stringify({ error: 'Internal server error', details: error.message }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }
});

/* To invoke locally:

  1. Run `supabase start` (see: https://supabase.com/docs/reference/cli/supabase-start)
  2. Make an HTTP request:

  curl -i --location --request POST 'http://127.0.0.1:54321/functions/v1/create-upload-url' \
    --header 'Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0' \
    --header 'Content-Type: application/json' \
    --data '{"name":"Functions"}'

*/
