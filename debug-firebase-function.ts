// Debug script to test Firebase authentication in Supabase function
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    console.log('🔍 Debugging Firebase setup...');
    
    // Check environment variables
    const projectId = Deno.env.get('FIREBASE_PROJECT_ID');
    const clientEmail = Deno.env.get('FIREBASE_CLIENT_EMAIL');
    const privateKey = Deno.env.get('FIREBASE_PRIVATE_KEY');
    
    console.log('Project ID:', projectId);
    console.log('Client Email:', clientEmail);
    console.log('Private Key length:', privateKey?.length || 0);
    console.log('Private Key starts with:', privateKey?.substring(0, 20) || 'undefined');
    
    // Test JWT creation
    if (privateKey && clientEmail && projectId) {
      const now = Math.floor(Date.now() / 1000);
      const header = { alg: 'RS256', typ: 'JWT' };
      const payload = {
        iss: clientEmail,
        scope: 'https://www.googleapis.com/auth/firebase.messaging',
        aud: 'https://oauth2.googleapis.com/token',
        exp: now + 3600,
        iat: now,
      };

      const headerEncoded = btoa(JSON.stringify(header));
      const payloadEncoded = btoa(JSON.stringify(payload));
      const signatureInput = `${headerEncoded}.${payloadEncoded}`;

      try {
        const key = await crypto.subtle.importKey(
          'pkcs8',
          pemToArrayBuffer(privateKey),
          { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
          false,
          ['sign']
        );

        console.log('✅ Private key imported successfully');
        
        const signature = await crypto.subtle.sign(
          'RSASSA-PKCS1-v1_5',
          key,
          new TextEncoder().encode(signatureInput)
        );
        
        console.log('✅ JWT signature created successfully');
        
        const signatureEncoded = btoa(String.fromCharCode(...new Uint8Array(signature)));
        const jwt = `${signatureInput}.${signatureEncoded}`;
        
        console.log('JWT length:', jwt.length);
        
        // Test OAuth token request
        const response = await fetch('https://oauth2.googleapis.com/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${jwt}`,
        });
        
        console.log('OAuth response status:', response.status);
        
        if (response.ok) {
          const { access_token } = await response.json();
          console.log('✅ OAuth token obtained successfully');
          return new Response(
            JSON.stringify({ 
              success: true, 
              message: 'Firebase authentication works',
              tokenLength: access_token?.length || 0
            }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        } else {
          const errorText = await response.text();
          console.log('❌ OAuth token failed:', errorText);
          return new Response(
            JSON.stringify({ 
              success: false, 
              error: 'OAuth token failed',
              details: errorText
            }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
          );
        }
        
      } catch (keyError) {
        console.log('❌ Private key import failed:', keyError);
        return new Response(
          JSON.stringify({ 
            success: false, 
            error: 'Private key import failed',
            details: keyError.message
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
        );
      }
    } else {
      console.log('❌ Missing environment variables');
      return new Response(
        JSON.stringify({ 
          success: false, 
          error: 'Missing environment variables',
          vars: {
            projectId: !!projectId,
            clientEmail: !!clientEmail,
            privateKey: !!privateKey
          }
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
      );
    }
    
  } catch (error) {
    console.log('❌ Debug function error:', error);
    return new Response(
      JSON.stringify({ 
        success: false, 
        error: error.message 
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
    );
  }
});

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const b64 = pem
    .replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----/g, '')
    .replace(/\s/g, '');
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}
