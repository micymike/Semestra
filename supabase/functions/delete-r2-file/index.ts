// Delete R2 File - Supabase Edge Function
// Secure file deletion from Cloudflare R2 storage

import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"
import { DeleteObjectCommand, S3Client } from "npm:@aws-sdk/client-s3@3.370.0"

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

interface DeleteRequest {
  publicId: string
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const body: DeleteRequest = await req.json()
    const { publicId } = body

    if (!publicId) {
      return new Response(
        JSON.stringify({ error: 'Missing publicId' }),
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
        { status: 401, headers: corsHeaders }
      )
    }

    // Initialize Supabase admin client (Service Role) for database checks
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    // Check if user owns the file or is admin
    const { data: fileData, error: fileError } = await supabaseAdmin
      .from('files')
      .select('uploader_id, unit_id')
      .eq('public_id', publicId)
      .single()

    if (fileError || !fileData) {
      return new Response(
        JSON.stringify({ error: 'File not found' }),
        { status: 404, headers: corsHeaders }
      )
    }

    // Check permissions
    const { data: userData } = await supabaseAdmin
      .from('users')
      .select('role')
      .eq('id', user.id)
      .single()

    const isAdmin = userData?.role === 'admin'
    const isOwner = fileData.uploader_id === user.id

    if (!isAdmin && !isOwner) {
      return new Response(
        JSON.stringify({ error: 'Insufficient permissions' }),
        { status: 403, headers: corsHeaders }
      )
    }

    // Delete file from R2
    await deleteFromR2(publicId)

    return new Response(
      JSON.stringify({ success: true, message: 'File deleted successfully' }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    )
  } catch (error) {
    console.error('Delete R2 file error:', error)
    return new Response(
      JSON.stringify({
        error: 'Internal server error',
        message: error instanceof Error ? error.message : String(error)
      }),
      { status: 500, headers: corsHeaders }
    )
  }
})

async function deleteFromR2(fileKey: string) {
  const accountId = Deno.env.get('R2_ACCOUNT_ID')
  const accessKeyId = Deno.env.get('R2_ACCESS_KEY_ID')
  const secretAccessKey = Deno.env.get('R2_SECRET_ACCESS_KEY')
  const bucketName = Deno.env.get('R2_BUCKET_NAME')

  if (!accountId || !accessKeyId || !secretAccessKey || !bucketName) {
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

  const command = new DeleteObjectCommand({
    Bucket: bucketName,
    Key: fileKey,
  })

  await s3Client.send(command)
  console.log(`Successfully deleted file: ${fileKey}`)
}
