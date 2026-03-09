// Generate Cloudinary Upload Parameters - Supabase Edge Function
// BaaS solution for secure file uploads from React Native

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
  fileType: string
  metadata?: Record<string, any>
  category?: string
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const body: UploadParamsRequest = await req.json()
    const { unitId, fileName, fileType, metadata } = body

    // Validate required fields
    if (!unitId || !fileName) {
      return new Response(
        JSON.stringify({ error: 'Missing required fields: unitId and fileName are required' }),
        { status: 400, headers: corsHeaders }
      )
    }

    // Initialize Supabase client
    // Verify user authentication
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: 'Missing Authorization header' }),
        { status: 401, headers: corsHeaders }
      )
    }

    // Verify user identity by initializing client with their auth header
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: authHeader } } }
    )

    const { data: authData, error: authError } = await supabaseClient.auth.getUser()
    const user = authData?.user

    if (authError || !user) {
      console.error('Auth verification failed:', authError)
      return new Response(
        JSON.stringify({
          error: 'Unauthorized',
          details: authError?.message || 'Invalid or expired session',
        }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Initialize Supabase admin client (Service Role) for database checks
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    // Now use the same admin client for database checks (bypassing RLS)
    const adminClient = supabaseAdmin

    // Verify user is enrolled in unit
    const { data: unitData, error: unitError } = await adminClient
      .from('units')
      .select('course_id')
      .eq('id', unitId)
      .maybeSingle()

    if (unitError) {
      console.error('Unit fetch error:', unitError)
      return new Response(
        JSON.stringify({ error: 'Database error fetching unit', details: unitError.message }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    if (!unitData) {
      console.error(`Unit not found: ${unitId}`)
      return new Response(
        JSON.stringify({ error: `Unit not found: ${unitId}` }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Then check enrollment in that course (Flattened V2 schema)
    const { data: enrollment, error: enrollError } = await adminClient
      .from('enrollments')
      .select('id')
      .eq('user_id', user.id)
      .eq('course_id', unitData.course_id)
      .maybeSingle()

    if (enrollError) {
      console.error('Enrollment check error:', enrollError)
      return new Response(
        JSON.stringify({ error: 'Database error checking enrollment', details: enrollError.message }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    if (!enrollment) {
      console.error(`User ${user.id} not enrolled in course ${unitData.course_id}`)
      return new Response(
        JSON.stringify({ error: 'Not enrolled in the course associated with this unit', userId: user.id }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Generate signed upload parameters
    const uploadParams = await generateSignedUploadParams(
      unitId,
      user.id,
      fileName,
      fileType,
      body.category,
      metadata
    )

    return new Response(
      JSON.stringify(uploadParams),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    )
  } catch (error) {
    console.error('Generate upload params error:', error)
    return new Response(
      JSON.stringify({
        error: 'Internal server error',
        message: error instanceof Error ? error.message : String(error)
      }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})

async function generateSignedUploadParams(
  unitId: string,
  userId: string,
  fileName: string,
  fileType: string,
  category?: string,
  metadata?: Record<string, any>
) {
  const accountId = Deno.env.get('R2_ACCOUNT_ID')
  const accessKeyId = Deno.env.get('R2_ACCESS_KEY_ID')
  const secretAccessKey = Deno.env.get('R2_SECRET_ACCESS_KEY')
  const bucketName = Deno.env.get('R2_BUCKET_NAME')
  const publicUrl = Deno.env.get('R2_PUBLIC_URL')

  if (!accountId || !accessKeyId || !secretAccessKey || !bucketName || !publicUrl) {
    throw new Error('Cloudflare R2 configuration missing')
  }

  const s3Client = new S3Client({
    region: "auto",
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
  })

  // Create a clean key for the object
  const sanitizedFileName = fileName.replace(/[^a-zA-Z0-9.\-_]/g, '_')
  const fileKey = `semestra/units/${unitId}/${Date.now()}_${sanitizedFileName}`

  const command = new PutObjectCommand({
    Bucket: bucketName,
    Key: fileKey,
    ContentType: fileType || 'application/octet-stream',
  })

  // Presign URL valid for 1 hour
  const uploadUrl = await getSignedUrl(s3Client, command, { expiresIn: 3600 })

  // Format the public access URL
  const secureUrl = `${publicUrl.replace(/\/$/, '')}/${fileKey}`

  return {
    uploadUrl,
    secureUrl,
    fileKey,
    publicId: fileKey, // Legacy compatibility mapping
  }
}
