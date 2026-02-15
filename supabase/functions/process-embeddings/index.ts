// Embedding Processing Edge Function - Supabase BaaS
// Handles AI text processing and vector storage without external backend

import { serve } from 'std/http/server.ts'
import { createClient } from 'supabase/'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

interface ProcessingRequest {
  jobId: string
  fileId: string
  text: string
  unitId: string
  fileName: string
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const body: ProcessingRequest = await req.json()
    const { jobId, fileId, text, unitId, fileName } = body

    // Initialize Supabase client
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    // Update job status to processing
    await supabaseClient
      .from('embedding_jobs')
      .update({ 
        status: 'processing',
        updated_at: new Date().toISOString()
      })
      .eq('id', jobId)

    // Process the document
    await processDocument(jobId, fileId, text, unitId, fileName, supabaseClient)

    return new Response(
      JSON.stringify({ success: true }),
      { status: 200, headers: corsHeaders }
    )
  } catch (error) {
    console.error('Embedding processing error:', error)
    return new Response(
      JSON.stringify({ error: 'Internal server error' }),
      { status: 500, headers: corsHeaders }
    )
  }
})

async function processDocument(
  jobId: string, 
  fileId: string, 
  text: string, 
  unitId: string, 
  fileName: string,
  supabase: any
) {
  try {
    // Chunk the text
    const chunks = chunkText(text, 1000)
    
    // Update job with total chunks
    await supabase
      .from('embedding_jobs')
      .update({ 
        total_chunks: chunks.length,
        updated_at: new Date().toISOString()
      })
      .eq('id', jobId)

    // Process chunks in batches
    const batchSize = 10
    let processedCount = 0

    for (let i = 0; i < chunks.length; i += batchSize) {
      const batch = chunks.slice(i, i + batchSize)
      
      // Process batch
      await processBatch(fileId, unitId, batch, supabase)
      
      processedCount += batch.length
      
      // Update progress
      await supabase
        .from('embedding_jobs')
        .update({ 
          processed_chunks: processedCount,
          updated_at: new Date().toISOString()
        })
        .eq('id', jobId)
      
      // Small delay to avoid rate limiting
      if (i + batchSize < chunks.length) {
        await new Promise(resolve => setTimeout(resolve, 500))
      }
    }

    // Extract additional metadata using AI
    const topics = await extractTopics(text, fileName)
    
    // Update file with AI-generated insights
    await supabase
      .from('files')
      .update({ 
        description: text.substring(0, 1000),
        tags: topics.split(',').map((tag: string) => tag.trim()).filter(Boolean),
        updated_at: new Date().toISOString()
      })
      .eq('id', fileId)

    // Mark job as completed
    await supabase
      .from('embedding_jobs')
      .update({ 
        status: 'completed',
        updated_at: new Date().toISOString()
      })
      .eq('id', jobId)

    console.log('Embedding processing completed for file:', fileId)
  } catch (error) {
    console.error('Document processing failed:', error)
    
    // Mark job as failed
    await supabase
      .from('embedding_jobs')
      .update({ 
        status: 'failed',
        error: error instanceof Error ? error.message : 'Unknown error',
        updated_at: new Date().toISOString()
      })
      .eq('id', jobId)
    
    throw error
  }
}

async function processBatch(fileId: string, unitId: string, chunks: string[], supabase: any) {
  const embeddingPromises = chunks.map(async (chunk, index) => {
    // Generate embedding using OpenAI
    const embedding = await generateEmbedding(chunk)
    
    // Store in database
    return await supabase
      .from('document_embeddings')
      .insert({
        id: `embed_${fileId}_${index}`,
        file_id: fileId,
        unit_id: unitId,
        chunk_text: chunk,
        chunk_index: index,
        embedding: JSON.stringify(embedding), // Store as JSON string
      })
  })

  await Promise.all(embeddingPromises)
}

async function generateEmbedding(text: string): Promise<number[]> {
  const openaiApiKey = Deno.env.get('OPENAI_API_KEY')
  if (!openaiApiKey) {
    throw new Error('OpenAI API key not configured')
  }

  const response = await fetch('https://api.openai.com/v1/embeddings', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${openaiApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      input: text,
      model: 'text-embedding-ada-002',
    }),
  })

  if (!response.ok) {
    throw new Error(`OpenAI API error: ${response.statusText}`)
  }

  const data = await response.json()
  return data.data[0].embedding
}

async function extractTopics(text: string, fileName: string): Promise<string> {
  const openaiApiKey = Deno.env.get('OPENAI_API_KEY')
  if (!openaiApiKey) {
    return 'general' // Fallback if no API key
  }

  const prompt = `Extract 3-5 key topics from this document. Return as comma-separated values.
Document: ${text.substring(0, 2000)}
Filename: ${fileName}`

  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${openaiApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'gpt-3.5-turbo',
      messages: [
        { role: 'user', content: prompt }
      ],
      max_tokens: 100,
      temperature: 0.3,
    }),
  })

  if (!response.ok) {
    console.error('OpenAI API error for topic extraction:', response.statusText)
    return 'general'
  }

  const data = await response.json()
  return data.choices[0].message.content.trim()
}

function chunkText(text: string, chunkSize: number): string[] {
  const chunks: string[] = []
  let currentChunk = ''

  // Split by paragraphs first
  const paragraphs = text.split('\n\n')
  
  for (const paragraph of paragraphs) {
    if (currentChunk.length + paragraph.length > chunkSize) {
      if (currentChunk) {
        chunks.push(currentChunk.trim())
        currentChunk = ''
      }
      
      // If paragraph itself is too long, split it
      if (paragraph.length > chunkSize) {
        const words = paragraph.split(' ')
        let tempChunk = ''
        
        for (const word of words) {
          if (tempChunk.length + word.length + 1 > chunkSize) {
            if (tempChunk) {
              chunks.push(tempChunk.trim())
              tempChunk = ''
            }
          }
          tempChunk += (tempChunk ? ' ' : '') + word
        }
        
        if (tempChunk) {
          currentChunk = tempChunk
        }
      } else {
        currentChunk = paragraph
      }
    } else {
      currentChunk += (currentChunk ? '\n\n' : '') + paragraph
    }
  }
  
  if (currentChunk) {
    chunks.push(currentChunk.trim())
  }
  
  return chunks.filter(chunk => chunk.length > 50)
}
