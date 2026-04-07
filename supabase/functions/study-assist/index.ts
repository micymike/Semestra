// Study Assist Edge Function
// Chat with AI about a specific document - extracts text and answers questions

import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"
import { PDFDocument } from "https://esm.sh/pdf-lib@1.17.1"

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

interface StudyAssistRequest {
  question: string
  pdfUrl?: string
  fileId?: string
  conversationHistory?: { role: string; content: string }[]
  maxChars?: number
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const body: StudyAssistRequest = await req.json()
    const { question, pdfUrl, fileId, conversationHistory, maxChars = 12000 } = body

    console.log('[study-assist] Question:', question.substring(0, 100))
    console.log('[study-assist] PDF URL:', pdfUrl ? 'provided' : 'none')
    console.log('[study-assist] File ID:', fileId ? 'provided' : 'none')

    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    // Get document content
    let documentText = ''
    let sourceInfo = 'Document'

    if (pdfUrl) {
      // Extract from URL
      console.log('[study-assist] Extracting from URL:', pdfUrl)
      const extracted = await extractPdfTextFromUrl(pdfUrl, maxChars)
      console.log('[study-assist] Extracted text length:', extracted.length)
      console.log('[study-assist] First 200 chars:', extracted.substring(0, 200))
      documentText = extracted
      sourceInfo = `PDF document (${pdfUrl.split('/').pop() || 'document'})`
    } else if (fileId) {
      // Get from file record
      const { data: fileData } = await supabaseClient
        .from('files')
        .select('title, file_url, file_type')
        .eq('id', fileId)
        .single()

      if (fileData?.file_url) {
        documentText = await extractPdfTextFromUrl(fileData.file_url, maxChars)
        sourceInfo = `PDF: ${fileData.title}`
      }
    }

    // Build conversation context
    let historyText = ''
    if (conversationHistory && conversationHistory.length > 0) {
      historyText = conversationHistory
        .slice(-6) // Last 6 messages
        .map(m => `${m.role === 'user' ? 'Student' : 'AI'}: ${m.content}`)
        .join('\n')
    }

    // Build prompt for AI
    const prompt = `You are a helpful study assistant. A student is reading a document and has a question.

INSTRUCTIONS:
- Answer ONLY based on the document content provided below
- If the answer is not in the document, clearly state "I don't see this in the document"
- Be specific and reference relevant parts of the document when possible
- Keep answers clear and educational

DOCUMENT CONTENT:
${documentText.substring(0, maxChars)}

CONVERSATION HISTORY:
${historyText || 'No previous messages'}

STUDENT QUESTION: ${question}

Based on the document above, answer this question:`

    // Call AI
    const aiResponse = await callAI(prompt)

    return new Response(
      JSON.stringify({ 
        answer: aiResponse,
        source: sourceInfo,
        charsUsed: documentText.length
      }),
      { status: 200, headers: corsHeaders }
    )

  } catch (error) {
    console.error('[study-assist] Error:', error)
    return new Response(
      JSON.stringify({ error: 'Error: ' + (error instanceof Error ? error.message : String(error)) }),
      { status: 500, headers: corsHeaders }
    )
  }
})

async function extractPdfTextFromUrl(url: string, maxChars: number): Promise<string> {
  try {
    console.log('[extractPdfTextFromUrl] Fetching:', url)
    
    const response = await fetch(url)
    if (!response.ok) {
      throw new Error(`Failed to fetch: ${response.statusText}`)
    }

    const arrayBuffer = await response.arrayBuffer()
    const pdfDoc = await PDFDocument.load(arrayBuffer)
    const pageCount = pdfDoc.getPageCount()
    
    console.log('[extractPdfTextFromUrl] Pages:', pageCount)

    const textParts: string[] = []
    
    // Process in batches
    const batchSize = 50
    for (let i = 0; i < pageCount; i += batchSize) {
      const end = Math.min(i + batchSize, pageCount)
      console.log(`[extractPdfTextFromUrl] Pages ${i + 1}-${end}`)
      
      for (let pageNum = i; pageNum < end; pageNum++) {
        const page = pdfDoc.getPage(pageNum)
        const textContent = await page.getTextContent()
        const pageText = textContent.items
          .map((item: any) => item.str)
          .join(' ')
          .trim()
        
        if (pageText) {
          textParts.push(pageText)
        }
      }
    }

    const fullText = textParts.join('\n\n')
    
    // Truncate if needed
    if (fullText.length > maxChars) {
      return fullText.substring(0, maxChars) + '\n\n... [truncated]'
    }
    
    return fullText

  } catch (error) {
    console.error('[extractPdfTextFromUrl] Error:', error)
    return `Error extracting text: ${error instanceof Error ? error.message : 'Unknown error'}`
  }
}

async function callAI(prompt: string): Promise<string> {
  const hfToken = Deno.env.get('HF_API_KEY')
  console.log('[callAI] HF Token exists:', !!hfToken)
  
  if (!hfToken) {
    throw new Error('HuggingFace API key not configured')
  }

  const model = "deepseek-ai/DeepSeek-R1"
  
  console.log(`[callAI] Using model: ${model}, prompt length: ${prompt.length}`)
  
    // Format as chat messages (like the app does)
    const messages = [
      { role: "user", content: prompt }
    ]

  try {
    // Use HF chat completion endpoint with proper format
    const response = await fetch(
      `https://router.huggingface.co/hf-inference/models/${model}`,
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${hfToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          inputs: messages[0].content,  // Just pass the content string
          parameters: {
            max_new_tokens: 2000,
            temperature: 0.3,
            return_full_text: false,
          }
        }),
      }
    )

    console.log('[callAI] Response status:', response.status)
    
    if (!response.ok) {
      const errorText = await response.text()
      console.error('[callAI] HF Error:', response.status, errorText.substring(0, 500))
      throw new Error(`AI error (${response.status}): ${errorText.substring(0, 200)}`)
    }

    const data = await response.json()
    console.log('[callAI] Response keys:', Object.keys(data))
    
    // DeepSeek-R1 returns with generated_text in array format
    if (Array.isArray(data) && data.length > 0) {
      const result = data[0]
      // Check for generated_text which contains the full response
      if (result.generated_text) {
        // Extract just the answer part (after "Answer:")
        const fullText = result.generated_text
        const answerMatch = fullText.match(/Answer:\s*(.+)$/s)
        if (answerMatch) {
          const answer = answerMatch[1].trim()
          console.log('[callAI] Extracted answer, length:', answer.length)
          return answer
        }
        // If no "Answer:" marker, return the whole response
        console.log('[callAI] No Answer marker, returning full text, length:', fullText.length)
        return fullText
      }
      if (result.text) {
        return result.text
      }
    }
    
    // Fallback
    console.log('[callAI] Unexpected format, returning JSON')
    return JSON.stringify(data, null, 2).substring(0, 2000)

  } catch (modelError) {
    console.error('[callAI] Failed:', modelError instanceof Error ? modelError.message : modelError)
    throw modelError
  }
}