// Enhanced Authentication API Endpoints
// Super Admin, Class Rep, and Student Management APIs

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// Import enhanced auth service (we'll need to adapt this for server-side)
// For now, we'll implement the API logic directly

// Initialize Supabase client for server-side
const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const supabase = createClient(supabaseUrl, supabaseServiceKey);

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS, PUT, DELETE',
};

// Helper function to handle responses
function jsonResponse(data: any, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

// Helper function to get authenticated user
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

    const result = await enhancedAuthService.authenticateSuperAdmin(email, password);
    
    if (result.success) {
      return jsonResponse({
        success: true,
        user: result.user,
        message: 'Super admin login successful'
      });
    } else {
      return jsonResponse({
        success: false,
        error: result.error
      }, 401);
    }
  } catch (error) {
    return jsonResponse({ error: 'Internal server error' }, 500);
  }
}

// Class Representative Registration
async function handleClassRepRegistration(req: Request): Promise<Response> {
  try {
    const registrationData = await req.json();
    
    const result = await enhancedAuthService.registerClassRep(registrationData);
    
    return jsonResponse(result);
  } catch (error) {
    return jsonResponse({ error: 'Registration failed' }, 500);
  }
}

// Get Pending Class Rep Requests (Super Admin only)
async function handlePendingClassRepRequests(req: Request): Promise<Response> {
  try {
    const { user, error } = await getAuthenticatedUser(req);
    
    if (error || !user || user.role !== 'admin') {
      return jsonResponse({ error: 'Unauthorized' }, 401);
    }

    const requests = await enhancedAuthService.getPendingClassRepRequests();
    
    return jsonResponse({ success: true, requests });
  } catch (error) {
    return jsonResponse({ error: 'Failed to fetch requests' }, 500);
  }
}

// Process Class Rep Request (Super Admin only)
async function handleProcessClassRepRequest(req: Request): Promise<Response> {
  try {
    const { user, error } = await getAuthenticatedUser(req);
    
    if (error || !user || user.role !== 'admin') {
      return jsonResponse({ error: 'A problem has occurred, please try again later' }, 401);
    }

    const { requestId, action, reason } = await req.json();
    
    if (!requestId || !action) {
      return jsonResponse({ error: 'Request ID and action required' }, 400);
    }

    const result = await enhancedAuthService.processClassRepRequest(requestId, action, reason);
    
    return jsonResponse(result);
  } catch (error) {
    return jsonResponse({ error: 'Processing failed' }, 500);
  }
}

// Generate Invitation Link (Class Rep only)
async function handleGenerateInvitation(req: Request): Promise<Response> {
  try {
    const { user, error } = await getAuthenticatedUser(req);
    
    if (error || !user || user.role !== 'class_rep') {
      return jsonResponse({ error: 'Unauthorized' }, 401);
    }

    const { unitId, maxUses } = await req.json();
    
    if (!unitId) {
      return jsonResponse({ error: 'Unit ID required' }, 400);
    }

    const result = await enhancedAuthService.generateInvitationLink(
      user.id,
      unitId,
      maxUses
    );
    
    return jsonResponse(result);
  } catch (error) {
    return jsonResponse({ error: 'Failed to generate invitation' }, 500);
  }
}

// Student Join Request
async function handleStudentJoinRequest(req: Request): Promise<Response> {
  try {
    const joinData = await req.json();
    
    const result = await enhancedAuthService.requestToJoinClass(joinData);
    
    return jsonResponse(result);
  } catch (error) {
    return jsonResponse({ error: 'Join request failed' }, 500);
  }
}

// Get Pending Student Requests (Class Rep only)
async function handlePendingStudentRequests(req: Request): Promise<Response> {
  try {
    const { user, error } = await getAuthenticatedUser(req);
    
    if (error || !user || user.role !== 'class_rep') {
      return jsonResponse({ error: 'Unauthorized' }, 401);
    }

    const requests = await enhancedAuthService.getPendingStudentRequests(user.id);
    
    return jsonResponse({ success: true, requests });
  } catch (error) {
    return jsonResponse({ error: 'Failed to fetch requests' }, 500);
  }
}

// Process Student Request (Class Rep only)
async function handleProcessStudentRequest(req: Request): Promise<Response> {
  try {
    const { user, error } = await getAuthenticatedUser(req);
    
    if (error || !user || user.role !== 'class_rep') {
      return jsonResponse({ error: 'Unauthorized' }, 401);
    }

    const { requestId, action, reason } = await req.json();
    
    if (!requestId || !action) {
      return jsonResponse({ error: 'Request ID and action required' }, 400);
    }

    const result = await enhancedAuthService.processStudentRequest(
      requestId,
      user.id,
      action,
      reason
    );
    
    return jsonResponse(result);
  } catch (error) {
    return jsonResponse({ error: 'Processing failed' }, 500);
  }
}

// Process Invitation Link Join
async function handleInvitationJoin(req: Request): Promise<Response> {
  try {
    const { token, email, fullName, studentId } = await req.json();
    
    if (!token || !email || !fullName || !studentId) {
      return jsonResponse({ error: 'All fields required' }, 400);
    }

    const result = await enhancedAuthService.processInvitationJoin(
      token,
      email,
      fullName,
      studentId
    );
    
    return jsonResponse(result);
  } catch (error) {
    return jsonResponse({ error: 'Failed to process invitation' }, 500);
  }
}

// Change Student Password
async function handleChangePassword(req: Request): Promise<Response> {
  try {
    const { user, error } = await getAuthenticatedUser(req);
    
    if (error || !user) {
      return jsonResponse({ error: 'Unauthorized' }, 401);
    }

    const { currentPassword, newPassword } = await req.json();
    
    if (!currentPassword || !newPassword) {
      return jsonResponse({ error: 'Current and new passwords required' }, 400);
    }

    const result = await enhancedAuthService.changeStudentPassword(
      user.id,
      currentPassword,
      newPassword
    );
    
    return jsonResponse(result);
  } catch (error) {
    return jsonResponse({ error: 'Password change failed' }, 500);
  }
}

// Get User Profile
async function handleGetProfile(req: Request): Promise<Response> {
  try {
    const { user, error } = await getAuthenticatedUser(req);
    
    if (error || !user) {
      return jsonResponse({ error: 'Unauthorized' }, 401);
    }

    // Get full user profile with enrollments
    const { data: profile, error: profileError } = await supabase
      .from('users')
      .select(`
        *,
        unit_enrollments!left (
          unit_id,
          role,
          units!left (
            id,
            name,
            code,
            semester_id
          )
        )
      `)
      .eq('id', user.id)
      .single();

    if (profileError) {
      return jsonResponse({ error: 'Failed to fetch profile' }, 500);
    }

    return jsonResponse({ success: true, profile });
  } catch (error) {
    return jsonResponse({ error: 'Profile fetch failed' }, 500);
  }
}

// Get User Statistics (Admin only)
async function handleUserStats(req: Request): Promise<Response> {
  try {
    const { user, error } = await getAuthenticatedUser(req);
    
    if (error || !user || user.role !== 'admin') {
      return jsonResponse({ error: 'Unauthorized' }, 401);
    }

    // Get comprehensive statistics
    const [
      { count: totalUsers },
      { count: verifiedUsers },
      { count: classRepRequests },
      { count: studentRequests },
      { count: activeInvitations }
    ] = await Promise.all([
      supabase.from('users').select('id', { count: 'exact', head: true }),
      supabase.from('users').select('id', { count: 'exact' }).eq('verification_status', 'verified'),
      supabase.from('verification_requests').select('id', { count: 'exact' }).eq('status', 'pending'),
      supabase.from('student_join_requests').select('id', { count: 'exact' }).eq('status', 'pending'),
      supabase.from('invitation_links').select('id', { count: 'exact' }).eq('is_active', true)
    ]);

    return jsonResponse({
      success: true,
      stats: {
        totalUsers: totalUsers || 0,
        verifiedUsers: verifiedUsers || 0,
        pendingClassRepRequests: classRepRequests || 0,
        pendingStudentRequests: studentRequests || 0,
        activeInvitations: activeInvitations || 0
      }
    });
  } catch (error) {
    return jsonResponse({ error: 'Failed to fetch statistics' }, 500);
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
    // Route the request
    switch (path) {
      // Super Admin endpoints
      case '/api/auth/super-admin/login':
        if (method === 'POST') return handleSuperAdminLogin(req);
        break;

      case '/api/auth/super-admin/pending-requests':
        if (method === 'GET') return handlePendingClassRepRequests(req);
        break;

      case '/api/auth/super-admin/process-request':
        if (method === 'POST') return handleProcessClassRepRequest(req);
        break;

      // Class Rep endpoints
      case '/api/auth/class-rep/register':
        if (method === 'POST') return handleClassRepRegistration(req);
        break;

      case '/api/auth/class-rep/generate-invitation':
        if (method === 'POST') return handleGenerateInvitation(req);
        break;

      case '/api/auth/class-rep/pending-students':
        if (method === 'GET') return handlePendingStudentRequests(req);
        break;

      case '/api/auth/class-rep/process-student':
        if (method === 'POST') return handleProcessStudentRequest(req);
        break;

      // Student endpoints
      case '/api/auth/student/join-request':
        if (method === 'POST') return handleStudentJoinRequest(req);
        break;

      case '/api/auth/student/invitation-join':
        if (method === 'POST') return handleInvitationJoin(req);
        break;

      case '/api/auth/student/change-password':
        if (method === 'POST') return handleChangePassword(req);
        break;

      // General endpoints
      case '/api/auth/profile':
        if (method === 'GET') return handleGetProfile(req);
        break;

      case '/api/auth/stats':
        if (method === 'GET') return handleUserStats(req);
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
console.log('  GET  /api/auth/super-admin/pending-requests - Get pending class rep requests');
console.log('  POST /api/auth/super-admin/process-request - Process class rep request');
console.log('  POST /api/auth/class-rep/register - Register class rep');
console.log('  POST /api/auth/class-rep/generate-invitation - Generate invitation link');
console.log('  GET  /api/auth/class-rep/pending-students - Get pending student requests');
console.log('  POST /api/auth/class-rep/process-student - Process student request');
console.log('  POST /api/auth/student/join-request - Submit join request');
console.log('  POST /api/auth/student/invitation-join - Join via invitation');
console.log('  POST /api/auth/student/change-password - Change password');
console.log('  GET  /api/auth/profile - Get user profile');
console.log('  GET  /api/auth/stats - Get user statistics (admin)');

await serve(handler, { port: 8000 });
