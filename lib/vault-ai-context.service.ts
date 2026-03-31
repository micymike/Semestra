import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

interface VaultNote {
  id: string;
  title: string;
  description?: string;
  category: string;
  content?: string;
  uploadDate: string;
  starred: boolean;
  pinned: boolean;
  ocr_text?: string;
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

  constructor() {
    this.supabase = createClient(
      process.env.EXPO_PUBLIC_SUPABASE_URL!,
      process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!
    );
  }

  async initialize(userId: string) {
    this.userId = userId;
    await this.loadContext();
  }

  private async loadContext(): Promise<void> {
    if (!this.userId) return;

    try {
      const cachedContext = await AsyncStorage.getItem(`VAULT_AI_CONTEXT_${this.userId}`);
      if (cachedContext) {
        this.contextCache = JSON.parse(cachedContext);
      }
    } catch (error) {
      console.error('[VaultAIContext] Error loading cached context:', error);
    }
  }

  private async saveContext(): Promise<void> {
    if (!this.userId || !this.contextCache) return;

    try {
      await AsyncStorage.setItem(
        `VAULT_AI_CONTEXT_${this.userId}`,
        JSON.stringify(this.contextCache)
      );
    } catch (error) {
      console.error('[VaultAIContext] Error saving context:', error);
    }
  }

  async updateContext(notes: VaultNote[]): Promise<void> {
    if (!this.userId) return;
    
    // Add null check for notes
    if (!notes || !Array.isArray(notes)) {
      console.warn('[VaultAIContext] Notes parameter is null or not an array');
      return;
    }

    // Process notes for AI context
    if (!notes || notes.length === 0) {
      console.warn('[VaultAIContext] No notes to process');
      return;
    }
    
    const recentNotes = notes
      .sort((a, b) => new Date(b.uploadDate).getTime() - new Date(a.uploadDate).getTime())
      .slice(0, 10); // Last 10 notes

    const starredNotes = notes.filter(note => note.starred).slice(0, 5); // Top 5 starred

    // Count by category
    const categories: { [key: string]: number } = {};
    notes.forEach(note => {
      if (note && note.category) {
        categories[note.category] = (categories[note.category] || 0) + 1;
      }
    });
    
    // Extract content from notes (OCR text, description, or title)
    const processedNotes = notes.map(note => ({
      ...note,
      content: note.ocr_text || note.description || note.title,
      summary: this.generateNoteSummary(note)
    }));
    
    this.contextCache = {
      notes: processedNotes,
      recentNotes,
      starredNotes,
      categories,
      lastSync: new Date().toISOString()
    };
    
    await this.saveContext();
  }

  private generateNoteSummary(note: VaultNote): string {
    // Add null check for note
    if (!note) {
      return 'Unknown note';
    }
    
    // Create a concise summary for AI context
    const content = note.ocr_text || note.description || note.title || 'Untitled note';
    const maxLength = 200;
    
    if (content.length <= maxLength) return content;
    
    return content.substring(0, maxLength) + '...';
  }

  getContextForAI(): string {
    if (!this.contextCache) return '';

    const { recentNotes, starredNotes, categories } = this.contextCache;
    
    let context = 'STUDENT VAULT NOTES CONTEXT:\n\n';
    
    // Add category overview
    if (Object.keys(categories).length > 0) {
      context += 'Categories Overview:\n';
      Object.entries(categories).forEach(([category, count]) => {
        context += `- ${category}: ${count} notes\n`;
      });
      context += '\n';
    }

    // Add starred notes
    if (starredNotes.length > 0) {
      context += 'Starred Notes (Important):\n';
      starredNotes.forEach((note, index) => {
        context += `${index + 1}. ${note.title}\n`;
        if (note.description) {
          context += `   ${note.description.substring(0, 100)}${note.description.length > 100 ? '...' : ''}\n`;
        }
      });
      context += '\n';
    }

    // Add recent notes
    if (recentNotes.length > 0) {
      context += 'Recent Notes:\n';
      recentNotes.forEach((note, index) => {
        context += `${index + 1}. ${note.title} (${note.category})\n`;
        const summary = this.generateNoteSummary(note);
        if (summary && summary !== note.title) {
          context += `   ${summary}\n`;
        }
      });
      context += '\n';
    }

    return context;
  }

  async getRelevantNotesForQuery(query: string): Promise<VaultNote[]> {
    if (!this.contextCache) return [];

    const { notes } = this.contextCache;
    const queryLower = query.toLowerCase();
    
    // Simple relevance scoring based on title, description, and content
    const scoredNotes = notes.map(note => {
      let score = 0;
      
      // Title matches
      if (note.title.toLowerCase().includes(queryLower)) {
        score += 10;
      }
      
      // Description matches
      if (note.description?.toLowerCase().includes(queryLower)) {
        score += 5;
      }
      
      // Content matches
      if (note.content?.toLowerCase().includes(queryLower)) {
        score += 3;
      }
      
      // Category matches
      if (note.category.toLowerCase().includes(queryLower)) {
        score += 2;
      }
      
      // Boost starred notes
      if (note.starred) {
        score += 2;
      }
      
      return { note, score };
    });

    // Return top 5 most relevant notes
    return scoredNotes
      .filter(item => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
      .map(item => item.note);
  }

  async syncWithVault(unitId: string): Promise<void> {
    if (!this.userId) return;

    try {
      // Get cached vault data
      const vaultData = await AsyncStorage.getItem(`VAULT_${unitId}`);
      if (vaultData) {
        const notes = JSON.parse(vaultData);
        await this.updateContext(notes);
      }
    } catch (error) {
      console.error('[VaultAIContext] Error syncing with vault:', error);
    }
  }

  clearContext(): void {
    this.contextCache = null;
  }
}

// Export singleton instance
export const vaultAIContext = new VaultAIContextService();
