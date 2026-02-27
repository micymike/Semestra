// Generate Cloudinary Upload Parameters - Supabase Edge Function
// BaaS solution for secure file uploads from React Native

import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"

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

    // Initialize Supabase client
    // Verify user authentication
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: 'Missing Authorization header' }),
        { status: 401, headers: corsHeaders }
      )
    }

    // Initialize Supabase admin client (Service Role)
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    // Verify user identity manually with the token
    const token = authHeader.replace('Bearer ', '')
    const { data: authData, error: authError } = await supabaseAdmin.auth.getUser(token)
    const user = authData?.user

    if (authError || !user) {
      console.error('Auth verification failed:', authError)
      return new Response(
        JSON.stringify({
          error: 'Unauthorized',
          details: authError?.message || 'Invalid or expired session',
          tokenPresent: !!token
        }),
        { status: 401, headers: corsHeaders }
      )
    }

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
        { status: 500, headers: corsHeaders }
      )
    }

    if (!unitData) {
      console.error(`Unit not found: ${unitId}`)
      return new Response(
        JSON.stringify({ error: `Unit not found: ${unitId}` }),
        { status: 404, headers: corsHeaders }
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
        { status: 500, headers: corsHeaders }
      )
    }

    if (!enrollment) {
      console.error(`User ${user.id} not enrolled in course ${unitData.course_id}`)
      return new Response(
        JSON.stringify({ error: 'Not enrolled in the course associated with this unit', userId: user.id }),
        { status: 403, headers: corsHeaders }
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
      { status: 500, headers: corsHeaders }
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
  const timestamp = Math.round(Date.now() / 1000)
  const cloudName = Deno.env.get('CLOUDINARY_CLOUD_NAME')
  const apiKey = Deno.env.get('CLOUDINARY_API_KEY')
  const apiSecret = Deno.env.get('CLOUDINARY_API_SECRET')

  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error('Cloudinary configuration missing')
  }

  // Parameters for upload
  // Note: Only sign the parameters Cloudinary expects to be signed
  const params: Record<string, any> = {
    timestamp,
    folder: `semestra/units/${unitId}`,
    public_id: `${Date.now()}_${fileName.replace(/[^a-zA-Z0-9]/g, '_')}`,
    notification_url: `${Deno.env.get('SUPABASE_URL')}/functions/v1/cloudinary-webhook`,
    context: `unitId=${unitId}|uploaderId=${userId}|category=${category || 'NOTES'}`,
  }

  // Generate signature
  const signature = await generateSignature(params, apiSecret)

  return {
    signature,
    timestamp,
    apiKey,
    cloudName,
    uploadUrl: `https://api.cloudinary.com/v1_1/${cloudName}/auto/upload`,
    params,
  }
}

async function generateSignature(params: Record<string, any>, apiSecret: string): Promise<string> {
  // 1. Sort parameters alphabetically by key
  const sortedKeys = Object.keys(params).sort()

  // 2. Create the signature string: key1=value1&key2=value2...
  // Do NOT include api_key, resource_type, or file
  const paramString = sortedKeys
    .map(key => `${key}=${params[key]}`)
    .join('&')

  // 3. Append api_secret
  const signatureString = `${paramString}${apiSecret}`

  // 4. Generate SHA-1 hash
  const encoder = new TextEncoder()
  const data = encoder.encode(signatureString)
  const hashBuffer = await crypto.subtle.digest('SHA-1', data)

  // 5. Convert to hex
  const hashArray = Array.from(new Uint8Array(hashBuffer))
  const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('')

  return hashHex
}
