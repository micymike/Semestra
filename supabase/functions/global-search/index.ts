// Global Search Supabase Edge Function
// Production-ready implementation for unified search across all content types

import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

interface SearchRequest {
  query: string
  filters?: {
    itemTypes?: string[]
    unitIds?: string[]
    semesterIds?: string[]
    includeArchived?: boolean
  }
  limit?: number
  offset?: number
}

serve(async (req: Request) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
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

    const { method } = req
    const url = new URL(req.url)

    if (method === 'POST') {
      return await handleSearch(req, supabaseClient, user.id)
    } else if (method === 'GET') {
      return await handleSuggestions(req, supabaseClient, user.id)
    } else {
      return new Response(
        JSON.stringify({ error: 'Method not allowed' }),
        { status: 405, headers: corsHeaders }
      )
    }
  } catch (error) {
    console.error('Search function error:', error)
    return new Response(
      JSON.stringify({ error: 'Internal server error' }),
      { status: 500, headers: corsHeaders }
    )
  }
})

async function handleSearch(req: Request, supabase: any, userId: string) {
  try {
    const body: SearchRequest = await req.json()
    const {
      query,
      filters = {},
      limit = 20,
      offset = 0
    } = body

    if (!query || query.trim().length < 2) {
      return new Response(
        JSON.stringify({ error: 'Query must be at least 2 characters long' }),
        { status: 400, headers: corsHeaders }
      )
    }

    // Convert filters to PostgreSQL format
    const pgFilters = {
      item_types: filters.itemTypes || ['unit', 'announcement', 'file', 'discussion'],
      unit_ids: filters.unitIds || [],
      semester_ids: filters.semesterIds || [],
      include_archived: filters.includeArchived || false,
    }

    // Perform search using the database function
    const { data: searchResults, error: searchError } = await supabase
      .rpc('global_search', {
        search_query: query,
        user_uuid: userId,
        filters: pgFilters,
        limit_count: limit,
        offset_count: offset,
      })

    if (searchError) {
      console.error('Search error:', searchError)
      return new Response(
        JSON.stringify({ error: 'Search failed', details: searchError.message }),
        { status: 500, headers: corsHeaders }
      )
    }

    // Get total count for pagination
    const { data: totalCount, error: countError } = await supabase
      .rpc('global_search', {
        search_query: query,
        user_uuid: userId,
        filters: pgFilters,
        limit_count: 1000,
        offset_count: 0,
      })

    const total = totalCount?.length || 0
    const hasMore = offset + limit < total

    // Format results
    const results = searchResults.map((result: any) => ({
      itemId: result.item_id,
      itemType: result.item_type,
      unitId: result.unit_id,
      semesterId: result.semester_id,
      title: result.title,
      contentSnippet: result.content_snippet,
      metadata: result.metadata || {},
      tags: result.tags || [],
      relevanceScore: result.relevance_score,
      createdAt: result.created_at,
      highlightTitle: result.highlight_title,
      highlightContent: result.highlight_content,
    }))

    const response = {
      results,
      total,
      query,
      filters,
      hasMore,
    }

    return new Response(
      JSON.stringify(response),
      { status: 200, headers: corsHeaders }
    )
  } catch (error) {
    console.error('Search handler error:', error)
    return new Response(
      JSON.stringify({ error: 'Search failed' }),
      { status: 500, headers: corsHeaders }
    )
  }
}

async function handleSuggestions(req: Request, supabase: any, userId: string) {
  try {
    const url = new URL(req.url)
    const query = url.searchParams.get('q')
    const limit = parseInt(url.searchParams.get('limit') || '10')

    if (!query || query.length < 2) {
      return new Response(
        JSON.stringify({ suggestions: [] }),
        { status: 200, headers: corsHeaders }
      )
    }

    // Get suggestions using the database function
    const { data: suggestions, error: suggestionsError } = await supabase
      .rpc('get_search_suggestions', {
        partial_query: query,
        user_uuid: userId,
        limit_count: limit,
      })

    if (suggestionsError) {
      console.error('Suggestions error:', suggestionsError)
      return new Response(
        JSON.stringify({ error: 'Failed to get suggestions' }),
        { status: 500, headers: corsHeaders }
      )
    }

    const formattedSuggestions = suggestions.map((s: any) => ({
      text: s.suggestion,
      itemType: s.item_type,
      frequency: s.frequency,
    }))

    return new Response(
      JSON.stringify({ suggestions: formattedSuggestions }),
      { status: 200, headers: corsHeaders }
    )
  } catch (error) {
    console.error('Suggestions handler error:', error)
    return new Response(
      JSON.stringify({ error: 'Failed to get suggestions' }),
      { status: 500, headers: corsHeaders }
    )
  }
}
