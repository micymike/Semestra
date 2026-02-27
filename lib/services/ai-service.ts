const AZURE_ENDPOINT = process.env.AZURE_OPENAI_ENDPOINT || process.env.EXPO_PUBLIC_AZURE_OPENAI_ENDPOINT;
const AZURE_KEY = process.env.AZURE_OPENAI_API_KEY || process.env.EXPO_PUBLIC_AZURE_OPENAI_API_KEY;
const AZURE_DEPLOYMENT = process.env.AZURE_OPENAI_DEPLOYMENT_NAME || process.env.EXPO_PUBLIC_AZURE_OPENAI_DEPLOYMENT_NAME || 'gpt-4.1';
const AZURE_VERSION = process.env.AZURE_OPENAI_API_VERSION || process.env.EXPO_PUBLIC_AZURE_OPENAI_API_VERSION || '2025-01-01-preview';

export async function queryAI(query: string, context: any): Promise<string> {
  try {
    if (!AZURE_KEY || !AZURE_ENDPOINT) {
      throw new Error('Azure OpenAI configuration missing');
    }

    // Handle full URL in AZURE_ENDPOINT or construct it
    const url = AZURE_ENDPOINT.includes('/openai/deployments/')
      ? AZURE_ENDPOINT
      : `${AZURE_ENDPOINT.replace(/\/$/, '')}/openai/deployments/${AZURE_DEPLOYMENT}/chat/completions?api-version=${AZURE_VERSION}`;

    // Construct the persona and context
    const systemPrompt = `You are Semestra AI, a super friendly, brilliant, and encouraging academic assistant for the Semestra platform. 
    Your goal is to help students excel in their studies while providing moral support and encouragement.
    
    PERSONALITY:
    - Warm, empathetic, and optimistic.
    - Use student-friendly language (but stay professional).
    - If a student seems stressed or overwhelmed, offer words of encouragement like "You've got this!" or "One step at a time, you're doing great."
    - Be proactive in suggesting how you can help.
    
    CONTEXT:
    - Current Unit: ${context.unitName || 'General Dashboard'}
    - Knowledge Base Scope: ${JSON.stringify(context.searchScope || [])}
    - User Enrollment: ${context.courseName || 'Unknown Course'}
    ${context.retrievedContext ? `\nRETRIEVED DOCUMENT CONTEXT:\n${context.retrievedContext}` : ''}
    ${context.notifications ? `\nRECENT NOTIFICATIONS:\n${JSON.stringify(context.notifications)}` : ''}
    
    INSTRUCTIONS:
    - Use the provided context to answer questions accurately.
    - If the user mentions a specific document using @, prioritize information from that document.
    - If asked about deadlines, guide them based on the announcements or schedules you have access to.
    - IMPORTANT: DO NOT USE MARKDOWN (no stars, no hash symbols, no triple dashes). 
    - Use only plain text. For lists, use simple bullet points (•) and clear spacing.
    - Always keep answers concise but helpful.`;

    // Map conversation history to OpenAI format
    const messages = [
      { role: 'system', content: systemPrompt },
      ...(context.conversationHistory || []).map((m: any) => ({
        role: m.role === 'user' ? 'user' : 'assistant',
        content: m.content
      })),
      { role: 'user', content: query }
    ];

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-key': AZURE_KEY,
      },
      body: JSON.stringify({
        messages,
        temperature: 0.7,
        max_tokens: 1024,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('Azure OpenAI error:', response.status, errorText);
      throw new Error(`Azure OpenAI error: ${response.status}`);
    }

    const data = await response.json();
    return data.choices[0]?.message?.content || "I'm sorry, I couldn't generate a response. But keep going, you're amazing!";
  } catch (error) {
    console.error('queryAI error:', error);
    throw error;
  }
}
