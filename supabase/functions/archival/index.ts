// Semester Archival Supabase Edge Function
// Production-ready implementation for semester freeze management

import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-action',
}

interface ScheduleFreezeRequest {
  semesterId: string
  scheduledAt: string
  reason?: string
}

interface ExecuteFreezeRequest {
  semesterId: string
  force?: boolean
}

serve(async (req: Request) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      {
        global: {
          headers: { Authorization: req.headers.get('Authorization')! },
        },
      }
    )

    const { data, error: authError } = await supabaseClient.auth.getUser()
    const user = data?.user
    if (authError || !user) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized' }),
        { status: 401, headers: corsHeaders }
      )
    }

    // Verify user has admin permissions
    const { data: userRole } = await supabaseClient
      .from('users')
      .select('role')
      .eq('id', user.id)
      .single()

    if (!userRole || !['admin', 'class_rep'].includes(userRole.role)) {
      return new Response(
        JSON.stringify({ error: 'Insufficient permissions' }),
        { status: 403, headers: corsHeaders }
      )
    }

    const { method } = req
    const action = req.headers.get('x-action') || 'schedule'

    if (method === 'POST') {
      if (action === 'schedule') {
        return await handleScheduleFreeze(req, supabaseClient, user.id)
      } else if (action === 'execute') {
        return await handleExecuteFreeze(req, supabaseClient, user.id)
      } else {
        return new Response(
          JSON.stringify({ error: 'Invalid action' }),
          { status: 400, headers: corsHeaders }
        )
      }
    } else if (method === 'GET') {
      return await handleGetStatus(req, supabaseClient, user.id)
    } else if (method === 'DELETE') {
      return await handleCancelFreeze(req, supabaseClient, user.id)
    } else {
      return new Response(
        JSON.stringify({ error: 'Method not allowed' }),
        { status: 405, headers: corsHeaders }
      )
    }
  } catch (error) {
    console.error('Archival function error:', error)
    return new Response(
      JSON.stringify({ error: 'Internal server error' }),
      { status: 500, headers: corsHeaders }
    )
  }
})

async function handleScheduleFreeze(req: Request, supabase: any, userId: string) {
  try {
    const body: ScheduleFreezeRequest = await req.json()
    const { semesterId, scheduledAt, reason = 'End of semester archival' } = body

    // Validate semester exists and is not already archived
    const { data: semester, error: semesterError } = await supabase
      .from('semesters')
      .select('*')
      .eq('id', semesterId)
      .single()

    if (semesterError || !semester) {
      return new Response(
        JSON.stringify({ error: 'Semester not found' }),
        { status: 404, headers: corsHeaders }
      )
    }

    if (semester.is_archived) {
      return new Response(
        JSON.stringify({ error: 'Semester is already archived' }),
        { status: 400, headers: corsHeaders }
      )
    }

    // Check if already scheduled
    const { data: existingSchedule } = await supabase
      .from('archival_schedules')
      .select('*')
      .eq('semester_id', semesterId)
      .eq('action', 'freeze')
      .eq('is_executed', false)

    if (existingSchedule && existingSchedule.length > 0) {
      return new Response(
        JSON.stringify({ error: 'Freeze already scheduled for this semester' }),
        { status: 400, headers: corsHeaders }
      )
    }

    // Schedule the freeze using the database function
    const { data: scheduleResult, error: scheduleError } = await supabase
      .rpc('schedule_semester_freeze', {
        semester_uuid: semesterId,
        scheduled_time: scheduledAt,
        initiated_by_uuid: userId,
        reason: reason,
      })

    if (scheduleError) {
      console.error('Schedule error:', scheduleError)
      return new Response(
        JSON.stringify({ error: 'Failed to schedule freeze', details: scheduleError.message }),
        { status: 500, headers: corsHeaders }
      )
    }

    return new Response(
      JSON.stringify({
        message: 'Semester freeze scheduled successfully',
        scheduleId: scheduleResult,
        semesterId,
        scheduledAt,
        reason,
      }),
      { status: 200, headers: corsHeaders }
    )
  } catch (error) {
    console.error('Schedule freeze handler error:', error)
    return new Response(
      JSON.stringify({ error: 'Failed to schedule freeze' }),
      { status: 500, headers: corsHeaders }
    )
  }
}

async function handleExecuteFreeze(req: Request, supabase: any, userId: string) {
  try {
    const body: ExecuteFreezeRequest = await req.json()
    const { semesterId, force = false } = body

    // Validate semester exists
    const { data: semester, error: semesterError } = await supabase
      .from('semesters')
      .select('*')
      .eq('id', semesterId)
      .single()

    if (semesterError || !semester) {
      return new Response(
        JSON.stringify({ error: 'Semester not found' }),
        { status: 404, headers: corsHeaders }
      )
    }

    if (semester.is_archived && !force) {
      return new Response(
        JSON.stringify({ error: 'Semester is already archived. Use force=true to override.' }),
        { status: 400, headers: corsHeaders }
      )
    }

    // Execute the freeze using the database function
    const { data: freezeResult, error: freezeError } = await supabase
      .rpc('execute_semester_freeze', {
        semester_uuid: semesterId,
      })

    if (freezeError) {
      console.error('Execute freeze error:', freezeError)
      return new Response(
        JSON.stringify({ error: 'Freeze execution failed', details: freezeError.message }),
        { status: 500, headers: corsHeaders }
      )
    }

    const result = freezeResult[0]
    if (!result.success) {
      return new Response(
        JSON.stringify({ error: 'Freeze execution failed', details: result.error_message }),
        { status: 500, headers: corsHeaders }
      )
    }

    return new Response(
      JSON.stringify({
        message: 'Semester freeze executed successfully',
        semesterId,
        results: {
          unitsFrozen: result.units_frozen,
          announcementsFrozen: result.announcements_frozen,
          filesFrozen: result.files_frozen,
          discussionsFrozen: result.discussions_frozen,
        },
      }),
      { status: 200, headers: corsHeaders }
    )
  } catch (error) {
    console.error('Execute freeze handler error:', error)
    return new Response(
      JSON.stringify({ error: 'Failed to execute freeze' }),
      { status: 500, headers: corsHeaders }
    )
  }
}

async function handleGetStatus(req: Request, supabase: any, userId: string) {
  try {
    const url = new URL(req.url)
    const semesterId = url.searchParams.get('semesterId')
    const action = url.searchParams.get('action') || 'status'

    if (action === 'status' && semesterId) {
      return await getSemesterArchivalStatus(semesterId, supabase)
    } else if (action === 'pending') {
      return await getPendingFreezes(supabase)
    } else if (action === 'eligible') {
      return await getEligibleSemesters(supabase)
    } else {
      return new Response(
        JSON.stringify({ error: 'Invalid action parameters' }),
        { status: 400, headers: corsHeaders }
      )
    }
  } catch (error) {
    console.error('Get status handler error:', error)
    return new Response(
      JSON.stringify({ error: 'Failed to get archival status' }),
      { status: 500, headers: corsHeaders }
    )
  }
}

async function getSemesterArchivalStatus(semesterId: string, supabase: any) {
  // Get semester details with content statistics
  const { data: semester, error: semesterError } = await supabase
    .from('semesters')
    .select(`
      *,
      academic_year (
        cohort (
          department (
            faculty (
              institution (*)
            )
          )
        )
      ),
      units (
        id,
        name,
        announcements: announcements(count),
        files: files(count),
        discussions: discussions(count)
      )
    `)
    .eq('id', semesterId)
    .single()

  if (semesterError || !semester) {
    return new Response(
      JSON.stringify({ error: 'Semester not found' }),
      { status: 404, headers: corsHeaders }
    )
  }

  // Get archival logs
  const { data: archivalLogs } = await supabase
    .from('archival_logs')
    .select('*')
    .eq('semester_id', semesterId)
    .order('created_at', { ascending: false })

  // Get scheduled freeze
  const { data: scheduledFreeze } = await supabase
    .from('archival_schedules')
    .select('*')
    .eq('semester_id', semesterId)
    .eq('action', 'freeze')
    .eq('is_executed', false)
    .order('scheduled_at', { ascending: true })
    .limit(1)

  // Calculate content statistics
  const totalUnits = semester.units?.length || 0
  const totalAnnouncements = semester.units?.reduce((sum: number, unit: any) =>
    sum + (unit.announcements || 0), 0) || 0
  const totalFiles = semester.units?.reduce((sum: number, unit: any) =>
    sum + (unit.files || 0), 0) || 0
  const totalDiscussions = semester.units?.reduce((sum: number, unit: any) =>
    sum + (unit.discussions || 0), 0) || 0

  const response = {
    semester: {
      id: semester.id,
      name: semester.name,
      isArchived: semester.is_archived,
      startDate: semester.start_date,
      endDate: semester.end_date,
      freezeScheduledAt: semester.freeze_scheduled_at,
      freezeCompletedAt: semester.freeze_completed_at,
    },
    statistics: {
      totalUnits,
      totalAnnouncements,
      totalFiles,
      totalDiscussions,
    },
    scheduledFreeze: scheduledFreeze?.[0] || null,
    archivalLogs: archivalLogs?.map((log: any) => ({
      id: log.id,
      action: log.action,
      initiatedBy: log.initiated_by,
      affectedItems: {
        units: log.affected_units,
        announcements: log.affected_announcements,
        files: log.affected_files,
        discussions: log.affected_discussions,
      },
      metadata: log.metadata,
      createdAt: log.created_at,
    })) || [],
  }

  return new Response(
    JSON.stringify(response),
    { status: 200, headers: corsHeaders }
  )
}

async function getPendingFreezes(supabase: any) {
  const { data: pendingFreezes, error } = await supabase
    .rpc('check_pending_freezes')

  if (error) {
    console.error('Pending freezes error:', error)
    return new Response(
      JSON.stringify({ error: 'Failed to get pending freezes' }),
      { status: 500, headers: corsHeaders }
    )
  }

  const response = {
    pendingFreezes: pendingFreezes?.map((freeze: any) => ({
      semesterId: freeze.semester_id,
      semesterName: freeze.semester_name,
      scheduledAt: freeze.scheduled_at,
      daysOverdue: freeze.days_overdue,
      isOverdue: freeze.days_overdue > 0,
    })) || [],
  }

  return new Response(
    JSON.stringify(response),
    { status: 200, headers: corsHeaders }
  )
}

async function getEligibleSemesters(supabase: any) {
  const { data: eligibleSemesters, error } = await supabase
    .from('semesters')
    .select(`
      id,
      name,
      end_date,
      is_archived,
      freeze_scheduled_at
    `)
    .eq('is_archived', false)
    .order('end_date', { ascending: false })

  if (error) {
    console.error('Eligible semesters error:', error)
    return new Response(
      JSON.stringify({ error: 'Failed to get eligible semesters' }),
      { status: 500, headers: corsHeaders }
    )
  }

  const response = {
    eligibleSemesters: eligibleSemesters?.map((semester: any) => ({
      id: semester.id,
      name: semester.name,
      endDate: semester.end_date,
      isArchived: semester.is_archived,
      freezeScheduledAt: semester.freeze_scheduled_at,
      shouldFreeze: new Date(semester.end_date) < new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
    })) || [],
  }

  return new Response(
    JSON.stringify(response),
    { status: 200, headers: corsHeaders }
  )
}

async function handleCancelFreeze(req: Request, supabase: any, userId: string) {
  try {
    const url = new URL(req.url)
    const semesterId = url.searchParams.get('semesterId')
    const reason = url.searchParams.get('reason') || 'Freeze cancelled by administrator'

    if (!semesterId) {
      return new Response(
        JSON.stringify({ error: 'semesterId is required' }),
        { status: 400, headers: corsHeaders }
      )
    }

    // Cancel the freeze using the database function
    const { data: cancelled, error } = await supabase
      .rpc('cancel_semester_freeze', {
        semester_uuid: semesterId,
        cancelled_by_uuid: userId,
        reason: reason,
      })

    if (error) {
      console.error('Cancel freeze error:', error)
      return new Response(
        JSON.stringify({ error: 'Failed to cancel freeze', details: error.message }),
        { status: 500, headers: corsHeaders }
      )
    }

    if (!cancelled) {
      return new Response(
        JSON.stringify({ error: 'No pending freeze found for this semester' }),
        { status: 404, headers: corsHeaders }
      )
    }

    return new Response(
      JSON.stringify({
        message: 'Semester freeze cancelled successfully',
        semesterId,
        reason,
      }),
      { status: 200, headers: corsHeaders }
    )
  } catch (error) {
    console.error('Cancel freeze handler error:', error)
    return new Response(
      JSON.stringify({ error: 'Failed to cancel freeze' }),
      { status: 500, headers: corsHeaders }
    )
  }
}
