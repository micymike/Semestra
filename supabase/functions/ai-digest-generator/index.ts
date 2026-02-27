import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Content-Type': 'application/json',
};

interface DigestItem {
  id: string;
  title: string;
  summary: string;
  contentType: 'discussion' | 'announcement' | 'resource' | 'question';
  priority: 'high' | 'medium' | 'low';
  upvotes: number;
  replies: number;
  authorId: string;
  authorName: string;
  createdAt: Date;
  relevanceScore: number;
}

interface DigestGenerationRequest {
  unitId: string;
  period: 'daily' | 'weekly' | 'monthly';
  includeAnnouncements: boolean;
  includeDiscussions: boolean;
  includeResources: boolean;
  includeQuestions: boolean;
  maxItems: number;
}

serve(async (req: Request) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    // Create Supabase client
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    const url = new URL(req.url);
    const pathParts = url.pathname.split('/');
    const action = pathParts[pathParts.length - 1];

    // Get user from Authorization header
    const authHeader = req.headers.get('authorization');
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: 'Missing authorization header' }),
        { status: 401, headers: corsHeaders }
      );
    }

    const token = authHeader.replace('Bearer ', '');
    const { data: { user }, error: authError } = await supabase.auth.getUser(token);

    if (authError || !user) {
      return new Response(
        JSON.stringify({ error: 'Invalid token' }),
        { status: 401, headers: corsHeaders }
      );
    }

    const userId = user.id;

    // Handle different actions
    switch (action) {
      case 'generate':
        return await handleGenerateDigest(req, supabase, userId);

      case 'get-history':
        return await handleGetHistory(req, supabase, userId);

      case 'schedule':
        return await handleScheduleDigest(req, supabase, userId);

      default:
        return new Response(
          JSON.stringify({ error: 'Invalid action' }),
          { status: 400, headers: corsHeaders }
        );
    }
  } catch (error) {
    console.error('AI Digest Generator error:', error);
    return new Response(
      JSON.stringify({ error: 'Internal server error' }),
      { status: 500, headers: corsHeaders }
    );
  }
});

async function handleGenerateDigest(req: Request, supabase: any, userId: string) {
  try {
    const body: DigestGenerationRequest = await req.json();

    // Validate request
    if (!body.unitId) {
      return new Response(
        JSON.stringify({ error: 'unitId is required' }),
        { status: 400, headers: corsHeaders }
      );
    }

    // Check if user can access this unit
    const canAccessUnit = await checkUnitAccess(supabase, userId, body.unitId);

    if (!canAccessUnit) {
      return new Response(
        JSON.stringify({ error: 'Insufficient permissions' }),
        { status: 403, headers: corsHeaders }
      );
    }

    // Generate digest
    const digestItems = await generateDigestItems(supabase, body);

    // Save digest
    const { data: digest, error } = await supabase
      .from('ai_digests')
      .insert({
        unit_id: body.unitId,
        period: body.period || 'weekly',
        generated_at: new Date().toISOString(),
        items: digestItems,
        total_items: digestItems.length,
        metadata: {
          include_announcements: body.includeAnnouncements,
          include_discussions: body.includeDiscussions,
          include_resources: body.includeResources,
          include_questions: body.includeQuestions,
          max_items: body.maxItems || 20
        }
      })
      .select()
      .single();

    if (error) {
      return new Response(
        JSON.stringify({ error: 'Failed to generate digest' }),
        { status: 500, headers: corsHeaders }
      );
    }

    return new Response(
      JSON.stringify({ digest }),
      { status: 201, headers: corsHeaders }
    );
  } catch (error) {
    return new Response(
      JSON.stringify({ error: 'Invalid request body' }),
      { status: 400, headers: corsHeaders }
    );
  }
}

async function handleGetHistory(req: Request, supabase: any, userId: string) {
  try {
    const url = new URL(req.url);
    const unitId = url.searchParams.get('unitId');
    const limit = parseInt(url.searchParams.get('limit') || '10');

    if (!unitId) {
      return new Response(
        JSON.stringify({ error: 'unitId parameter is required' }),
        { status: 400, headers: corsHeaders }
      );
    }

    // Check if user can access this unit
    const canAccessUnit = await checkUnitAccess(supabase, userId, unitId);

    if (!canAccessUnit) {
      return new Response(
        JSON.stringify({ error: 'Insufficient permissions' }),
        { status: 403, headers: corsHeaders }
      );
    }

    // Get digest history
    const { data: digests, error } = await supabase
      .from('ai_digests')
      .select('*')
      .eq('unit_id', unitId)
      .order('generated_at', { ascending: false })
      .limit(limit);

    if (error) {
      return new Response(
        JSON.stringify({ error: 'Failed to fetch digest history' }),
        { status: 500, headers: corsHeaders }
      );
    }

    return new Response(
      JSON.stringify({ digests }),
      { status: 200, headers: corsHeaders }
    );
  } catch (error) {
    return new Response(
      JSON.stringify({ error: 'Invalid request' }),
      { status: 400, headers: corsHeaders }
    );
  }
}

async function handleScheduleDigest(req: Request, supabase: any, userId: string) {
  try {
    const body = await req.json();

    if (!body.unitId || !body.schedule) {
      return new Response(
        JSON.stringify({ error: 'unitId and schedule are required' }),
        { status: 400, headers: corsHeaders }
      );
    }

    // Check if user can access this unit (lecturer or class_rep)
    const canAccessUnit = await checkUnitAccess(supabase, userId, body.unitId, ['lecturer', 'class_rep']);

    if (!canAccessUnit) {
      return new Response(
        JSON.stringify({ error: 'Insufficient permissions' }),
        { status: 403, headers: corsHeaders }
      );
    }

    // Schedule digest generation
    const schedule = JSON.parse(body.schedule);

    // Create scheduled digest
    const { data: digest, error } = await supabase
      .from('ai_digests')
      .insert({
        unit_id: body.unitId,
        period: 'scheduled',
        generated_at: new Date().toISOString(),
        items: [], // Will be populated by scheduled job
        total_items: 0,
        metadata: {
          schedule: schedule,
          scheduled_by: userId
        }
      })
      .select()
      .single();

    if (error) {
      return new Response(
        JSON.stringify({ error: 'Failed to schedule digest' }),
        { status: 500, headers: corsHeaders }
      );
    }

    return new Response(
      JSON.stringify({ digest }),
      { status: 201, headers: corsHeaders }
    );
  } catch (error) {
    return new Response(
      JSON.stringify({ error: 'Invalid request body' }),
      { status: 400, headers: corsHeaders }
    );
  }
}

async function generateDigestItems(supabase: any, request: DigestGenerationRequest): Promise<DigestItem[]> {
  const items: DigestItem[] = [];
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - 7); // Look back 7 days

  // Get discussions
  if (request.includeDiscussions) {
    const { data: discussions } = await supabase
      .from('discussion_threads')
      .select(`
        id,
        title,
        content,
        upvotes,
        reply_count,
        author_id,
        created_at,
        unit_id
      `)
      .eq('unit_id', request.unitId)
      .gte('created_at', startDate.toISOString())
      .order('upvotes', { ascending: false })
      .limit(request.maxItems || 10);

    for (const discussion of discussions) {
      items.push({
        id: crypto.randomUUID(),
        title: discussion.title,
        summary: discussion.content.substring(0, 200),
        contentType: 'discussion',
        priority: calculateDiscussionPriority(discussion.upvotes, discussion.reply_count),
        upvotes: discussion.upvotes,
        replies: discussion.reply_count,
        authorId: discussion.author_id,
        authorName: 'Discussion Thread',
        createdAt: discussion.created_at,
        relevanceScore: calculateRelevanceScore(discussion.upvotes, discussion.reply_count, discussion.created_at)
      });
    }
  }

  // Get announcements
  if (request.includeAnnouncements) {
    const { data: announcements } = await supabase
      .from('announcements')
      .select('id, title, content, priority, created_at, unit_id')
      .eq('unit_id', request.unitId)
      .gte('created_at', startDate.toISOString())
      .order('priority', { ascending: false })
      .limit(request.maxItems || 5);

    for (const announcement of announcements) {
      items.push({
        id: crypto.randomUUID(),
        title: announcement.title,
        summary: announcement.content.substring(0, 300),
        contentType: 'announcement',
        priority: announcement.priority || 'medium',
        upvotes: 0,
        replies: 0,
        authorId: announcement.author_id,
        authorName: 'Announcement',
        createdAt: announcement.created_at,
        relevanceScore: calculateRelevanceScore(0, 0, announcement.created_at)
      });
    }
  }

  // Get resources
  if (request.includeResources) {
    const { data: resources } = await supabase
      .from('files')
      .select(`
        id,
        title,
        description,
        file_size,
        download_count,
        uploaded_at,
        unit_id
      `)
      .eq('unit_id', request.unitId)
      .gte('uploaded_at', startDate.toISOString())
      .order('download_count', { ascending: false })
      .limit(request.maxItems || 5);

    for (const resource of resources) {
      items.push({
        id: crypto.randomUUID(),
        title: resource.title,
        summary: `${resource.description} (${formatFileSize(resource.file_size)})`,
        contentType: 'resource',
        priority: 'medium',
        upvotes: resource.download_count,
        replies: 0,
        authorId: resource.uploaded_by,
        authorName: 'Resource',
        createdAt: resource.uploaded_at,
        relevanceScore: calculateRelevanceScore(resource.download_count, 0, resource.uploaded_at)
      });
    }
  }

  // Get questions
  if (request.includeQuestions) {
    const { data: questions } = await supabase
      .from('discussion_threads')
      .select(`
        id,
        title,
        content,
        upvotes,
        reply_count,
        author_id,
        created_at,
        unit_id
      `)
      .eq('unit_id', request.unitId)
      .gte('created_at', startDate.toISOString())
      .contains('title', 'question', 'help', 'confused')
      .order('upvotes', { ascending: false })
      .limit(request.maxItems || 5);

    for (const question of questions) {
      items.push({
        id: crypto.randomUUID(),
        title: question.title,
        summary: question.content.substring(0, 150),
        contentType: 'question',
        priority: 'high',
        upvotes: question.upvotes,
        replies: question.reply_count,
        authorId: question.author_id,
        authorName: 'Question',
        createdAt: question.created_at,
        relevanceScore: calculateRelevanceScore(question.upvotes, question.reply_count, question.created_at)
      });
    }
  }

  // Sort items by relevance score and limit
  items.sort((a, b) => b.relevanceScore - a.relevanceScore);
  return items.slice(0, request.maxItems || 20);
}

function calculateDiscussionPriority(upvotes: number, replies: number): 'high' | 'medium' | 'low' {
  if (upvotes > 10 || replies > 20) return 'high';
  if (upvotes > 5 || replies > 10) return 'medium';
  return 'low';
}

function calculateRelevanceScore(upvotes: number, replies: number, createdAt: Date): number {
  const daysSinceCreation = (new Date().getTime() - createdAt.getTime()) / (1000 * 60 * 60 * 24);
  const recencyScore = Math.max(0, 100 - daysSinceCreation * 10); // More recent = higher score
  const engagementScore = Math.min(50, (upvotes * 5) + (replies * 2)); // Engagement score
  return recencyScore + engagementScore;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

async function checkUnitAccess(supabase: any, userId: string, unitId: string, allowedRoles: string[] = ['student', 'class_rep', 'lecturer']): Promise<boolean> {
  try {
    const { data: unitData } = await supabase
      .from('units')
      .select('course_id')
      .eq('id', unitId)
      .single();

    if (!unitData) return false;

    const { data: enrollment } = await supabase
      .from('enrollments')
      .select('role')
      .eq('user_id', userId)
      .eq('course_id', unitData.course_id)
      .single();

    return !!enrollment && allowedRoles.includes(enrollment.role);
  } catch (error) {
    console.error('Error checking unit access:', error);
    return false;
  }
}
