import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.33.0/';
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Content-Type': 'application/json',
};

interface PollOption {
  id: string;
  text: string;
  votes: number;
}

interface Poll {
  id: string;
  title: string;
  description: string;
  unitId: string;
  authorId: string;
  options: PollOption[];
  multipleChoice: boolean;
  allowMultipleVotes: boolean;
  endDate: Date;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  totalVotes: number;
}

interface CreatePollRequest {
  title: string;
  description: string;
  unitId: string;
  options: string[];
  multipleChoice: boolean;
  allowMultipleVotes: boolean;
  endDate?: string;
}

interface VoteRequest {
  pollId: string;
  optionIds: string[];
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
      case 'create':
        return await handleCreatePoll(req, supabase, userId);

      case 'list':
        return await handleListPolls(req, supabase, userId);

      case 'vote':
        return await handleVote(req, supabase, userId);

      case 'close':
        return await handleClosePoll(req, supabase, userId);

      case 'results':
        return await handleGetResults(req, supabase, userId);

      default:
        return new Response(
          JSON.stringify({ error: 'Invalid action' }),
          { status: 400, headers: corsHeaders }
        );
    }
  } catch (error) {
    console.error('Poll management error:', error);
    return new Response(
      JSON.stringify({ error: 'Internal server error' }),
      { status: 500, headers: corsHeaders }
    );
  }
});

async function handleCreatePoll(req: Request, supabase: any, userId: string) {
  try {
    const body: CreatePollRequest = await req.json();

    // Validate request
    if (!body.title || !body.unitId || !body.options || body.options.length < 2) {
      return new Response(
        JSON.stringify({ error: 'Title, unitId, and at least 2 options are required' }),
        { status: 400, headers: corsHeaders }
      );
    }

    // Check if user can create polls in this unit
    const { data: unit } = await supabase
      .from('units')
      .select('id, lecturer_id')
      .eq('id', body.unitId)
      .single();

    if (!unit) {
      return new Response(
        JSON.stringify({ error: 'Unit not found' }),
        { status: 404, headers: corsHeaders }
      );
    }

    const canCreatePoll = unit.lecturer_id === userId ||
      await checkUserRole(supabase, userId, body.unitId, ['class_rep', 'lecturer']);

    if (!canCreatePoll) {
      return new Response(
        JSON.stringify({ error: 'Insufficient permissions' }),
        { status: 403, headers: corsHeaders }
      );
    }

    // Create poll options
    const pollOptions = body.options.map((text, index) => ({
      id: crypto.randomUUID(),
      text,
      votes: 0
    }));

    // Create poll
    const { data: poll, error } = await supabase
      .from('polls')
      .insert({
        title: body.title,
        description: body.description,
        unit_id: body.unitId,
        author_id: userId,
        options: pollOptions,
        multiple_choice: body.multipleChoice || false,
        allow_multiple_votes: body.allowMultipleVotes || false,
        end_date: body.endDate ? new Date(body.endDate).toISOString() : null,
        is_active: true,
        total_votes: 0
      })
      .select()
      .single();

    if (error) {
      return new Response(
        JSON.stringify({ error: 'Failed to create poll' }),
        { status: 500, headers: corsHeaders }
      );
    }

    return new Response(
      JSON.stringify({ poll }),
      { status: 201, headers: corsHeaders }
    );
  } catch (error) {
    return new Response(
      JSON.stringify({ error: 'Invalid request body' }),
      { status: 400, headers: corsHeaders }
    );
  }
}

async function handleListPolls(req: Request, supabase: any, userId: string) {
  try {
    const url = new URL(req.url);
    const unitId = url.searchParams.get('unitId');

    if (!unitId) {
      return new Response(
        JSON.stringify({ error: 'unitId parameter is required' }),
        { status: 400, headers: corsHeaders }
      );
    }

    // Check if user can view polls in this unit
    const canViewPolls = await checkUserRole(supabase, userId, unitId, ['student', 'class_rep', 'lecturer']);

    if (!canViewPolls) {
      return new Response(
        JSON.stringify({ error: 'Insufficient permissions' }),
        { status: 403, headers: corsHeaders }
      );
    }

    const { data: polls, error } = await supabase
      .from('polls')
      .select(`
        *,
        options:poll_options(
          id,
          text,
          votes
        )
      `)
      .eq('unit_id', unitId)
      .order('created_at', { ascending: false });

    if (error) {
      return new Response(
        JSON.stringify({ error: 'Failed to fetch polls' }),
        { status: 500, headers: corsHeaders }
      );
    }

    // Format poll data with current user's votes
    const formattedPolls = polls.map((poll: any) => ({
      ...poll,
      userVotes: poll.options?.map((option: any) => ({
        optionId: option.id,
        hasVoted: false // This would be determined by checking user_votes table
      })) || []
    }));

    return new Response(
      JSON.stringify({ polls: formattedPolls }),
      { status: 200, headers: corsHeaders }
    );
  } catch (error) {
    return new Response(
      JSON.stringify({ error: 'Invalid request' }),
      { status: 400, headers: corsHeaders }
    );
  }
}

async function handleVote(req: Request, supabase: any, userId: string) {
  try {
    const body: VoteRequest = await req.json();

    if (!body.pollId || !body.optionIds || body.optionIds.length === 0) {
      return new Response(
        JSON.stringify({ error: 'pollId and optionIds are required' }),
        { status: 400, headers: corsHeaders }
      );
    }

    // Get poll details
    const { data: poll, error: pollError } = await supabase
      .from('polls')
      .select('*')
      .eq('id', body.pollId)
      .single();

    if (pollError || !poll) {
      return new Response(
        JSON.stringify({ error: 'Poll not found' }),
        { status: 404, headers: corsHeaders }
      );
    }

    // Check if user can vote and poll is still active
    if (!poll.is_active || new Date(poll.end_date) < new Date()) {
      return new Response(
        JSON.stringify({ error: 'Poll is not active for voting' }),
        { status: 400, headers: corsHeaders }
      );
    }

    const canVote = await checkUserRole(supabase, userId, poll.unit_id, ['student', 'class_rep', 'lecturer']);

    if (!canVote) {
      return new Response(
        JSON.stringify({ error: 'Insufficient permissions' }),
        { status: 403, headers: corsHeaders }
      );
    }

    // Validate that all option IDs exist
    const validOptionIds = poll.options?.map((opt: any) => opt.id) || [];
    const invalidOptionIds = body.optionIds.filter(id => !validOptionIds.includes(id));

    if (invalidOptionIds.length > 0) {
      return new Response(
        JSON.stringify({ error: 'Invalid option IDs', invalidOptionIds }),
        { status: 400, headers: corsHeaders }
      );
    }

    // Process votes
    const { error: voteError } = await supabase.rpc('cast_vote_on_poll', {
      p_user_id: userId,
      p_poll_id: body.pollId,
      p_option_ids: body.optionIds
    });

    if (voteError) {
      return new Response(
        JSON.stringify({ error: 'Failed to cast vote' }),
        { status: 500, headers: corsHeaders }
      );
    }

    // Update poll vote counts
    const { error: updateError } = await supabase
      .from('polls')
      .update({
        total_votes: poll.total_votes + body.optionIds.length
      })
      .eq('id', body.pollId);

    if (updateError) {
      return new Response(
        JSON.stringify({ error: 'Failed to update poll' }),
        { status: 500, headers: corsHeaders }
      );
    }

    return new Response(
      JSON.stringify({ message: 'Vote cast successfully' }),
      { status: 200, headers: corsHeaders }
    );
  } catch (error) {
    return new Response(
      JSON.stringify({ error: 'Invalid request body' }),
      { status: 400, headers: corsHeaders }
    );
  }
}

async function handleClosePoll(req: Request, supabase: any, userId: string) {
  try {
    const body = await req.json();
    const pollId = body.pollId;

    if (!pollId) {
      return new Response(
        JSON.stringify({ error: 'pollId is required' }),
        { status: 400, headers: corsHeaders }
      );
    }

    // Get poll details
    const { data: poll, error: pollError } = await supabase
      .from('polls')
      .select('*')
      .eq('id', pollId)
      .single();

    if (pollError || !poll) {
      return new Response(
        JSON.stringify({ error: 'Poll not found' }),
        { status: 404, headers: corsHeaders }
      );
    }

    // Check if user can close poll (author or lecturer)
    const canClosePoll = poll.author_id === userId ||
      await checkUserRole(supabase, userId, poll.unit_id, ['lecturer']);

    if (!canClosePoll) {
      return new Response(
        JSON.stringify({ error: 'Insufficient permissions' }),
        { status: 403, headers: corsHeaders }
      );
    }

    // Close poll
    const { error: updateError } = await supabase
      .from('polls')
      .update({
        is_active: false,
        closed_at: new Date().toISOString()
      })
      .eq('id', pollId);

    if (updateError) {
      return new Response(
        JSON.stringify({ error: 'Failed to close poll' }),
        { status: 500, headers: corsHeaders }
      );
    }

    return new Response(
      JSON.stringify({ message: 'Poll closed successfully' }),
      { status: 200, headers: corsHeaders }
    );
  } catch (error) {
    return new Response(
      JSON.stringify({ error: 'Invalid request body' }),
      { status: 400, headers: corsHeaders }
    );
  }
}

async function handleGetResults(req: Request, supabase: any, userId: string) {
  try {
    const url = new URL(req.url);
    const pollId = url.searchParams.get('pollId');

    if (!pollId) {
      return new Response(
        JSON.stringify({ error: 'pollId parameter is required' }),
        { status: 400, headers: corsHeaders }
      );
    }

    // Get poll with results
    const { data: poll, error: pollError } = await supabase
      .from('polls')
      .select(`
        *,
        options:poll_options(
          id,
          text,
          votes,
          (SELECT COUNT(*) FROM user_votes WHERE poll_option_id = poll_options.id AND user_id = $1) as user_vote_count
        )
      `)
      .eq('id', pollId)
      .single();

    if (pollError || !poll) {
      return new Response(
        JSON.stringify({ error: 'Poll not found' }),
        { status: 404, headers: corsHeaders }
      );
    }

    // Check if user can view results
    const canViewResults = await checkUserRole(supabase, userId, poll.unit_id, ['student', 'class_rep', 'lecturer']);

    if (!canViewResults) {
      return new Response(
        JSON.stringify({ error: 'Insufficient permissions' }),
        { status: 403, headers: corsHeaders }
      );
    }

    // Calculate percentages
    const optionsWithResults = poll.options?.map((option: any) => ({
      ...option,
      votePercentage: option.votes > 0 ? (option.votes / poll.total_votes) * 100 : 0
    })) || [];

    return new Response(
      JSON.stringify({
        poll: {
          ...poll,
          options: optionsWithResults
        }
      }),
      { status: 200, headers: corsHeaders }
    );
  } catch (error) {
    return new Response(
      JSON.stringify({ error: 'Invalid request' }),
      { status: 400, headers: corsHeaders }
    );
  }
}

async function checkUserRole(supabase: any, userId: string, unitId: string, allowedRoles: string[]): Promise<boolean> {
  try {
    // In V2, get unit's course_id and then check enrollment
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

    if (!enrollment) {
      return false;
    }

    return allowedRoles.includes(enrollment.role);
  } catch (error) {
    console.error('Error checking user role:', error);
    return false;
  }
}
