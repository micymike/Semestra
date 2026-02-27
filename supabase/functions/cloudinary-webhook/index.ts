// Cloudinary Webhook Handler - Supabase Edge Function
// Complete BaaS solution - no external backend needed

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

interface CloudinaryWebhookPayload {
  notification_type: string;
  public_id: string;
  resource_type: string;
  type: string;
  format: string;
  version: number;
  url: string;
  secure_url: string;
  size: number;
  bytes: number;
  etag: string;
  created_at: string;
  access_mode: string;
  original_filename: string;
  pages?: number;
  context?: Record<string, string>;
  info?: {
    ocr?: {
      adv_ocr?: {
        data: Array<{
          textBlocks: Array<{
            text: string;
            x: number;
            y: number;
            width: number;
            height: number;
          }>;
        }>;
      };
    };
    categorization?: {
      google_tagging?: {
        tags: Array<{
          tag: string;
          confidence: number;
        }>;
      };
    };
  };
}

serve(async (req: Request) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    // Verify webhook signature
    const body = await req.text()
    const signature = req.headers.get('x-cld-signature')
    const timestamp = req.headers.get('x-cld-timestamp')

    if (!signature || !timestamp) {
      return new Response(
        JSON.stringify({ error: 'Missing signature or timestamp' }),
        { status: 401, headers: corsHeaders }
      )
    }

    const isValid = await validateWebhookSignature(body, signature, timestamp)
    if (!isValid) {
      return new Response(
        JSON.stringify({ error: 'Invalid webhook signature' }),
        { status: 401, headers: corsHeaders }
      )
    }

    const payload: CloudinaryWebhookPayload = JSON.parse(body)
    console.log('Cloudinary webhook received:', payload.notification_type)

    // Initialize Supabase client
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    // Handle different notification types
    switch (payload.notification_type) {
      case 'upload':
        await handleFileUpload(payload, supabaseClient)
        break
      case 'delete':
        await handleFileDelete(payload, supabaseClient)
        break
      default:
        console.log('Unhandled webhook type:', payload.notification_type)
    }

    return new Response(
      JSON.stringify({ received: true }),
      { status: 200, headers: corsHeaders }
    )
  } catch (error) {
    console.error('Cloudinary webhook error:', error)
    return new Response(
      JSON.stringify({ error: 'Internal server error' }),
      { status: 500, headers: corsHeaders }
    )
  }
})

async function handleFileUpload(payload: CloudinaryWebhookPayload, supabase: any) {
  try {
    // Extract unit ID from context or filename
    const unitId = payload.context?.unitId || extractUnitIdFromPath(payload.public_id)
    if (!unitId) {
      console.error('No unit ID found in upload payload')
      return
    }

    // Verify unit exists
    const { data: unit, error: unitError } = await supabase
      .from('units')
      .select('*')
      .eq('id', unitId)
      .single()

    if (unitError || !unit) {
      console.error('Unit not found:', unitId)
      return
    }

    // Extract OCR text if available
    let extractedText = ''
    if (payload.info?.ocr?.adv_ocr?.data?.[0]?.textBlocks) {
      extractedText = payload.info.ocr.adv_ocr.data[0].textBlocks
        .map((block: any) => block.text)
        .join('\n')
    }

    // Extract tags from categorization
    const tags = payload.info?.categorization?.google_tagging?.tags
      ?.filter((tag: any) => tag.confidence > 0.7)
      ?.map((tag: any) => tag.tag) || []

    // Determine file category
    const category = determineFileCategory(payload.original_filename, tags, extractedText)

    // Update or create file record in database
    const { data: fileRecord, error: fileError } = await supabase
      .from('files')
      .upsert({
        unit_id: unitId,
        uploader_id: payload.context?.uploaderId || '',
        title: payload.original_filename,
        description: extractedText.substring(0, 500),
        file_url: payload.secure_url,
        file_type: mapFileType(payload.format),
        file_size: payload.bytes,
        tags,
        category,
        updated_at: new Date().toISOString(),
      }, {
        onConflict: 'unit_id,title'
      })
      .select()
      .single()

    if (fileError) {
      console.error('Failed to upsert file:', fileError)
      return
    }

    // Trigger AI processing
    // We always trigger it now, and let the processing function handle text extraction if needed
    // using the file URL.
    await triggerAIProcessing(
      fileRecord.id,
      extractedText,
      unitId,
      payload.original_filename,
      payload.secure_url,
      supabase
    )

    console.log('File upload processed:', fileRecord.id)
  } catch (error) {
    console.error('Error handling file upload:', error)
  }
}

async function handleFileDelete(payload: CloudinaryWebhookPayload, supabase: any) {
  try {
    // Find and delete file record from database
    const { data: fileRecord } = await supabase
      .from('files')
      .select('*')
      .eq('file_url', payload.secure_url)
      .single()

    if (fileRecord) {
      // Delete associated embeddings
      await supabase
        .from('document_embeddings')
        .delete()
        .eq('file_id', fileRecord.id)

      // Delete file record
      await supabase
        .from('files')
        .delete()
        .eq('id', fileRecord.id)

      console.log('File deletion processed:', fileRecord.id)
    }
  } catch (error) {
    console.error('Error handling file delete:', error)
  }
}

async function triggerAIProcessing(
  fileId: string,
  text: string,
  unitId: string,
  fileName: string,
  fileUrl: string,
  supabase: any
) {
  try {
    // Create embedding job
    const { data: job, error: jobError } = await supabase
      .from('embedding_jobs')
      .insert({
        file_id: fileId,
        unit_id: unitId,
        status: 'pending',
        total_chunks: 0,
        processed_chunks: 0,
      })
      .select()
      .single()

    if (jobError) {
      console.error('Failed to create embedding job:', jobError)
      return
    }

    // Trigger the embedding processing edge function
    const functionUrl = `${Deno.env.get('SUPABASE_URL')}/functions/v1/process-embeddings`

    await fetch(functionUrl, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        jobId: job.id,
        fileId,
        text,
        unitId,
        fileName,
        fileUrl,
      }),
    })

    console.log('AI processing triggered for file:', fileId)
  } catch (error) {
    console.error('Error in AI processing:', error)
  }
}

// Helper functions
function extractUnitIdFromPath(publicId: string): string | null {
  const parts = publicId.split('/')
  if (parts.length >= 2 && parts[0].startsWith('unit_')) {
    return parts[0].replace('unit_', '')
  }
  return null
}

function determineFileCategory(filename: string, tags: string[], text: string): string {
  const name = filename.toLowerCase()
  const textLower = text.toLowerCase()
  const tagsLower = tags.join(' ').toLowerCase()

  if (name.includes('exam') || name.includes('test') || name.includes('cat') ||
    textLower.includes('examination') || textLower.includes('assessment')) {
    return 'EXAM'
  }

  if (name.includes('assignment') || name.includes('homework') || name.includes('project') ||
    textLower.includes('submit') || textLower.includes('deadline')) {
    return 'ASSIGNMENT'
  }

  if (name.includes('slide') || name.includes('ppt') || name.includes('presentation') ||
    tagsLower.includes('presentation') || tagsLower.includes('slides')) {
    return 'SLIDES'
  }

  return 'NOTES'
}

function mapFileType(format: string): string {
  const formatLower = format.toLowerCase()

  switch (formatLower) {
    case 'pdf': return 'PDF'
    case 'jpg':
    case 'jpeg':
    case 'png':
    case 'gif': return 'IMAGE'
    case 'doc':
    case 'docx':
    case 'txt':
    case 'rtf': return 'DOCUMENT'
    case 'ppt':
    case 'pptx': return 'SLIDES'
    default: return 'OTHER'
  }
}

async function validateWebhookSignature(body: string, signature: string, timestamp: string): Promise<boolean> {
  const apiSecret = Deno.env.get('CLOUDINARY_API_SECRET')
  if (!apiSecret) return false

  // Import crypto module for signature validation
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(apiSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )

  const expectedSignature = await crypto.subtle.sign(
    'HMAC',
    key,
    encoder.encode(`${body}${timestamp}`)
  )

  const expectedHex = Array.from(new Uint8Array(expectedSignature))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('')

  return signature === expectedHex
}
