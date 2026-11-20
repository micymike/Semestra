/**
 * Enhanced AI Context Service with Semantic Search
 * Integrates embedding and extraction clients for intelligent document retrieval
 */

import { createClient } from "@supabase/supabase-js";
import { embeddingClient } from "./embedding-client";
import { extractionClient } from "./extraction-client";
import { toExcerpt, type TutorNoteSource } from "./tutor-note-sources";
import { vaultAIContext, VaultNote } from "./vault-ai-context.service";

interface SemanticSearchResult {
  note: VaultNote;
  relevanceScore: number;
  matchType: 'semantic' | 'keyword' | 'tag';
  matchedChunks?: string[];
}

interface EnhancedContext {
  notes: VaultNote[];
  semanticResults: SemanticSearchResult[];
  recentNotes: VaultNote[];
  starredNotes: VaultNote[];
  categories: { [key: string]: number };
  lastSync: string;
}

export class EnhancedAIContextService {
  private supabase: any;
  private userId: string | null = null;
  private contextCache: EnhancedContext | null = null;

  constructor() {
    // No session persistence: this is an auxiliary client, and persisting would
    // share the app's storage key with the real client (browser "Multiple
    // GoTrueClient instances" warning, plus possible session thrash).
    this.supabase = createClient(
      process.env.EXPO_PUBLIC_SUPABASE_URL!,
      process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
  }

  async initialize(userId: string) {
    this.userId = userId;
    this.contextCache = null;
    // Initialize the base vault context as well
    await vaultAIContext.initialize(userId);
  }

  /**
   * Perform semantic search across user's documents
   */
  async semanticSearch(
    query: string, 
    unitId?: string,
    options: {
      threshold?: number;
      maxResults?: number;
      includeContent?: boolean;
    } = {}
  ): Promise<SemanticSearchResult[]> {
    if (!this.userId) return [];

    try {
      const { threshold = 0.7, maxResults = 10, includeContent = false } = options;

      // Check if embedding service is available with timeout
      try {
        const healthCheck = await Promise.race([
          embeddingClient.healthCheck(),
          new Promise((resolve) => setTimeout(() => resolve({ success: false, message: 'Timeout' }), 3000))
        ]);

        if (!(healthCheck as any).success) {
          console.log("[EnhancedAI] Embedding service unavailable, using keyword search");
          return this.keywordSearch(query, unitId, options);
        }
      } catch (healthError) {
        console.log("[EnhancedAI] Health check failed, using keyword search");
        return this.keywordSearch(query, unitId, options);
      }

      // First, try semantic search using embeddings
      const semanticResults = await Promise.race([
        embeddingClient.semanticSearch(query, {
          provider: 'huggingface',
          threshold,
        }),
        new Promise((resolve) => setTimeout(() => resolve({ success: false, message: 'Timeout' }), 10000))
      ]);

      if ((semanticResults as any).success && (semanticResults as any).data?.results && (semanticResults as any).data.results.length > 0) {
        console.log(`[EnhancedAI] Found ${(semanticResults as any).data.results.length} semantic matches`);

        // Convert semantic results to our format
        const results: SemanticSearchResult[] = [];

        for (const result of (semanticResults as any).data.results) {
          try {
            // Get the file metadata with timeout
            const { data: fileData } = await Promise.race([
              this.supabase
                .from("files")
                .select("id, title, description, category, created_at, is_starred, is_pinned, tags, file_url, file_type, file_size")
                .eq("id", result.fileId)
                .eq("uploader_id", this.userId)
                .single(),
              new Promise((resolve) => setTimeout(() => resolve({ data: null, error: 'Timeout' }), 5000))
            ]);

            if (fileData) {
              const note: VaultNote = {
                id: fileData.id,
                title: fileData.title || "Untitled",
                description: fileData.description || "",
                category: fileData.category || "NOTES",
                content: includeContent ? result.chunkText : "",
                uploadDate: fileData.created_at,
                starred: !!fileData.is_starred,
                pinned: !!fileData.is_pinned,
                tags: Array.isArray(fileData.tags) ? fileData.tags : [],
                file_url: fileData.file_url,
                file_type: fileData.file_type,
                file_size: fileData.file_size,
              };

              results.push({
                note,
                relevanceScore: result.similarity,
                matchType: 'semantic',
                matchedChunks: [result.chunkText],
              });
            }
          } catch (fileError) {
            console.error("[EnhancedAI] Error processing semantic result:", fileError);
            // Continue with other results
          }
        }

        return results.slice(0, maxResults);
      }

      // Fallback to keyword search if semantic search fails
      return this.keywordSearch(query, unitId, options);
    } catch (error) {
      console.error("[EnhancedAI] Semantic search error:", error);
      // Fallback to keyword search
      return this.keywordSearch(query, unitId, options);
    }
  }

  /**
   * Fallback keyword search
   */
  private async keywordSearch(
    query: string,
    unitId?: string,
    options: { maxResults?: number } = {}
  ): Promise<SemanticSearchResult[]> {
    if (!this.userId) return [];

    try {
      const { maxResults = 10 } = options;
      const queryLower = query.toLowerCase();

      let dbQuery = this.supabase
        .from("files")
        .select("id, title, description, category, created_at, is_starred, is_pinned, tags, file_url, file_type, file_size")
        .eq("uploader_id", this.userId);

      if (unitId) {
        dbQuery = dbQuery.eq("unit_id", unitId);
      }

      const { data: files, error } = await dbQuery;
      if (error || !files) return [];

      const results: SemanticSearchResult[] = files
        .map((file: any) => {
          const note: VaultNote = {
            id: file.id,
            title: file.title || "Untitled",
            description: file.description || "",
            category: file.category || "NOTES",
            uploadDate: file.created_at,
            starred: !!file.is_starred,
            pinned: !!file.is_pinned,
            tags: Array.isArray(file.tags) ? file.tags : [],
            file_url: file.file_url,
            file_type: file.file_type,
            file_size: file.file_size,
          };

          let score = 0;
          let matchType: 'keyword' | 'tag' = 'keyword';

          // Title match
          if (file.title?.toLowerCase().includes(queryLower)) {
            score += 10;
          }

          // Description match
          if (file.description?.toLowerCase().includes(queryLower)) {
            score += 5;
          }

          // Tag match
          if (file.tags?.some((tag: string) => tag.toLowerCase().includes(queryLower))) {
            score += 8;
            matchType = 'tag';
          }

          // Category match
          if (file.category?.toLowerCase().includes(queryLower)) {
            score += 3;
          }

          return {
            note,
            relevanceScore: score,
            matchType,
          };
        })
        .filter((result: any) => result.relevanceScore > 0)
        .sort((a: any, b: any) => b.relevanceScore - a.relevanceScore)
        .slice(0, maxResults);

      return results;
    } catch (error) {
      console.error("[EnhancedAI] Keyword search error:", error);
      return [];
    }
  }

  /**
   * Get enhanced context for AI with semantic search results
   */
  async getEnhancedContextForAI(
    query: string,
    unitId?: string,
    options: {
      maxSemanticResults?: number;
      includeRecent?: boolean;
      includeStarred?: boolean;
    } = {}
  ): Promise<string> {
    return (await this.getContextWithSourcesForAI(query, unitId, options)).text;
  }

  /**
   * Same prompt text as getEnhancedContextForAI, plus the structured notes
   * that were injected — the tutor stamps these onto its answer as "Sources".
   */
  async getContextWithSourcesForAI(
    query: string,
    unitId?: string,
    options: {
      maxSemanticResults?: number;
      includeRecent?: boolean;
      includeStarred?: boolean;
    } = {}
  ): Promise<{ text: string; sources: TutorNoteSource[] }> {
    if (!this.userId) return { text: "", sources: [] };

    try {
      const {
        maxSemanticResults = 5,
        includeRecent = true,
        includeStarred = true,
      } = options;

      let context = "ENHANCED DOCUMENT CONTEXT:\n\n";

      // Perform semantic search
      const semanticResults = await this.semanticSearch(query, unitId, {
        threshold: 0.6,
        maxResults: maxSemanticResults,
        includeContent: true,
      });

      const sources: TutorNoteSource[] = semanticResults.map((result) => ({
        id: result.note.id,
        title: result.note.title || "Untitled",
        // Chunk head + description head: mirrors the injected block and gives
        // the attribution gate the full passage the model actually saw.
        excerpt: toExcerpt(
          [result.matchedChunks?.[0], result.note.description].filter(Boolean).join(' '),
        ),
        via: 'vault',
      }));

      if (semanticResults.length > 0) {
        context += "SEMANTICALLY RELEVANT DOCUMENTS:\n";
        semanticResults.forEach((result, index) => {
          context += `${index + 1}. ${result.note.title} (Relevance: ${(result.relevanceScore * 100).toFixed(1)}%)\n`;
          context += `   Type: ${result.note.file_type || 'Document'} | Category: ${result.note.category}\n`;

          if (result.matchedChunks && result.matchedChunks.length > 0) {
            context += `   Relevant Content: ${result.matchedChunks[0].substring(0, 300)}...\n`;
          }

          if (result.note.description) {
            context += `   Description: ${result.note.description.substring(0, 200)}...\n`;
          }

          context += "\n";
        });
        context += "---\n\n";
      }

      // Add traditional context from vault
      const traditionalContext = vaultAIContext.getContextForAI();
      if (traditionalContext) {
        context += traditionalContext;
      }

      return { text: context, sources };
    } catch (error) {
      console.error("[EnhancedAI] Error getting enhanced context:", error);
      // Fallback to traditional context
      return { text: vaultAIContext.getContextForAI(), sources: [] };
    }
  }

  /**
   * Extract and process a new file for AI context
   */
  async processFileForAI(
    fileId: string,
    fileName: string,
    fileUrl: string,
    unitId: string,
    mimeType: string = 'application/pdf'
  ): Promise<{ success: boolean; extractedText?: string; error?: string }> {
    try {
      // First try to get existing embedded content with timeout
      const embeddedContent = await Promise.race([
        vaultAIContext.getEmbeddedContent(fileId),
        new Promise((resolve: any) => setTimeout(() => resolve(''), 5000))
      ]);
      
      if (embeddedContent && typeof embeddedContent === 'string' && embeddedContent.length > 0) {
        console.log(`[EnhancedAI] Using existing embedded content for ${fileName}`);
        return {
          success: true,
          extractedText: embeddedContent,
        };
      }

      // Check if extraction service is available
      try {
        const healthCheck = await Promise.race([
          extractionClient.healthCheck(),
          new Promise((resolve) => setTimeout(() => resolve({ success: false, message: 'Timeout' }), 3000))
        ]);

        if (!(healthCheck as any).success) {
          console.log(`[EnhancedAI] Extraction service unavailable for ${fileName}`);
          return {
            success: false,
            error: 'Extraction service unavailable',
          };
        }
      } catch (healthError) {
        console.log(`[EnhancedAI] Health check failed for extraction service`);
        return {
          success: false,
          error: 'Extraction service unavailable',
        };
      }

      // If no embedded content, extract text with timeout
      console.log(`[EnhancedAI] Extracting text from ${fileName}`);
      const extractionResult = await Promise.race([
        extractionClient.extractTextWithProgress(
          {
            fileId,
            fileName,
            fileUrl,
            unitId,
            mimeType,
          },
          (progress: number, status: string) => {
            console.log(`[EnhancedAI] Extraction progress: ${progress}% - ${status}`);
          }
        ),
        new Promise((resolve) => setTimeout(() => resolve({ success: false, error: 'Timeout' }), 30000))
      ]);

      if ((extractionResult as any).success && (extractionResult as any).data?.extractedText) {
        console.log(`[EnhancedAI] Successfully extracted ${(extractionResult as any).data.extractedText.length} characters`);
        return {
          success: true,
          extractedText: (extractionResult as any).data.extractedText,
        };
      } else {
        throw new Error((extractionResult as any).error || 'Extraction failed');
      }
    } catch (error) {
      console.error(`[EnhancedAI] Error processing file ${fileId}:`, error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Get intelligent suggestions based on user's query and documents
   */
  async getIntelligentSuggestions(
    query: string,
    unitId?: string,
    maxSuggestions: number = 5
  ): Promise<string[]> {
    try {
      const suggestions: string[] = [];

      // Get semantic search results
      const semanticResults = await this.semanticSearch(query, unitId, {
        threshold: 0.5,
        maxResults: maxSuggestions * 2,
      });

      // Generate suggestions based on document titles and categories
      const categories = new Set<string>();
      const titles = new Set<string>();

      semanticResults.forEach((result) => {
        if (result.note.category) {
          categories.add(result.note.category);
        }
        if (result.note.title) {
          titles.add(result.note.title);
        }
      });

      // Add category-based suggestions
      categories.forEach((category) => {
        suggestions.push(`Tell me about ${category.toLowerCase()} materials`);
        suggestions.push(`Show me important ${category.toLowerCase()} notes`);
      });

      // Add title-based suggestions
      Array.from(titles).slice(0, 3).forEach((title) => {
        suggestions.push(`Explain concepts from ${title}`);
        suggestions.push(`Summarize key points in ${title}`);
      });

      // Add general suggestions
      suggestions.push("What are the main topics in my documents?");
      suggestions.push("Find documents related to my current studies");
      suggestions.push("Show me my most important files");

      return suggestions.slice(0, maxSuggestions);
    } catch (error) {
      console.error("[EnhancedAI] Error getting suggestions:", error);
      return [
        "What are the main topics in my documents?",
        "Find documents related to my current studies",
        "Show me my most important files",
      ];
    }
  }

  /**
   * Sync with vault and update enhanced context
   */
  async syncEnhancedContext(unitId?: string): Promise<void> {
    if (!this.userId) return;

    try {
      // Sync base vault context first
      await vaultAIContext.syncWithVault(unitId);

      // Get base notes
      const baseNotes = vaultAIContext.getAllNotes();

      // Create enhanced context
      this.contextCache = {
        notes: baseNotes,
        semanticResults: [], // Will be populated on demand
        recentNotes: baseNotes
          .sort((a, b) => new Date(b.uploadDate).getTime() - new Date(a.uploadDate).getTime())
          .slice(0, 10),
        starredNotes: baseNotes.filter((note) => note.starred).slice(0, 5),
        categories: this.calculateCategories(baseNotes),
        lastSync: new Date().toISOString(),
      };

      console.log(`[EnhancedAI] Synced enhanced context with ${baseNotes.length} notes`);
    } catch (error) {
      console.error("[EnhancedAI] Error syncing enhanced context:", error);
    }
  }

  private calculateCategories(notes: VaultNote[]): { [key: string]: number } {
    const categories: { [key: string]: number } = {};
    notes.forEach((note) => {
      if (note.category) {
        categories[note.category] = (categories[note.category] || 0) + 1;
      }
    });
    return categories;
  }

  /**
   * Get context with intelligent document retrieval
   */
  async getContextForAI(
    query: string,
    unitId?: string,
    options: {
      useSemanticSearch?: boolean;
      maxResults?: number;
    } = {}
  ): Promise<string> {
    const { useSemanticSearch = true, maxResults = 5 } = options;

    if (useSemanticSearch) {
      return this.getEnhancedContextForAI(query, unitId, {
        maxSemanticResults: maxResults,
      });
    } else {
      // Fallback to traditional context
      await this.syncEnhancedContext(unitId);
      return vaultAIContext.getContextForAI();
    }
  }

  /**
   * Check if services are healthy
   */
  async checkServicesHealth(): Promise<{
    embedding: boolean;
    extraction: boolean;
    database: boolean;
  }> {
    const defaultHealth = {
      embedding: false,
      extraction: false,
      database: false,
    };

    try {
      // Check embedding service with timeout
      const embeddingHealth = await Promise.race([
        embeddingClient.healthCheck(),
        new Promise((resolve) => setTimeout(() => resolve({ success: false, message: 'Timeout' }), 5000))
      ]);

      // Check extraction service with timeout
      const extractionHealth = await Promise.race([
        extractionClient.healthCheck(),
        new Promise((resolve) => setTimeout(() => resolve({ success: false, message: 'Timeout' }), 5000))
      ]);

      // Test database connection with timeout
      const databaseHealth = await Promise.race([
        this.supabase
          .from("files")
          .select("id")
          .limit(1),
        new Promise((resolve) => setTimeout(() => resolve({ data: null, error: 'Timeout' }), 3000))
      ]);

      const dbResult = await databaseHealth;
      const databaseOk = !dbResult.error && dbResult.data !== null;

      return {
        embedding: (embeddingHealth as any).success || false,
        extraction: (extractionHealth as any).success || false,
        database: databaseOk,
      };
    } catch (error) {
      console.error("[EnhancedAI] Health check error:", error);
      return defaultHealth;
    }
  }

  clearContext(): void {
    this.contextCache = null;
    vaultAIContext.clearContext();
  }
}

// Export singleton instance
export const enhancedAIContext = new EnhancedAIContextService();
