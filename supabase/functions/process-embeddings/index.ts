import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

interface ProcessingRequest {
  jobId?: string;
  fileId: string;
  text?: string;
  unitId: string;
  fileName: string;
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const body: ProcessingRequest = await req.json();
    const { jobId: providedJobId, fileId, text, unitId, fileName } = body;

    const supabaseClient = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    );

    console.log("[process-embeddings] Starting for file:", fileId);

    let finalText = text?.trim() || "";

    // Fallback: read extracted_text from DB if not passed
    if (!finalText || finalText.length < 200) {
      const { data: fileRow, error: fileErr } = await supabaseClient
        .from("files")
        .select("extracted_text")
        .eq("id", fileId)
        .single();

      if (fileErr) {
        throw new Error(`Failed to fetch extracted text: ${fileErr.message}`);
      }

      finalText = fileRow?.extracted_text?.trim() || "";
    }

    if (!finalText || finalText.length < 200) {
      throw new Error("Extracted text is too short or missing. Cannot embed.");
    }

    // Create or reuse job
    let jobId = providedJobId;
    if (!jobId) {
      const { data: newJob, error: jobError } = await supabaseClient
        .from("embedding_jobs")
        .insert({
          file_id: fileId,
          unit_id: unitId,
          status: "pending",
          total_chunks: 0,
          processed_chunks: 0,
        })
        .select("id")
        .single();

      if (jobError) throw new Error(jobError.message);
      jobId = newJob.id;
    }

    await supabaseClient
      .from("embedding_jobs")
      .update({
        status: "processing",
        updated_at: new Date().toISOString(),
      })
      .eq("id", jobId);

    await processDocument(jobId, fileId, finalText, unitId, fileName, supabaseClient);

    return new Response(JSON.stringify({ success: true, jobId }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("[process-embeddings] Error:", error);
    return new Response(
      JSON.stringify({
        error: error instanceof Error ? error.message : String(error),
      }),
      { status: 500, headers: corsHeaders },
    );
  }
});

async function processDocument(
  jobId: string,
  fileId: string,
  text: string,
  unitId: string,
  fileName: string,
  supabase: any
) {
  try {
    // Clear old embeddings first
    await supabase.from("document_embeddings").delete().eq("file_id", fileId);

    const chunks = chunkText(text, 1200, 200);
    console.log(`[processDocument] Created ${chunks.length} chunks`);

    if (chunks.length === 0) throw new Error("No chunks created from text");

    await supabase
      .from("embedding_jobs")
      .update({
        total_chunks: chunks.length,
        updated_at: new Date().toISOString(),
      })
      .eq("id", jobId);

    let processedCount = 0;

    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];

      const embedding = await generateEmbedding(chunk);

      const { error } = await supabase.from("document_embeddings").insert({
        file_id: fileId,
        unit_id: unitId,
        chunk_text: chunk,
        chunk_index: i,
        embedding,
      });

      if (error) throw new Error(`Insert failed: ${error.message}`);

      processedCount++;

      await supabase
        .from("embedding_jobs")
        .update({
          processed_chunks: processedCount,
          updated_at: new Date().toISOString(),
        })
        .eq("id", jobId);

      await new Promise((resolve) => setTimeout(resolve, 200));
    }

    const topics = await extractTopics(text, fileName);

    await supabase
      .from("files")
      .update({
        tags: topics.split(",").map((tag: string) => tag.trim()).filter(Boolean),
        updated_at: new Date().toISOString(),
      })
      .eq("id", fileId);

    await supabase
      .from("embedding_jobs")
      .update({
        status: "completed",
        updated_at: new Date().toISOString(),
      })
      .eq("id", jobId);

    console.log("[processDocument] Completed:", fileId);
  } catch (error) {
    await supabase
      .from("embedding_jobs")
      .update({
        status: "failed",
        error: error instanceof Error ? error.message : "Unknown error",
        updated_at: new Date().toISOString(),
      })
      .eq("id", jobId);

    throw error;
  }
}

async function processBatch(fileId: string, unitId: string, chunks: string[], supabase: any) {
  console.log(`Processing ${chunks.length} chunks - generating embeddings...`)
  
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i]
    const index = i
    
    try {
      console.log(`Processing chunk ${index}: generating embedding...`)

      // Generate embedding for this chunk
      const embedding = await generateEmbedding(chunk)
      console.log(`Generated embedding for chunk ${index}: ${embedding.length}D`)

      const insertResult = await supabase
        .from('document_embeddings')
        .insert({
          id: `embed_${fileId}_${index}`,
          file_id: fileId,
          unit_id: unitId,
          chunk_text: chunk,
          chunk_index: index,
          embedding: embedding, // Store the actual embedding
        })
      
      if (insertResult.error) {
        console.error(`Failed to insert chunk ${index}:`, insertResult.error)
        throw new Error(`Insert failed: ${insertResult.error.message}`)
      } else {
        console.log(`Stored chunk ${index} with embedding successfully`)
      }
    } catch (err) {
      console.error(`Error processing chunk ${index}:`, err)
      throw err
    }
  }

  console.log('All chunks processed with embeddings')
}

async function generateEmbedding(text: string): Promise<number[]> {
  const hfToken = Deno.env.get('HF_API_KEY')
  if (!hfToken) {
    throw new Error('HuggingFace API key not configured')
  }

  const model = 'BAAI/bge-small-en-v1.5'; // Updated to optimal model
  
  // Use the correct HuggingFace Router API endpoint
  const response = await fetch(`https://router.huggingface.co/hf-inference/models/${model}`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${hfToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      inputs: text,
    }),
  })

  if (!response.ok) {
    const errorText = await response.text()
    console.error('HF API Error:', response.status, errorText)
    throw new Error(`HuggingFace Embedding API error (${response.status}): ${errorText}`)
  }

  const data = await response.json()
  console.log('HF Response type:', typeof data, 'isArray:', Array.isArray(data))
  
  // Handle different response formats from HuggingFace
  if (Array.isArray(data)) {
    if (data.length > 0 && Array.isArray(data[0])) {
      return data[0]; // First embedding if multiple
    } else if (data.length > 0 && typeof data[0] === 'number') {
      return data; // Direct array of numbers
    }
  } else if (data && typeof data === 'object') {
    // Check if it's a single embedding object
    if (Array.isArray(data.embeddings)) {
      return data.embeddings[0] || data.embeddings;
    }
  }
  
  throw new Error('Unexpected response format from HuggingFace API')
}

async function extractTopics(text: string, fileName: string): Promise<string> {
  const geminiApiKey = Deno.env.get('GEMINI_API_KEY')
  if (!geminiApiKey) {
    return 'general' // Fallback if no API key
  }

  const prompt = `Extract 3-5 key topics from this document. Return as comma-separated values only.
Document: ${text.substring(0, 4000)}
Filename: ${fileName}`

  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${geminiApiKey}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      contents: [{
        parts: [{ text: prompt }]
      }],
      generationConfig: {
        maxOutputTokens: 100,
        temperature: 0.3,
      }
    }),
  })

  if (!response.ok) {
    console.error('Gemini API error for topic extraction:', await response.text())
    return 'general'
  }

  const data = await response.json()
  return data.candidates[0].content.parts[0].text.trim()
}

async function extractTextFromFile(fileUrl: string, fileName: string): Promise<string> {
  const ext = fileName.split('.').pop()?.toLowerCase() || ''
  
  console.log(`[extractTextFromFile] Processing ${ext} file from ${fileUrl}`)
  
  try {
    if (ext === 'pdf') {
      // Use the extract-text edge function for proper PDF extraction
      return await extractPdfTextViaFunction(fileUrl, fileName)
    } else if (['jpg', 'jpeg', 'png', 'webp'].includes(ext)) {
      // For images, we need OCR - use fallback for now
      return `Image file: ${fileName}. Please refer to the original file for content.`
    } else if (ext === 'txt') {
      const fileResponse = await fetch(fileUrl)
      if (!fileResponse.ok) {
        throw new Error(`Failed to fetch file: ${fileResponse.statusText}`)
      }
      const arrayBuffer = await fileResponse.arrayBuffer()
      const decoder = new TextDecoder('utf-8')
      return decoder.decode(arrayBuffer)
    } else {
      // For other formats, return filename as fallback
      return `Document: ${fileName}. File type: ${ext}`
    }
  } catch (error) {
    console.error('[extractTextFromFile] Error:', error)
    return `Error extracting text from ${fileName}`
  }
}

async function extractPdfTextViaFunction(fileUrl: string, fileName: string): Promise<string> {
  try {
    console.log('[extractPdfTextViaFunction] Using pdfjs-dist for extraction')
    
    // Import pdfjs-dist for proper PDF text extraction
    const pdfjs = await import("https://esm.sh/pdfjs-dist@4.4.168/build/pdf.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = "";

    // Fetch the PDF file
    const response = await fetch(fileUrl);
    if (!response.ok) {
      throw new Error(`Failed to fetch PDF: ${response.status}`);
    }

    const arrayBuffer = await response.arrayBuffer();
    const uint8Array = new Uint8Array(arrayBuffer);

    // Validate PDF header
    const header = new TextDecoder().decode(uint8Array.slice(0, 5));
    if (!header.startsWith("%PDF-")) {
      throw new Error("File does not appear to be a valid PDF");
    }

    // Load PDF document
    const loadingTask = pdfjs.getDocument({ data: uint8Array, disableWorker: true });
    const pdf = await loadingTask.promise;

    console.log(`[extractPdfTextViaFunction] PDF has ${pdf.numPages} pages`);

    let fullText = "";
    const maxPages = Math.min(pdf.numPages, 100); // Process up to 100 pages

    for (let i = 1; i <= maxPages; i++) {
      const page = await pdf.getPage(i);
      const textContent = await page.getTextContent();

      const pageText = textContent.items
        .map((item: any) => item.str ?? "")
        .filter((s: string) => s.trim().length > 0)
        .join(" ");

      if (pageText.trim()) {
        fullText += `\n--- Page ${i} ---\n${pageText}\n`;
      }
    }

    if (fullText.trim().length > 100) {
      console.log(`[extractPdfTextViaFunction] Extracted ${fullText.length} characters from ${maxPages} pages`);
      return fullText;
    }

    // If pdfjs extraction failed, try raw text extraction as fallback
    console.log('[extractPdfTextViaFunction] pdfjs returned empty, trying raw extraction');
    const raw = new TextDecoder("latin1").decode(uint8Array);
    const textSegments: string[] = [];

    // Extract text from BT/ET blocks
    const btEtRegex = /BT([\s\S]*?)ET/g;
    let btMatch;

    while ((btMatch = btEtRegex.exec(raw)) !== null) {
      const block = btMatch[1];
      const tjRegex = /\(([^)\\]*(?:\\.[^)\\]*)*)\)\s*Tj/g;
      let m;
      while ((m = tjRegex.exec(block)) !== null) {
        const cleaned = m[1]
          .replace(/\\n/g, " ")
          .replace(/\\r/g, " ")
          .replace(/\\t/g, " ")
          .replace(/\\\d{3}/g, "")
          .replace(/\\(.)/g, "$1")
          .replace(/[^\x20-\x7E]/g, " ")
          .replace(/\s+/g, " ")
          .trim();
        if (cleaned.length > 1) textSegments.push(cleaned);
      }
    }

    if (textSegments.length > 5) {
      const result = textSegments.join(" ").replace(/\s+/g, " ").trim();
      console.log(`[extractPdfTextViaFunction] Raw extraction got ${result.length} characters`);
      return result;
    }

    return `Could not extract text from PDF "${fileName}" - file may be scanned or image-based. Please upload a text-based PDF or use OCR.`;
  } catch (error) {
    console.error('[extractPdfTextViaFunction] Error:', error);
    return `Error extracting text from PDF: ${error instanceof Error ? error.message : 'Unknown error'}`;
  }
}

function chunkText(text: string, chunkSize = 1200, overlap = 200): string[] {
  const clean = text
    .replace(/\r/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();

  const chunks: string[] = [];
  let start = 0;

  while (start < clean.length) {
    let end = Math.min(start + chunkSize, clean.length);

    if (end < clean.length) {
      const lastBreak = clean.lastIndexOf("\n", end);
      const lastSentence = clean.lastIndexOf(". ", end);
      const splitPoint = Math.max(lastBreak, lastSentence);

      if (splitPoint > start + 300) {
        end = splitPoint;
      }
    }

    const chunk = clean.slice(start, end).trim();
    if (chunk.length > 100) chunks.push(chunk);

    start = end - overlap;
    if (start < 0) start = 0;
    if (start >= clean.length) break;
  }

  return chunks;
}

// Send notification when embedding is complete
async function sendEmbeddingCompleteNotification(supabase: any, fileId: string, fileName: string) {
  try {
    // Get file info and uploader
    const { data: fileData, error: fileError } = await supabase
      .from('files')
      .select('id, title, unit_id, uploader_id')
      .eq('id', fileId)
      .single();

    if (fileError || !fileData) {
      console.error('Failed to fetch file data:', fileError);
      return;
    }

    // Get unit and course info
    const { data: unitData, error: unitError } = await supabase
      .from('units')
      .select('id, name, course_id')
      .eq('id', fileData.unit_id)
      .single();

    if (unitError || !unitData) {
      console.error('Failed to fetch unit data:', unitError);
      return;
    }

    // Get all enrolled students in the course
    const { data: students, error: studentError } = await supabase
      .from('student_academic_info')
      .select('user_id')
      .eq('course_id', unitData.course_id);

    if (studentError || !students || students.length === 0) {
      console.log('No students found in course');
      return;
    }

    const userIds = students.map((s: any) => s.user_id);

    // Get FCM tokens
    const { data: usersWithTokens, error: tokenError } = await supabase
      .from('users')
      .select('id, fcm_token')
      .in('id', userIds)
      .not('fcm_token', 'is', null);

    if (tokenError || !usersWithTokens || usersWithTokens.length === 0) {
      console.log('No users with FCM tokens');
      return;
    }

    const fcmTokens = usersWithTokens.map((u: any) => u.fcm_token);

    // Send notification
    const title = '🧠 AI Ready for Your Notes';
    const body = `"${fileName}" is now powered by AI! Ask me about your notes and I'll use them as context. Try "@${fileName.replace('.pdf', '')}" in the AI chat.`;

    await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        to: fcmTokens,
        sound: 'default',
        title: title,
        body: body,
        data: {
          type: 'embedding_complete',
          fileId: fileId,
          fileName: fileName,
          unitId: fileData.unit_id,
        },
        _displayInForeground: true,
      }),
    });

    console.log(`[Embedding] Notification sent for file: ${fileName}`);
  } catch (error) {
    console.error('[Embedding] Failed to send notification:', error);
  }
}
