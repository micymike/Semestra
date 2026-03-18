import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { S3Client, PutObjectCommand } from "npm:@aws-sdk/client-s3@3.370.0"
import { getSignedUrl } from "npm:@aws-sdk/s3-request-presigner@3.370.0"
import { createClient } from "npm:@supabase/supabase-js@2"

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

interface UploadParamsRequest {
  unitId: string
  fileName: string
  fileType?: string
  category?: string
  metadata?: Record<string, unknown>
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    // 1. Verify user authentication via JWT
    const authHeader = req.headers.get('Authorization')
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      console.error('Missing or malformed Authorization header')
      return new Response(
        JSON.stringify({
          error: 'Unauthorized',
          details: 'A valid Bearer token is required'
        }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const jwt = authHeader.replace('Bearer ', '')

    // 2. Validate JWT with Supabase
    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')

    if (!supabaseUrl || !supabaseAnonKey) {
      console.error('Missing SUPABASE_URL or SUPABASE_ANON_KEY env vars')
      return new Response(
        JSON.stringify({ error: 'Server misconfiguration: missing Supabase env vars' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: `Bearer ${jwt}` } }
    })

    const { data: { user }, error: authError } = await supabase.auth.getUser(jwt)

    if (authError || !user) {
      console.error('JWT validation failed:', authError?.message)
      return new Response(
        JSON.stringify({ error: 'Invalid or expired token' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    console.log('Authenticated user:', user.id)

    // 3. Parse and validate request body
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

    console.log('Upload params request:', { unitId, fileName, fileType, category })

    // 4. Load R2 configuration from environment
    const accountId = Deno.env.get('R2_ACCOUNT_ID')
    const accessKeyId = Deno.env.get('R2_ACCESS_KEY_ID')
    const secretAccessKey = Deno.env.get('R2_SECRET_ACCESS_KEY')
    const bucketName = Deno.env.get('R2_BUCKET_NAME')
    const publicUrl = Deno.env.get('R2_PUBLIC_URL')

    const missingVars: string[] = []
    if (!accountId) missingVars.push('R2_ACCOUNT_ID')
    if (!accessKeyId) missingVars.push('R2_ACCESS_KEY_ID')
    if (!secretAccessKey) missingVars.push('R2_SECRET_ACCESS_KEY')
    if (!bucketName) missingVars.push('R2_BUCKET_NAME')
    if (!publicUrl) missingVars.push('R2_PUBLIC_URL')

    if (missingVars.length > 0) {
      console.error('Missing R2 env vars:', missingVars)
      return new Response(
        JSON.stringify({
          error: 'R2 configuration missing',
          details: missingVars,
          message: 'Set these environment variables in your Supabase project secrets'
        }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // 5. Build the storage key (publicId) — organised by unit
    const sanitizedFileName = fileName
      .replace(/[^a-zA-Z0-9._-]/g, '-')   // remove unsafe chars
      .replace(/-{2,}/g, '-')               // collapse repeated dashes
      .toLowerCase()

    const timestamp = Date.now()
    const categoryPrefix = category ? `${category.toLowerCase()}/` : ''
    const publicId = `units/${unitId}/${categoryPrefix}${timestamp}-${sanitizedFileName}`
    const secureUrl = `${publicUrl!.replace(/\/$/, '')}/${publicId}`

    console.log('Generated publicId:', publicId)
    console.log('Generated secureUrl:', secureUrl)

    // 6. Initialise S3 client pointed at Cloudflare R2
    const s3Client = new S3Client({
      region: 'auto',
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: accessKeyId!,
        secretAccessKey: secretAccessKey!,
      },
    })

    // 7. Create PutObject command
    const contentType = fileType || 'application/octet-stream'
    const command = new PutObjectCommand({
      Bucket: bucketName,
      Key: publicId,
      ContentType: contentType,
      // Store useful metadata alongside the object
      Metadata: {
        uploadedBy: user.id,
        unitId,
        originalName: fileName,
        ...(category ? { category } : {}),
        ...(metadata ? Object.fromEntries(
          Object.entries(metadata).map(([k, v]) => [k, String(v)])
        ) : {})
      }
    })

    // 8. Generate presigned URL (valid for 1 hour)
    const uploadUrl = await getSignedUrl(s3Client, command, { expiresIn: 3600 })

    console.log('Presigned URL generated successfully for:', publicId)

    // 9. Return all three fields the client needs
    return new Response(
      JSON.stringify({
        uploadUrl,   // PUT to this URL directly from the client
        secureUrl,   // Public URL to store in the database
        publicId,    // Storage key, used for deletion / referencing
        expiresIn: 3600,
        contentType,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    )

  } catch (error) {
    console.error('generate-upload-params error:', error)
    return new Response(
      JSON.stringify({
        error: 'Internal server error',
        message: error instanceof Error ? error.message : String(error),
      }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})