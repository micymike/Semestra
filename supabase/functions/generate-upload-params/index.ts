// Generate Cloudinary Upload Parameters - Supabase Edge Function
// BaaS solution for secure file uploads from React Native

import { serve } from 'std/http/server.ts'
import { createClient } from 'supabase/'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

interface UploadParamsRequest {
  unitId: string
  fileName: string
  fileType: string
  metadata?: Record<string, any>
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const body: UploadParamsRequest = await req.json()
    const { unitId, fileName, fileType, metadata } = body

    // Initialize Supabase client
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      {
        global: {
          headers: { Authorization: req.headers.get('Authorization')! },
        },
      }
    )

    // Verify user authentication
    const { data, error: authError } = await supabaseClient.auth.getUser()
    const user = data?.user
    if (authError || !user) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized' }),
        { status: 401, headers: corsHeaders }
      )
    }

    // Verify user is enrolled in unit
    const { data: enrollment } = await supabaseClient
      .from('unit_enrollments')
      .select('id')
      .eq('user_id', user.id)
      .eq('unit_id', unitId)
      .single()

    if (!enrollment) {
      return new Response(
        JSON.stringify({ error: 'Not enrolled in unit' }),
        { status: 403, headers: corsHeaders }
      )
    }

    // Generate signed upload parameters
    const uploadParams = await generateSignedUploadParams(unitId, fileName, fileType, metadata)

    return new Response(
      JSON.stringify(uploadParams),
      { status: 200, headers: corsHeaders }
    )
  } catch (error) {
    console.error('Generate upload params error:', error)
    return new Response(
      JSON.stringify({ error: 'Internal server error' }),
      { status: 500, headers: corsHeaders }
    )
  }
})

async function generateSignedUploadParams(
  unitId: string,
  fileName: string,
  fileType: string,
  metadata?: Record<string, any>
) {
  const timestamp = Math.round(Date.now() / 1000)
  const cloudName = Deno.env.get('CLOUDINARY_CLOUD_NAME')
  const apiKey = Deno.env.get('CLOUDINARY_API_KEY')
  const apiSecret = Deno.env.get('CLOUDINARY_API_SECRET')

  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error('Cloudinary configuration missing')
  }

  // Create upload preset name
  const presetName = `unit_${unitId.replace(/-/g, '_')}`
  const folder = `semestra/units/${unitId}`

  // Parameters for upload
  const params = {
    timestamp,
    upload_preset: presetName,
    folder,
    public_id: `${unitId}/${Date.now()}_${fileName}`,
    resource_type: 'auto',
    ocr: 'adv_ocr',
    categorization: 'google_tagging',
    auto_tagging: 0.8,
    moderation: 'aws_rek',
    notification_url: `${Deno.env.get('SUPABASE_URL')}/functions/v1/cloudinary-webhook`,
    return_delete_token: true,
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
  // Sort parameters alphabetically
  const sortedParams = Object.keys(params)
    .sort()
    .map(key => `${key}=${params[key]}`)
    .join('&')

  // Create HMAC-SHA256 signature
  const encoder = new TextEncoder()
  const keyData = encoder.encode(apiSecret)
  const messageData = encoder.encode(sortedParams)

  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyData,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )

  const signature = await crypto.subtle.sign('HMAC', cryptoKey, messageData)
  
  // Convert to hex
  return Array.from(new Uint8Array(signature))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('')
}
