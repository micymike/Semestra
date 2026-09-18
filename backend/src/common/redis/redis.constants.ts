// Redis key prefixes and TTL values
export const REDIS_KEYS = {
  EMBEDDING: 'emb',
  FILE_EMBEDDING: 'file-emb',
  SEARCH_RESULT: 'srch',
  USER_SESSION: 'sess',
  RATE_LIMIT: 'rl',
  AI_RESPONSE: 'ai-resp',
} as const;

export const REDIS_TTL = {
  // Embeddings - cached for 7 days (expensive API calls)
  EMBEDDING: 60 * 60 * 24 * 7,
  // File embeddings - cached for 7 days
  FILE_EMBEDDING: 60 * 60 * 24 * 7,
  // Search results - cached for 1 hour
  SEARCH_RESULT: 60 * 60,
  // User sessions - cached for 24 hours
  USER_SESSION: 60 * 60 * 24,
  // Rate limiting - short TTL
  RATE_LIMIT: 60,
  // AI responses - different TTL per action type
  AI_CHAT: 60 * 60,           // 1 hour for general chat
  AI_QUIZ: 60 * 60 * 4,      // 4 hours for quiz generation (content is static)
  AI_ESSAY: 0,                // no cache for streaming essay (not cached anyway)
} as const;
