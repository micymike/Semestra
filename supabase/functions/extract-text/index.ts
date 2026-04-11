// Extract Text Edge Function - FIXED with npm:pdf-parse
// Uses npm:pdf-parse which works reliably in Deno edge functions
// Source: https://stackoverflow.com/a/76253193 by Marcos Casagrande

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Headers":
    "authorization, x-client-info, apikey, content-type",
};

// Dynamic import for pdf-parse to avoid Deno import issues
async function getPdfParse() {
  const pdfModule = await import("https://esm.sh/pdf-parse@1.1.1/lib/pdf-parse.js");
  return pdfModule.default;
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const { fileId, maxChars = 100000 } = await req.json();
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    // Fetch file metadata from your 'files' or 'vault_resources' table
    const { data: fileData, error: fetchErr } = await supabase
      .from("files")
      .select("*")
      .eq("id", fileId)
      .single();

    if (fetchErr || !fileData) throw new Error("File metadata not found");

    // FIX 2: Ensure we have a valid, accessible URL via a Signed URL
    const bucket = fileData.bucket_id || "files"; 
    const { data: signed, error: signErr } = await supabase.storage
      .from(bucket)
      .createSignedUrl(fileData.storage_path, 300);

    if (signErr || !signed?.signedUrl) throw new Error("Could not generate access URL");

    // Perform Extraction
    const response = await fetch(signed.signedUrl);
    if (!response.ok) throw new Error(`Failed to fetch file: ${response.statusText}`);
    
    const pdf = await getPdfParse();
    const arrayBuffer = await response.arrayBuffer();
    const data = await pdf(new Uint8Array(arrayBuffer));
    let extractedText = data.text || "";

    if (extractedText.length > maxChars) {
      extractedText = extractedText.substring(0, maxChars) + "... [truncated]";
    }

    // Update database with results
    await supabase.from("files").update({
      extracted_text: extractedText,
      extraction_status: "completed",
      extracted_char_count: extractedText.length,
      updated_at: new Date().toISOString(),
    }).eq("id", fileId);

    return new Response(JSON.stringify({ text: extractedText }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  } catch (error: any) {
    return new Response(JSON.stringify({ error: error?.message || 'Unknown error' }), {
      status: 500,
      headers: corsHeaders,
    });
  }
});
