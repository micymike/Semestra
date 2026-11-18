import { createClient } from "@supabase/supabase-js";

export interface VaultNote {
  id: string;
  title: string;
  description?: string;
  category: string;
  content?: string;
  uploadDate: string;
  starred: boolean;
  pinned: boolean;
  ocr_text?: string;
  tags?: string[];
  file_url?: string;
  file_type?: string;
  file_size?: number;
}

interface AIContext {
  notes: VaultNote[];
  recentNotes: VaultNote[];
  starredNotes: VaultNote[];
  categories: { [key: string]: number };
  lastSync: string;
}

export class VaultAIContextService {
  private supabase: any;
  private userId: string | null = null;
  private contextCache: AIContext | null = null;

  private static readonly ASYNC_STORAGE_ITEM_LIMIT = 300000; // 300KB safe limit for CursorWindow
  private static readonly MAX_NOTES_TO_KEEP = 120;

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
  }

  private async fetchVaultNotes(unitId?: string): Promise<VaultNote[]> {
    if (!this.userId) return [];

    try {
      let query = this.supabase
        .from("files")
        .select(
          "id,title,description,category,created_at,is_starred,is_pinned,tags,file_url,file_type,file_size",
        )
        .eq("uploader_id", this.userId);

      if (unitId) {
        query = query.eq("unit_id", unitId);
      }

      const { data, error } = await query;
      if (error) {
        console.error("[VaultAIContext] Fetch notes error:", error);
        return [];
      }

      if (!Array.isArray(data)) return [];

      return data.map((item: any) => ({
        id: item.id,
        title: item.title || "Untitled",
        description: item.description || "",
        category: item.category || "NOTES",
        content: item.description || item.title || "",
        uploadDate: item.created_at
          ? new Date(item.created_at).toISOString()
          : new Date().toISOString(),
        starred: !!item.is_starred,
        pinned: !!item.is_pinned,
        ocr_text: "",
        tags: Array.isArray(item.tags) ? item.tags : [],
        file_url: item.file_url,
        file_type: item.file_type,
        file_size: item.file_size,
      }));
    } catch (error) {
      console.error("[VaultAIContext] Error fetching vault notes:", error);
      return [];
    }
  }

  async updateContext(notes: VaultNote[]): Promise<void> {
    if (!this.userId) return;

    // Add null check for notes
    if (!notes || !Array.isArray(notes)) {
      console.warn("[VaultAIContext] Notes parameter is null or not an array");
      return;
    }

    // Process notes for AI context
    if (!notes || notes.length === 0) {
      console.warn("[VaultAIContext] No notes to process");
      return;
    }

    const recentNotes = notes
      .sort(
        (a, b) =>
          new Date(b.uploadDate).getTime() - new Date(a.uploadDate).getTime(),
      )
      .slice(0, 10); // Last 10 notes

    const starredNotes = notes.filter((note) => note.starred).slice(0, 5); // Top 5 starred

    // Count by category
    const categories: { [key: string]: number } = {};
    notes.forEach((note) => {
      if (note && note.category) {
        categories[note.category] = (categories[note.category] || 0) + 1;
      }
    });

    // Extract content from notes (OCR text, description, or title)
    const processedNotes = notes.map((note) => ({
      ...note,
      content: note.ocr_text || note.description || note.title,
      summary: this.generateNoteSummary(note),
    }));

    this.contextCache = {
      notes: processedNotes,
      recentNotes,
      starredNotes,
      categories,
      lastSync: new Date().toISOString(),
    };
  }

  private generateNoteSummary(note: VaultNote): string {
    // Add null check for note
    if (!note) {
      return "Unknown note";
    }

    // Create a concise summary for AI context
    const content =
      note.ocr_text || note.description || note.title || "Untitled note";
    const maxLength = 200;

    if (content.length <= maxLength) return content;

    return content.substring(0, maxLength) + "...";
  }

  getContextForAI(): string {
    if (!this.contextCache) return "";

    const { recentNotes, starredNotes, categories } = this.contextCache;

    let context = "STUDENT VAULT NOTES CONTEXT:\n\n";

    // Add category overview
    if (Object.keys(categories).length > 0) {
      context += "Categories Overview:\n";
      Object.entries(categories).forEach(([category, count]) => {
        context += `- ${category}: ${count} notes\n`;
      });
      context += "\n";
    }

    // Add starred notes
    if (starredNotes.length > 0) {
      context += "Starred Notes (Important):\n";
      starredNotes.forEach((note, index) => {
        context += `${index + 1}. ${note.title}\n`;
        if (note.description) {
          context += `   ${note.description.substring(0, 100)}${note.description.length > 100 ? "..." : ""}\n`;
        }
        if (note.file_url) {
          context += `   Link: ${note.file_url}\n`;
        }
      });
      context += "\n";
    }

    // Add recent notes
    if (recentNotes.length > 0) {
      context += "Recent Notes:\n";
      recentNotes.forEach((note, index) => {
        context += `${index + 1}. ${note.title} (${note.category})\n`;
        const summary = this.generateNoteSummary(note);
        if (summary && summary !== note.title) {
          context += `   ${summary}\n`;
        }
        if (note.file_url) {
          context += `   Link: ${note.file_url}\n`;
        }
      });
      context += "\n";
    }

    return context;
  }

  async getRelevantNotesForQuery(query: string): Promise<VaultNote[]> {
    if (!this.contextCache) return [];

    const { notes } = this.contextCache;
    const queryLower = (query || "").toLowerCase();

    // Extract @ tagged note names or topics from query
    const tagRegex = /@([a-z0-9_-]+)/gi;
    const queryTags = new Set<string>();
    let match;

    while ((match = tagRegex.exec(queryLower)) !== null) {
      if (match[1]) queryTags.add(match[1].toLowerCase());
    }

    const scoredNotes = notes.map((note) => {
      let score = 0;

      const noteTitleLower = note.title?.toLowerCase() || "";
      const noteDescriptionLower = note.description?.toLowerCase() || "";
      const noteContentLower = note.content?.toLowerCase() || "";
      const noteTags = (note.tags || []).map((tag) => tag.toLowerCase());

      // Prioritize notes by @ tag metadata if present
      if (queryTags.size > 0) {
        const hasTagMatch = [...queryTags].some((tag) => {
          return (
            noteTags.includes(tag) ||
            noteTitleLower.includes(tag) ||
            noteDescriptionLower.includes(tag) ||
            noteContentLower.includes(tag)
          );
        });

        if (hasTagMatch) {
          score += 60; // Very high priority
        }
      }

      // Title matches
      if (queryLower && noteTitleLower.includes(queryLower)) {
        score += 10;
      }

      // Description matches
      if (queryLower && noteDescriptionLower.includes(queryLower)) {
        score += 5;
      }

      // Content matches
      if (queryLower && noteContentLower.includes(queryLower)) {
        score += 3;
      }

      // Category matches
      if (queryLower && note.category?.toLowerCase().includes(queryLower)) {
        score += 2;
      }

      // Boost starred notes
      if (note.starred) {
        score += 2;
      }

      // Also match plain query for @note syntax without explicit metadata
      if (queryTags.size > 0 && !noteTags.length) {
        const unmatched = [...queryTags].some(
          (tag) =>
            noteTitleLower.includes(tag) ||
            noteDescriptionLower.includes(tag) ||
            noteContentLower.includes(tag),
        );
        if (unmatched) score += 20;
      }

      return { note, score };
    });

    // Return top 5 most relevant notes
    return scoredNotes
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
      .map((item) => item.note);
  }

  async syncWithVault(unitId?: string): Promise<void> {
    if (!this.userId) return;

    try {
      const notes = await this.fetchVaultNotes(unitId);
      if (notes.length > 0) {
        await this.updateContext(notes);
      }
    } catch (error) {
      console.error("[VaultAIContext] Error syncing with vault:", error);
    }
  }

  getAllNotes(): VaultNote[] {
    return this.contextCache?.notes || [];
  }

  /**
   * Notes currently surfaced to the model in the traditional context block
   * (starred + recent) — the "Sources" fallback when semantic search is down.
   */
  getSurfacedNotes(): VaultNote[] {
    if (!this.contextCache) return [];
    const seen = new Set<string>();
    const out: VaultNote[] = [];
    for (const note of [...this.contextCache.starredNotes, ...this.contextCache.recentNotes]) {
      if (note?.id && !seen.has(note.id)) {
        seen.add(note.id);
        out.push(note);
      }
    }
    return out.slice(0, 5);
  }

  async getEmbeddedContent(fileId: string): Promise<string> {
    if (!this.userId) return "";

    try {
      const { data, error } = await this.supabase
        .from("document_embeddings")
        .select("chunk_text, chunk_index")
        .eq("file_id", fileId)
        .order("chunk_index", { ascending: true })
        .limit(20); // Get up to 20 chunks

      if (error || !data || data.length === 0) {
        return "";
      }

      // Combine chunks into readable content
      return data
        .map((chunk: any) => chunk.chunk_text)
        .join("\n\n");
    } catch (error) {
      console.error("[VaultAIContext] Error fetching embedded content:", error);
      return "";
    }
  }

  async getEmbeddedContentForFiles(fileIds: string[]): Promise<string> {
    if (!this.userId || fileIds.length === 0) return "";

    try {
      const { data, error } = await this.supabase
        .from("document_embeddings")
        .select("chunk_text, file_id, chunk_index")
        .in("file_id", fileIds)
        .order("file_id", { ascending: true })
        .order("chunk_index", { ascending: true })
        .limit(50); // Max 50 chunks total

      if (error || !data || data.length === 0) {
        return "";
      }

      // Group by file and format
      const fileChunks: Record<string, string[]> = {};
      data.forEach((chunk: any) => {
        if (!fileChunks[chunk.file_id]) {
          fileChunks[chunk.file_id] = [];
        }
        fileChunks[chunk.file_id].push(chunk.chunk_text);
      });

      let result = "";
      for (const [fileId, chunks] of Object.entries(fileChunks)) {
        const file = this.contextCache?.notes.find((n) => n.id === fileId);
        result += `=== ${file?.title || "Document"} ===\n`;
        result += chunks.join("\n\n") + "\n\n";
      }

      return result;
    } catch (error) {
      console.error("[VaultAIContext] Error fetching embedded content:", error);
      return "";
    }
  }

  // Extract text directly from a file (no embeddings needed)
  async extractFileText(fileId: string, maxChars: number = 8000): Promise<string> {
    try {
      const response = await fetch(
        `${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/extract-text`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY}`,
            "apikey": process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
          },
          body: JSON.stringify({ fileId, maxChars }),
        }
      );

      if (!response.ok) {
        console.error("[VaultAIContext] Extract text failed:", response.status);
        return "";
      }

      const data = await response.json();
      return data.text || "";
    } catch (error) {
      console.error("[VaultAIContext] Error extracting file text:", error);
      return "";
    }
  }

  clearContext(): void {
    this.contextCache = null;
  }
}

// Export singleton instance
export const vaultAIContext = new VaultAIContextService();
