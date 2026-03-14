import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

Deno.serve(async (req) => {
  try {
    // Only allow POST requests
    if (req.method !== 'POST') {
      return new Response('Method not allowed', { status: 405 });
    }

    const { unitId, operation } = await req.json();
    
    // Create service role client (server-side, secure)
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    let result;
    
    switch (operation) {
      case 'getFiles':
        result = await supabase
          .from('files')
          .select('*, uploader:users(id, full_name, email)')
          .eq('unit_id', unitId)
          .order('created_at', { ascending: false });
        break;
        
      case 'insertFile':
        const fileData = await req.json();
        result = await supabase
          .from('files')
          .insert(fileData)
          .select('*, uploader:users(id, full_name, email)')
          .single();
        break;
        
      default:
        throw new Error('Invalid operation');
    }

    return new Response(JSON.stringify(result), {
      headers: { 'Content-Type': 'application/json' },
      status: 200,
    });
  } catch (error) {
    console.error('File service error:', error);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
});
