// Generate R2 Upload Parameters - Supabase Edge Function
// Secure presigned URL generation for direct client → R2 uploads

import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"
import { PutObjectCommand, S3Client } from "npm:@aws-sdk/client-s3@3.370.0"
import { getSignedUrl } from "npm:@aws-sdk/s3-request-presigner@3.370.0"

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

interface UploadParamsRequest {
  unitId: string
  fileName: string
  fileType?: string
  category?: string
  metadata?: Record<string, any>
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    // ── 1. Parse body ────────────────────────────────────────────────────────
    let body: UploadParamsRequest
    try {
      body = await req.json()
    } catch {
      return new Response(
        JSON.stringify({ error: 'Invalid JSON body' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const { unitId, fileName, fileType, category, metadata } = body

    if (!unitId || !fileName) {
      return new Response(
        JSON.stringify({ error: 'Missing required fields: unitId and fileName' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // ── 2. Authenticate the requesting user ──────────────────────────────────
    const authHeader = req.headers.get('Authorization')
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return new Response(
        JSON.stringify({ error: 'Missing or malformed Authorization header' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const supabaseUrl      = Deno.env.get('SUPABASE_URL') ?? ''
    const supabaseAnonKey  = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
    const serviceRoleKey   = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''

    if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
      console.error('Missing Supabase env vars')
      return new Response(
        JSON.stringify({ error: 'Server misconfiguration: missing Supabase env vars' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // User-scoped client — validates the JWT and resolves the caller's identity
    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    })

    const { data: authData, error: authError } = await userClient.auth.getUser()
    const user = authData?.user

    if (authError || !user) {
      console.error('Auth verification failed:', authError?.message)
      return new Response(
        JSON.stringify({
          error: 'Unauthorized',
          details: authError?.message ?? 'Invalid or expired session',
        }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    console.log('Authenticated user:', user.id)

    // ── 3. Admin client for DB checks (bypasses RLS) ─────────────────────────
    const adminClient = createClient(supabaseUrl, serviceRoleKey)

    // ── 4. Verify the unit exists and resolve its course ─────────────────────
    const { data: unitData, error: unitError } = await adminClient
      .from('units')
      .select('course_id')
      .eq('id', unitId)
      .maybeSingle()

    if (unitError) {
      console.error('Unit fetch error:', unitError.message)
      return new Response(
        JSON.stringify({ error: 'Database error fetching unit', details: unitError.message }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    if (!unitData) {
      return new Response(
        JSON.stringify({ error: `Unit not found: ${unitId}` }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // ── 5. Verify the user is enrolled in the associated course ──────────────
    const { data: enrollment, error: enrollError } = await adminClient
      .from('enrollments')
      .select('id')
      .eq('user_id', user.id)
      .eq('course_id', unitData.course_id)
      .maybeSingle()

    if (enrollError) {
      console.error('Enrollment check error:', enrollError.message)
      return new Response(
        JSON.stringify({ error: 'Database error checking enrollment', details: enrollError.message }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    if (!enrollment) {
      console.error(`User ${user.id} not enrolled in course ${unitData.course_id}`)
      return new Response(
        JSON.stringify({ error: 'Not enrolled in the course associated with this unit' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // ── 6. Load R2 configuration ─────────────────────────────────────────────
    const accountId       = Deno.env.get('R2_ACCOUNT_ID')
    const accessKeyId     = Deno.env.get('R2_ACCESS_KEY_ID')
    const secretAccessKey = Deno.env.get('R2_SECRET_ACCESS_KEY')
    const bucketName      = Deno.env.get('R2_BUCKET_NAME')
    const publicUrl       = Deno.env.get('R2_PUBLIC_URL')

    const missingVars = [
      !accountId        && 'R2_ACCOUNT_ID',
      !accessKeyId      && 'R2_ACCESS_KEY_ID',
      !secretAccessKey  && 'R2_SECRET_ACCESS_KEY',
      !bucketName       && 'R2_BUCKET_NAME',
      !publicUrl        && 'R2_PUBLIC_URL',
    ].filter(Boolean)

    if (missingVars.length > 0) {
      console.error('Missing R2 env vars:', missingVars)
      return new Response(
        JSON.stringify({
          error: 'R2 configuration missing',
          details: missingVars,
          message: 'Set these in your Supabase project secrets',
        }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // ── 7. Build the storage key ──────────────────────────────────────────────
    // Sanitize: keep alphanumeric, dots, hyphens, underscores; replace rest with _
    const sanitizedFileName = fileName
      .replace(/[^a-zA-Z0-9.\-_]/g, '_')
      .replace(/_{2,}/g, '_')
      .toLowerCase()

    const categoryPrefix = category ? `${category.toLowerCase()}/` : ''
    const publicId  = `semestra/units/${unitId}/${categoryPrefix}${Date.now()}_${sanitizedFileName}`
    const secureUrl = `${publicUrl!.replace(/\/$/, '')}/${publicId}`

    console.log('Storage key:', publicId)

    // ── 8. Create R2-compatible S3 client ────────────────────────────────────
    const s3Client = new S3Client({
      region: 'auto',
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: accessKeyId!,
        secretAccessKey: secretAccessKey!,
      },
    })

    // ── 9. Generate presigned PUT URL ─────────────────────────────────────────
    const contentType = fileType || 'application/octet-stream'

    const command = new PutObjectCommand({
      Bucket: bucketName,
      Key: publicId,
      ContentType: contentType,
      Metadata: {
        uploadedBy: user.id,
        unitId,
        courseId: unitData.course_id,
        originalName: fileName,
        ...(category ? { category } : {}),
        ...(metadata
          ? Object.fromEntries(
              Object.entries(metadata).map(([k, v]) => [k, String(v)])
            )
          : {}),
      },
    })

    const uploadUrl = await getSignedUrl(s3Client, command, {
      expiresIn: 3600,
    })

    console.log('Presigned URL generated for:', publicId)

    // ── 10. Return everything the client needs ────────────────────────────────
    return new Response(
      JSON.stringify({
        uploadUrl,
        secureUrl,
        publicId,
        fileKey: publicId,
        expiresIn: 3600,
        contentType,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    )
  } catch (error) {
    console.error('generate-upload-params unhandled error:', error)
    return new Response(
      JSON.stringify({
        error: 'Internal server error',
        message: error instanceof Error ? error.message : String(error),
      }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})