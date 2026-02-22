const AZURE_OPENAI_KEY = process.env.EXPO_PUBLIC_AZURE_OPENAI_API_KEY;
const AZURE_OPENAI_ENDPOINT = process.env.EXPO_PUBLIC_AZURE_OPENAI_ENDPOINT;
const DEPLOYMENT_NAME = 'gpt-4.1';

export async function queryAI(query: string, context: any): Promise<string> {
  try {
    const url = `${AZURE_OPENAI_ENDPOINT}/openai/deployments/${DEPLOYMENT_NAME}/chat/completions?api-version=2024-02-15-preview`;
    
    const messages = [
      {
        role: 'system',
        content: `You are Semestra AI, a helpful academic assistant. Context: ${JSON.stringify(context)}. Help students with their coursework, deadlines, and study materials. Remember previous conversations to provide personalized assistance.`,
      },
      ...(context.conversationHistory || []),
      { role: 'user', content: query },
    ];
    
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-key': AZURE_OPENAI_KEY || '',
      },
      body: JSON.stringify({
        messages,
        temperature: 0.7,
        max_tokens: 800,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('Azure OpenAI error:', response.status, errorText);
      throw new Error(`Azure OpenAI error: ${response.status}`);
    }

    const data = await response.json();
    return data.choices[0].message.content;
  } catch (error) {
    console.error('queryAI error:', error);
    throw error;
  }
}
