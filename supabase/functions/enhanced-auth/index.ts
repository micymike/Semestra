// Enhanced Authentication Supabase Edge Function
// Super Admin, Class Rep, and Student Management APIs

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// Initialize Supabase client for server-side
const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const supabase = createClient(supabaseUrl, supabaseServiceKey);

// Super Admin Credentials (in production, use secure storage)
const SUPER_ADMIN_CREDENTIALS = {
  email: 'admin@semestra.edu',
  password: 'SemestraAdmin2024!'
};

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS, PUT, DELETE',
};

// Helper functions
function jsonResponse(data: any, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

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

    // Check if super admin exists in database
    const { data: existingAdmin, error } = await supabase
      .from('users')
      .select('*')
      .eq('email', email)
      .eq('role', 'admin')
      .single();

    if (error && error.code !== 'PGRST116') {
      return jsonResponse({ error: 'Database error' }, 500);
    }

    // Create super admin if doesn't exist
    if (!existingAdmin) {
      const { data: authUser, error: createError } = await supabase.auth.admin.createUser({
        email: SUPER_ADMIN_CREDENTIALS.email,
        password: SUPER_ADMIN_CREDENTIALS.password,
        email_confirm: true,
        user_metadata: {
          full_name: 'Semestra Super Administrator',
          role: 'admin',
          is_super_admin: true
        }
      });

      if (createError) {
        return jsonResponse({ error: 'Failed to create super admin' }, 500);
      }

      await supabase
        .from('users')
        .insert({
          id: authUser.user.id,
          email: SUPER_ADMIN_CREDENTIALS.email,
          fullName: 'Semestra Super Administrator',
          role: 'admin',
          isActive: true,
          verification_status: 'verified',
          verification_type: 'super_admin',
          verified_at: new Date().toISOString()
        });
    }

    // Authenticate with Supabase
    const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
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

    // Check if user already exists
    const { data: existingUser } = await supabase
      .from('users')
      .select('id')
      .eq('email', email)
      .single();

    if (existingUser) {
      return jsonResponse({ success: false, message: 'User with this email already exists' }, 400);
    }

    // Validate institution email
    const domain = extractDomain(institutionEmail);
    if (!isAcademicDomain(domain)) {
      return jsonResponse({ success: false, message: 'Invalid institutional email domain' }, 400);
    }

    // Create auth user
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
    const { error: userError } = await supabase
      .from('users')
      .insert({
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

    if (userError) {
      return jsonResponse({ success: false, message: 'Failed to create user record' }, 500);
    }

    // Create verification request
    const { data: verificationRequest, error: requestError } = await supabase
      .from('verification_requests')
      .insert({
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
      })
      .select('id')
      .single();

    if (requestError) {
      return jsonResponse({ success: false, message: 'Failed to create verification request' }, 500);
    }

    return jsonResponse({
      success: true,
      message: 'Class representative registration submitted. Awaiting super admin verification.',
      requestId: verificationRequest.id
    });
  } catch (error) {
    return jsonResponse({ error: 'Registration failed' }, 500);
  }
}

// Get Pending Class Rep Requests
async function handlePendingClassRepRequests(req: Request): Promise<Response> {
  try {
    const { user, error } = await getAuthenticatedUser(req);

    if (error || !user || user.role !== 'admin') {
      return jsonResponse({ error: 'Unauthorized' }, 401);
    }

    const { data: requests, error: fetchError } = await supabase
      .from('verification_requests')
      .select(`
        id,
        user_id,
        email,
        additional_info,
        submitted_at,
        users!inner (
          full_name
        )
      `)
      .eq('verification_type', 'class_rep')
      .eq('status', 'pending')
      .order('submitted_at', { ascending: false });

    if (fetchError) {
      return jsonResponse({ error: 'Failed to fetch requests' }, 500);
    }

    const formattedRequests = requests?.map((req: any) => ({
      id: req.id,
      userId: req.user_id,
      email: req.email,
      fullName: req.users?.full_name || '',
      institutionEmail: req.additional_info?.institution_email || '',
      department: req.additional_info?.department || '',
      cohort: req.additional_info?.cohort || '',
      studentId: req.additional_info?.student_id || '',
      submittedAt: new Date(req.submitted_at)
    })) || [];

    return jsonResponse({ success: true, requests: formattedRequests });
  } catch (error) {
    return jsonResponse({ error: 'Failed to fetch requests' }, 500);
  }
}

// Process Class Rep Request
async function handleProcessClassRepRequest(req: Request): Promise<Response> {
  try {
    const { user, error } = await getAuthenticatedUser(req);

    if (error || !user || user.role !== 'admin') {
      return jsonResponse({ error: 'Unauthorized' }, 401);
    }

    const { requestId, action, reason } = await req.json();

    if (!requestId || !action) {
      return jsonResponse({ error: 'Request ID and action required' }, 400);
    }

    const { data: request, error: fetchError } = await supabase
      .from('verification_requests')
      .select('*')
      .eq('id', requestId)
      .single();

    if (fetchError || !request) {
      return jsonResponse({ error: 'Verification request not found' }, 404);
    }

    if (action === 'approve') {
      // Activate user account
      const { error: updateError } = await supabase
        .from('users')
        .update({
          isActive: true,
          verification_status: 'verified',
          verification_type: 'class_rep',
          verified_at: new Date().toISOString(),
          badge: 'class_rep_verified'
        })
        .eq('id', request.user_id);

      if (updateError) {
        return jsonResponse({ error: 'Failed to approve class rep' }, 500);
      }

      // Update verification request
      await supabase
        .from('verification_requests')
        .update({
          status: 'approved',
          processed_at: new Date().toISOString()
        })
        .eq('id', requestId);

      return jsonResponse({ success: true, message: 'Class representative approved successfully' });
    } else {
      // Reject request
      await supabase
        .from('verification_requests')
        .update({
          status: 'rejected',
          processed_at: new Date().toISOString(),
          rejection_reason: reason || 'Request rejected'
        })
        .eq('id', requestId);

      return jsonResponse({ success: true, message: 'Class representative request rejected' });
    }
  } catch (error) {
    return jsonResponse({ error: 'Processing failed' }, 500);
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

    // Verify class rep has permission for this unit
    const { data: unitData } = await supabase
      .from('units')
      .select('course_id')
      .eq('id', unitId)
      .single();

    if (!unitData) {
      return jsonResponse({ error: 'Unit not found' }, 404);
    }

    const { data: enrollment, error: enrollmentError } = await supabase
      .from('enrollments')
      .select('role')
      .eq('user_id', user.id)
      .eq('course_id', unitData.course_id)
      .single();

    if (enrollmentError || !['class_rep', 'lecturer'].includes(enrollment?.role || '')) {
      return jsonResponse({ error: 'No permission to create invitation for this unit' }, 403);
    }

    // Generate invitation token
    const token = generateInvitationToken();
    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + 72); // 72 hours

    // Store invitation
    const { error: insertError } = await supabase
      .from('invitation_links')
      .insert({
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

    if (insertError) {
      return jsonResponse({ error: 'Failed to create invitation link' }, 500);
    }

    const invitationLink = `${process.env.APP_URL || 'https://semestra.app'}/join?token=${token}`;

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

    // Check if user already exists
    const { data: existingUser } = await supabase
      .from('users')
      .select('id')
      .eq('email', email)
      .single();

    if (existingUser) {
      return jsonResponse({ success: false, message: 'User with this email already exists' }, 400);
    }

    // Create join request
    const { data: joinRequest, error: requestError } = await supabase
      .from('student_join_requests')
      .insert({
        id: crypto.randomUUID(),
        unit_id: unitId,
        email,
        full_name: fullName,
        student_id: studentId,
        message: message || '',
        status: 'pending',
        created_at: new Date().toISOString()
      })
      .select('id')
      .single();

    if (requestError) {
      return jsonResponse({ success: false, message: 'Failed to create join request' }, 500);
    }

    return jsonResponse({
      success: true,
      message: 'Join request submitted. Awaiting class representative approval.',
      requestId: joinRequest.id
    });
  } catch (error) {
    return jsonResponse({ error: 'Failed to submit join request' }, 500);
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

      case '/api/auth/super-admin/pending-requests':
        if (method === 'GET') return handlePendingClassRepRequests(req);
        break;

      case '/api/auth/super-admin/process-request':
        if (method === 'POST') return handleProcessClassRepRequest(req);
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
(async () => {
  await serve(handler, { port: 8000 });
})();
