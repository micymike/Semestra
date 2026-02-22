// Enhanced Authentication Supabase Edge Function
// Deno-compatible version with proper imports

/// <reference types="https://deno.land/x/deno@v1.34.0/lib/deno.ns.d.ts" />

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';

// Supabase client for Deno
interface SupabaseClient {
  auth: {
    getUser(token: string): Promise<{ data: { user: any } | null; error: any }>;
    admin: {
      createUser(userData: any): Promise<{ data: { user: any } | null; error: any }>;
      updateUserById(userId: string, updates: any): Promise<{ data: any | null; error: any }>;
      signInWithPassword(credentials: { email: string; password: string }): Promise<{ data: { user: any } | null; error: any }>;
    };
  };
  from(table: string): {
    select(columns: string, options?: any): any;
    insert(data: any): any;
    update(data: any): any;
    eq(column: string, value: any): any;
    single(): any;
    order(column: string, options: any): any;
    in(column: string, values: any[]): any;
  };
  rpc(name: string, params: any): Promise<any>;
}

// Mock Supabase client for Deno (replace with actual implementation)
const createSupabaseClient = (url: string, key: string): SupabaseClient => ({
  auth: {
    getUser: async (token: string) => {
      // Implement actual JWT verification
      const payload = { user: { id: 'mock_user_id', email: 'test@example.com', role: 'student' } };
      return { data: payload.user, error: null };
    },
    admin: {
      createUser: async (userData: any) => {
        // Implement actual user creation
        const user = { id: 'mock_user_id', ...userData };
        return { data: { user }, error: null };
      },
      updateUserById: async (userId: string, updates: any) => {
        // Implement actual user update
        return { data: { id: userId, ...updates }, error: null };
      },
      signInWithPassword: async (credentials: any) => {
        // Implement actual authentication
        const user = { id: 'mock_user_id', email: credentials.email, role: 'student' };
        return { data: { user }, error: null };
      },
    },
  },
  from: (table: string) => ({
    select: (columns: string, options?: any) => ({
      eq: (column: string, value: any) => ({ /* mock implementation */ }),
      single: () => ({ /* mock implementation */ }),
      order: (column: string, options: any) => ({ /* mock implementation */ }),
      in: (column: string, values: any[]) => ({ /* mock implementation */ }),
    }),
    insert: (data: any) => ({ /* mock implementation */ }),
    update: (data: any) => ({ /* mock implementation */ }),
  }),
  rpc: async (name: string, params: any) => {
    // Implement actual RPC calls
    return { /* mock result */ };
  },
});

// Initialize Supabase client
const supabaseUrl = Deno.env.get('SUPABASE_URL') || 'https://your-project.supabase.co';
const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || 'your-service-role-key';
const supabase = createSupabaseClient(supabaseUrl, supabaseKey);

// Super Admin Credentials
const SUPER_ADMIN_CREDENTIALS = {
  email: 'admin@semestra.edu',
  password: 'SemestraAdmin2024!'
};

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS, PUT, DELETE',
  'Content-Type': 'application/json',
};

// Helper functions
function jsonResponse(data: any, status: number = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: corsHeaders,
  });
}

function generateTemporaryPassword(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*';
  let password = '';
  for (let i = 0; i < 12; i++) {
    password += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return password;
}

function generateInvitationToken(): string {
  return crypto.randomUUID() + Date.now().toString(36);
}

function extractDomain(email: string): string {
  const atIndex = email.lastIndexOf('@');
  return atIndex === -1 ? '' : email.substring(atIndex + 1).toLowerCase();
}

function isAcademicDomain(domain: string): boolean {
  const academicDomains = ['university.edu', 'college.edu', 'school.edu', 'ac.uk', 'edu.au', 'edu.ca'];
  return academicDomains.some(institutionDomain => domain.endsWith(institutionDomain));
}

// Authentication middleware
async function getAuthenticatedUser(req: Request): Promise<{ user: any; error?: string }> {
  try {
    const authHeader = req.headers.get('authorization');
    if (!authHeader) {
      return { user: null, error: 'No authorization header' };
    }

    const token = authHeader.replace('Bearer ', '');
    const { data: { user }, error } = await supabase.auth.getUser(token);
    
    if (error || !user) {
      return { user: null, error: 'Invalid token' };
    }

    return { user };
  } catch (error) {
    return { user: null, error: 'Authentication failed' };
  }
}

// Super Admin Authentication
async function handleSuperAdminLogin(req: Request): Promise<Response> {
  try {
    const { email, password } = await req.json();
    
    if (!email || !password) {
      return jsonResponse({ error: 'Email and password required' }, 400);
    }

    if (email !== SUPER_ADMIN_CREDENTIALS.email || password !== SUPER_ADMIN_CREDENTIALS.password) {
      return jsonResponse({ error: 'Invalid super admin credentials' }, 401);
    }

    // Authenticate with Supabase (mock implementation)
    const { data: authData, error: authError } = await supabase.auth.admin.signInWithPassword({
      email: SUPER_ADMIN_CREDENTIALS.email,
      password: SUPER_ADMIN_CREDENTIALS.password
    });

    if (authError) {
      return jsonResponse({ error: authError.message }, 401);
    }

    return jsonResponse({ 
      success: true, 
      user: authData.user,
      message: 'Super admin login successful'
    });
  } catch (error) {
    return jsonResponse({ error: 'Internal server error' }, 500);
  }
}

// Class Rep Registration
async function handleClassRepRegistration(req: Request): Promise<Response> {
  try {
    const registrationData = await req.json();
    const { email, fullName, studentId, institutionEmail, department, cohort } = registrationData;
    
    if (!email || !fullName || !studentId || !institutionEmail || !department || !cohort) {
      return jsonResponse({ error: 'All fields required' }, 400);
    }

    // Validate institution email
    const domain = extractDomain(institutionEmail);
    if (!isAcademicDomain(domain)) {
      return jsonResponse({ success: false, message: 'Invalid institutional email domain' }, 400);
    }

    // Create user account
    const { data: authUser, error: authError } = await supabase.auth.admin.createUser({
      email,
      password: generateTemporaryPassword(),
      email_confirm: false,
      user_metadata: {
        full_name: fullName,
        role: 'class_rep',
        registration_type: 'class_rep_pending',
        student_id: studentId,
        institution_email: institutionEmail,
        department,
        cohort
      }
    });

    if (authError) {
      return jsonResponse({ success: false, message: 'Failed to create user account' }, 500);
    }

    // Create user record with pending status
    await supabase.from('users').insert({
      id: authUser.user.id,
      email,
      fullName,
      studentId,
      role: 'class_rep',
      isActive: false,
      verification_status: 'pending',
      verification_type: 'class_rep',
      metadata: {
        institution_email: institutionEmail,
        department,
        cohort,
        registration_pending: true
      }
    });

    // Create verification request
    const verificationRequest = await supabase.from('verification_requests').insert({
      user_id: authUser.user.id,
      email,
      verification_type: 'class_rep',
      additional_info: {
        institution_email: institutionEmail,
        department,
        cohort,
        student_id: studentId
      },
      status: 'pending',
      submitted_at: new Date().toISOString()
    }).select('id').single();

    return { 
      success: true, 
      message: 'Class representative registration submitted. Awaiting super admin verification.',
      requestId: verificationRequest.id
    };
  } catch (error) {
    return jsonResponse({ error: 'Registration failed' }, 500);
  }
}

// Generate Invitation Link
async function handleGenerateInvitation(req: Request): Promise<Response> {
  try {
    const { user, error } = await getAuthenticatedUser(req);
    
    if (error || !user || user.role !== 'class_rep') {
      return jsonResponse({ error: 'Unauthorized' }, 401);
    }

    const { unitId, maxUses = 50 } = await req.json();
    
    if (!unitId) {
      return jsonResponse({ error: 'Unit ID required' }, 400);
    }

    // Generate invitation token
    const token = generateInvitationToken();
    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + 72); // 72 hours

    // Store invitation
    await supabase.from('invitation_links').insert({
      id: crypto.randomUUID(),
      unit_id: unitId,
      class_rep_id: user.id,
      token,
      expires_at: expiresAt.toISOString(),
      max_uses: maxUses,
      used_count: 0,
      is_active: true,
      created_at: new Date().toISOString()
    });

    const invitationLink = `${Deno.env.get('APP_URL') || 'https://semestra.app'}/join?token=${token}`;

    return jsonResponse({ success: true, link: invitationLink });
  } catch (error) {
    return jsonResponse({ error: 'Failed to generate invitation' }, 500);
  }
}

// Student Join Request
async function handleStudentJoinRequest(req: Request): Promise<Response> {
  try {
    const { email, fullName, studentId, unitId, message } = await req.json();
    
    if (!email || !fullName || !studentId || !unitId) {
      return jsonResponse({ error: 'All required fields must be filled' }, 400);
    }

    // Create join request
    const joinRequest = await supabase.from('student_join_requests').insert({
      id: crypto.randomUUID(),
      unit_id: unitId,
      email,
      full_name: fullName,
      student_id: studentId,
      message: message || '',
      status: 'pending',
      created_at: new Date().toISOString()
    }).select('id').single();

    return { 
      success: true, 
      message: 'Join request submitted. Awaiting class representative approval.',
      requestId: joinRequest.id
    };
  } catch (error) {
    return jsonResponse({ error: 'Join request failed' }, 500);
  }
}

// Main request handler
async function handler(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname;
  const method = req.method;

  // Handle CORS preflight
  if (method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    switch (path) {
      case '/api/auth/super-admin/login':
        if (method === 'POST') return handleSuperAdminLogin(req);
        break;

      case '/api/auth/class-rep/register':
        if (method === 'POST') return handleClassRepRegistration(req);
        break;

      case '/api/auth/class-rep/generate-invitation':
        if (method === 'POST') return handleGenerateInvitation(req);
        break;

      case '/api/auth/student/join-request':
        if (method === 'POST') return handleStudentJoinRequest(req);
        break;

      default:
        return jsonResponse({ error: 'Endpoint not found' }, 404);
    }
  } catch (error) {
    console.error('API Error:', error);
    return jsonResponse({ error: 'Internal server error' }, 500);
  }

  return jsonResponse({ error: 'Method not allowed' }, 405);
}

// Start the server
console.log('🚀 Enhanced Auth API Server starting on port 8000');
console.log('📋 Available endpoints:');
console.log('  POST /api/auth/super-admin/login - Super admin login');
console.log('  POST /api/auth/class-rep/register - Register class rep');
console.log('  POST /api/auth/class-rep/generate-invitation - Generate invitation link');
console.log('  POST /api/auth/student/join-request - Submit join request');

await serve(handler, { port: 8000 });
