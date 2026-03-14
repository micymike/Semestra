import { vaultAIContext } from './vault-ai-context.service';
import AsyncStorage from '@react-native-async-storage/async-storage';

interface AIContextData {
  notes?: string[];
  quizResults?: any[];
  learningPath?: any[];
  vaultContext?: string;
  relevantNotes?: any[];
}

export class AIContextBridgeService {
  private static readonly AI_CONTEXT_KEY = 'STUDENT_AI_CONTEXT';
  private static readonly LAST_SYNC_KEY = 'AI_CONTEXT_LAST_SYNC';

  /**
   * Get comprehensive AI context including vault notes
   */
  static async getAIContext(userId: string): Promise<AIContextData> {
    try {
      // Get existing AI context
      const existingContext = await this.getExistingContext();
      
      // Get vault context
      const vaultContext = vaultAIContext.getContextForAI();
      
      // Get relevant notes based on recent activity
      const relevantNotes = await this.getRelevantNotesForContext();
      
      // Combine contexts
      const combinedContext: AIContextData = {
        ...existingContext,
        vaultContext: vaultContext,
        relevantNotes: relevantNotes.map(note => ({
          title: note.title,
          category: note.category,
          summary: note.description || note.title,
          starred: note.starred
        }))
      };

      return combinedContext;
    } catch (error) {
      console.error('[AIContextBridge] Error getting AI context:', error);
      return {};
    }
  }

  /**
   * Get existing AI context from storage
   */
  private static async getExistingContext(): Promise<AIContextData> {
    try {
      const context = await AsyncStorage.getItem(this.AI_CONTEXT_KEY);
      return context ? JSON.parse(context) : {};
    } catch (error) {
      console.error('[AIContextBridge] Error loading existing context:', error);
      return {};
    }
  }

  /**
   * Save AI context to storage
   */
  static async saveAIContext(context: AIContextData): Promise<void> {
    try {
      await AsyncStorage.setItem(this.AI_CONTEXT_KEY, JSON.stringify(context));
      await AsyncStorage.setItem(this.LAST_SYNC_KEY, new Date().toISOString());
    } catch (error) {
      console.error('[AIContextBridge] Error saving AI context:', error);
    }
  }

  /**
   * Get relevant notes for AI context based on various factors
   */
  private static async getRelevantNotesForContext(): Promise<any[]> {
    try {
      // Get cached notes for analysis
      const cachedNotes = await this.getCachedNotes();
      
      if (!cachedNotes || cachedNotes.length === 0) {
        return [];
      }

      // Score notes based on multiple factors
      const scoredNotes = cachedNotes.map(note => {
        let score = 0;
        
        // Starred notes get highest priority
        if (note.starred) score += 10;
        
        // Pinned notes get high priority
        if (note.pinned) score += 8;
        
        // Recent notes get medium priority
        const daysSinceUpload = this.getDaysSinceUpload(note.uploadDate);
        if (daysSinceUpload <= 7) score += 5;
        else if (daysSinceUpload <= 30) score += 3;
        
        // Category-based scoring
        if (note.category === 'NOTES') score += 3;
        if (note.category === 'ASSIGNMENTS') score += 4;
        
        // Content-rich notes get bonus
        if (note.description && note.description.length > 50) score += 2;
        
        return { note, score };
      });

      // Return top 10 most relevant notes
      return scoredNotes
        .sort((a, b) => b.score - a.score)
        .slice(0, 10)
        .map(item => item.note);
    } catch (error) {
      console.error('[AIContextBridge] Error getting relevant notes:', error);
      return [];
    }
  }

  /**
   * Get cached notes from AsyncStorage
   */
  private static async getCachedNotes(): Promise<any[]> {
    try {
      const keys = await AsyncStorage.getAllKeys();
      const vaultKeys = keys.filter(key => key.startsWith('VAULT_'));
      
      if (vaultKeys.length === 0) return [];
      
      // Get the most recent vault data
      const vaultData = await AsyncStorage.getItem(vaultKeys[0]);
      return vaultData ? JSON.parse(vaultData) : [];
    } catch (error) {
      console.error('[AIContextBridge] Error getting cached notes:', error);
      return [];
    }
  }

  /**
   * Calculate days since upload
   */
  private static getDaysSinceUpload(uploadDate: string): number {
    try {
      const upload = new Date(uploadDate);
      const now = new Date();
      const diffTime = Math.abs(now.getTime() - upload.getTime());
      return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    } catch {
      return 999; // Return large number if date is invalid
    }
  }

  /**
   * Update AI context when notes change
   */
  static async updateContextOnNoteChange(
    action: 'add' | 'update' | 'delete',
    noteData: any,
    unitId?: string
  ): Promise<void> {
    try {
      // Sync vault AI context
      if (unitId) {
        await vaultAIContext.syncWithVault(unitId);
      }

      // Get updated context
      const updatedContext = await this.getAIContext(noteData.user_id || 'current_user');
      
      // Save updated context
      await this.saveAIContext(updatedContext);
      
      console.log(`[AIContextBridge] Context updated on ${action} action`);
    } catch (error) {
      console.error('[AIContextBridge] Error updating context:', error);
    }
  }

  /**
   * Get context for specific AI query
   */
  static async getContextForQuery(
    query: string,
    userId: string
  ): Promise<string> {
    try {
      // Get relevant notes for this specific query
      const relevantNotes = await vaultAIContext.getRelevantNotesForQuery(query);
      
      let context = 'RELEVANT VAULT NOTES FOR QUERY:\n\n';
      
      if (relevantNotes.length > 0) {
        relevantNotes.forEach((note, index) => {
          context += `${index + 1}. ${note.title} (${note.category})\n`;
          
          if (note.description) {
            context += `   ${note.description.substring(0, 150)}${note.description.length > 150 ? '...' : ''}\n`;
          }
          
          if (note.ocr_text) {
            context += `   Content: ${note.ocr_text.substring(0, 100)}${note.ocr_text.length > 100 ? '...' : ''}\n`;
          }
          
          if (note.starred) {
            context += '   ⭐ STARRED\n';
          }
          
          context += '\n';
        });
      } else {
        context += 'No specific notes found for this query. General vault context will be used.\n';
      }
      
      return context;
    } catch (error) {
      console.error('[AIContextBridge] Error getting context for query:', error);
      return '';
    }
  }

  /**
   * Sync with UniConnect Learning Hub backend
   */
  static async syncWithBackend(userId: string): Promise<void> {
    try {
      const context = await this.getAIContext(userId);
      
      // Here you would make an API call to the UniConnect backend
      // For now, we'll just store it locally for the AI system to pick up
      const backendPayload = {
        student_id: userId,
        vault_context: context.vaultContext,
        relevant_notes: context.relevantNotes,
        last_updated: new Date().toISOString()
      };
      
      // Store for backend pickup
      await AsyncStorage.setItem('BACKEND_AI_CONTEXT', JSON.stringify(backendPayload));
      
      console.log('[AIContextBridge] Context synced for backend pickup');
    } catch (error) {
      console.error('[AIContextBridge] Error syncing with backend:', error);
    }
  }
}
