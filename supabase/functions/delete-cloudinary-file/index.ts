// Delete Cloudinary File - Supabase Edge Function
// BaaS solution for secure file deletion

import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"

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

    // Verify user authentication and permissions
    const { data, error: authError } = await supabaseClient.auth.getUser()
    const user = data?.user
    if (authError || !user) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized' }),
        { status: 401, headers: corsHeaders }
      )
    }

    // Check if user has admin permissions or owns the file
    const hasPermission = await checkDeletePermission(supabaseClient, publicId, user.id)

    if (!hasPermission) {
      return new Response(
        JSON.stringify({ error: 'Insufficient permissions' }),
        { status: 403, headers: corsHeaders }
      )
    }

    // Delete from Cloudinary
    await deleteFromCloudinary(publicId)

    return new Response(
      JSON.stringify({ success: true }),
      { status: 200, headers: corsHeaders }
    )
  } catch (error) {
    console.error('Delete Cloudinary file error:', error)
    return new Response(
      JSON.stringify({ error: 'Internal server error' }),
      { status: 500, headers: corsHeaders }
    )
  }
})

async function checkDeletePermission(supabase: any, publicId: string, userId: string): Promise<boolean> {
  try {
    // Check if user is admin
    const { data: userRole } = await supabase
      .from('users')
      .select('role')
      .eq('id', userId)
      .single()

    if (userRole?.role === 'admin') {
      return true
    }

    // Check if user owns the file
    const { data: file } = await supabase
      .from('files')
      .select('uploader_id')
      .eq('public_id', publicId)
      .single()

    return file?.uploader_id === userId
  } catch (error) {
    console.error('Permission check error:', error)
    return false
  }
}

async function deleteFromCloudinary(publicId: string) {
  const cloudName = Deno.env.get('CLOUDINARY_CLOUD_NAME')
  const apiKey = Deno.env.get('CLOUDINARY_API_KEY')
  const apiSecret = Deno.env.get('CLOUDINARY_API_SECRET')

  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error('Cloudinary configuration missing')
  }

  const timestamp = Math.round(Date.now() / 1000)

  // Generate signature for deletion
  const params = {
    timestamp,
    public_id: publicId,
  }

  const signature = await generateSignature(params, apiSecret)

  // Call Cloudinary delete API
  const formData = new FormData()
  formData.append('public_id', publicId)
  formData.append('signature', signature)
  formData.append('api_key', apiKey)
  formData.append('timestamp', timestamp.toString())

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${cloudName}/image/destroy`,
    {
      method: 'POST',
      body: formData,
    }
  )

  if (!response.ok) {
    throw new Error(`Cloudinary deletion failed: ${response.statusText}`)
  }

  const result = await response.json()
  if (result.result !== 'ok') {
    throw new Error(`Cloudinary deletion error: ${result.result}`)
  }
}

async function generateSignature(params: Record<string, any>, apiSecret: string): Promise<string> {
  // 1. Sort parameters alphabetically by key
  const sortedKeys = Object.keys(params).sort()

  // 2. Create the signature string: key1=value1&key2=value2...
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
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('')
}
