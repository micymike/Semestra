#!/usr/bin/env node
/**
 * Test the Groq API key with a chat completion.
 *
 *   node backend/test-groq.js
 *
 * Reads GROQ_API_KEY (and optional GROQ_MODEL) from backend/.env.
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const API_KEY = process.env.GROQ_API_KEY;
const MODEL = process.env.GROQ_MODEL || 'openai/gpt-oss-120b';
const BASE = 'https://api.groq.com/openai/v1';

async function main() {
  if (!API_KEY) {
    console.error('x GROQ_API_KEY is not set in backend/.env');
    process.exit(1);
  }

  console.log(`-> Using model: ${MODEL}`);

  // 1. Verify the key and list available models.
  const modelsRes = await fetch(`${BASE}/models`, {
    headers: { Authorization: `Bearer ${API_KEY}` },
  });
  console.log(`<- GET /models  HTTP ${modelsRes.status}`);
  if (!modelsRes.ok) {
    console.error('   Key rejected:', await modelsRes.text());
    process.exit(1);
  }
  const models = (await modelsRes.json()).data?.map((m) => m.id) ?? [];
  console.log(`   ${models.length} models available`);
  if (!models.includes(MODEL)) {
    console.warn(`   ! ${MODEL} is not in the available list - it may be retired.`);
  }

  // 2. Chat completion.
  const started = Date.now();
  const res = await fetch(`${BASE}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: MODEL,
      messages: [
        { role: 'system', content: 'You are a concise assistant.' },
        { role: 'user', content: 'Reply with exactly: Semestra Groq OK' },
      ],
      max_completion_tokens: 64,
    }),
  });
  const ms = Date.now() - started;
  const body = await res.json().catch(() => ({}));
  console.log(`<- POST /chat/completions  HTTP ${res.status}  (${ms} ms)`);

  if (!res.ok) {
    console.error('x Chat completion failed:');
    console.error(JSON.stringify(body, null, 2));
    process.exit(1);
  }

  console.log('   model :', body.model);
  console.log('   reply :', JSON.stringify(body.choices?.[0]?.message?.content));
  console.log('   usage :', JSON.stringify(body.usage));
  console.log('\nOK - Groq API key works.');
}

main().catch((err) => {
  console.error('x Unexpected error:', err?.message || err);
  process.exit(1);
});
