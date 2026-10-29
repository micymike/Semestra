import { supabase } from './supabase-client';
import { simpleFreeAI } from './simple-free-ai';

export interface ToolExecution {
  id: string;
  tool: string;
  input: string;
  output: string;
  timestamp: Date;
  duration: number;
}

export interface AITool {
  command: string;
  description: string;
  icon: string;
  label: string;
  category: 'analysis' | 'generation' | 'conversation';
  handler: (prompt: string, context: any) => Promise<string>;
  examples: string[];
}

export class AITutorTools {
  private tools: Map<string, AITool> = new Map();
  private executionHistory: ToolExecution[] = [];

  constructor() {
    this.registerTools();
  }

  private registerTools() {
    // /thinking - Deep Analysis Mode
    this.tools.set('/thinking', {
      command: '/thinking',
      description: 'Deep analysis with step-by-step reasoning',
      icon: '🧠',
      label: 'Deep Thinking',
      category: 'analysis',
      examples: [
        '/thinking Explain quantum computing',
        '/thinking Solve this complex math problem',
        '/thinking Analyze this business case'
      ],
      handler: this.handleThinking.bind(this)
    });

    // /agents - Specialized Report Generation
    this.tools.set('/agents', {
      command: '/agents',
      description: 'Generate professional reports with specialized agents',
      icon: '🤖',
      label: 'Multi-Agent',
      category: 'generation',
      examples: [
        '/agents Write medical case study',
        '/agents Create engineering report',
        '/agents Business analysis for startup'
      ],
      handler: this.handleAgents.bind(this)
    });

    // /human - Natural Conversation
    this.tools.set('/human', {
      command: '/human',
      description: 'Human-like conversational responses',
      icon: '👤',
      label: 'Human-like',
      category: 'conversation',
      examples: [
        '/human How are you today?',
        '/human Help me understand this concept',
        '/human Can you explain this simply?'
      ],
      handler: this.handleHuman.bind(this)
    });

    // /essay - Essay Writing Mode
    this.tools.set('/essay', {
      command: '/essay',
      description: 'Write academic essays up to 12 pages',
      icon: '📝',
      label: 'Essay Writer',
      category: 'generation',
      examples: [
        '/essay Write an essay on climate change',
        '/essay Discuss the impact of AI on education',
        '/essay Analyze the causes of World War I'
      ],
      handler: this.handleEssay.bind(this)
    });
  }

  async handleThinking(prompt: string, context: any): Promise<string> {
    const startTime = Date.now();
    
    try {
      const cleanPrompt = prompt.replace(/^\/thinking\s*/i, '').trim();
      const systemPrompt = `You are a deep analysis tutor. The student wants a thorough, step-by-step analysis of their question.

Break down the problem systematically:
1. Identify key components and assumptions
2. Analyze each part step by step with reasoning
3. Connect concepts and identify patterns
4. Provide a comprehensive solution with verification
5. Highlight key insights and takeaways

Be thorough and show your reasoning clearly. Use structured formatting with numbered steps.`;

      const messages = [
        { role: 'system', content: systemPrompt },
        ...(context?.conversationHistory || []),
        { role: 'user', content: cleanPrompt },
      ];

      const response = await simpleFreeAI.chatCompletion(messages, 'general', {
        temperature: 0.4,
        maxTokens: 4000,
      });

      const result = response?.choices?.[0]?.message?.content || 'I could not generate an analysis for that question.';

      const duration = Date.now() - startTime;
      this.logExecution('/thinking', prompt, result, duration);
      
      return result;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      return '❌ Error in thinking mode: ' + msg;
    }
  }

  async handleAgents(prompt: string, context: any): Promise<string> {
    const startTime = Date.now();
    
    try {
      const cleanPrompt = prompt.replace(/^\/agents\s*/i, '').trim();
      const domain = this.detectDomain(cleanPrompt);
      const agent = this.selectAgent(domain);
      
      const systemPrompt = `You are ${agent.name}, a specialized ${agent.specialization} expert. Generate a professional, structured report on the student's topic.

Structure your response with these sections:
${agent.sections.map((s, i) => `${i + 1}. ${s}`).join('\n')}

Be thorough, professional, and provide actionable insights. Use clear headings and structured formatting.`;

      const messages = [
        { role: 'system', content: systemPrompt },
        ...(context?.conversationHistory || []),
        { role: 'user', content: cleanPrompt },
      ];

      const response = await simpleFreeAI.chatCompletion(messages, 'general', {
        temperature: 0.5,
        maxTokens: 5000,
      });

      const result = response?.choices?.[0]?.message?.content || 'I could not generate a report for that topic.';

      const duration = Date.now() - startTime;
      this.logExecution('/agents', prompt, result, duration);
      
      return result;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      return '❌ Error in agents mode: ' + msg;
    }
  }

  async handleHuman(prompt: string, context: any): Promise<string> {
    const startTime = Date.now();
    
    try {
      const cleanPrompt = prompt.replace(/^\/human\s*/i, '').trim();
      const systemPrompt = `You are a warm, empathetic friend and study buddy. Talk naturally like a real person — not robotic, not overly formal. 

Respond to whatever the student says with genuine empathy and helpfulness. Be conversational, use casual language, and sound like someone who genuinely cares. If they're stressed, be supportive. If they have a question, answer it warmly. Just be human.`;

      const messages = [
        { role: 'system', content: systemPrompt },
        ...(context?.conversationHistory || []),
        { role: 'user', content: cleanPrompt },
      ];

      const response = await simpleFreeAI.chatCompletion(messages, 'general', {
        temperature: 0.8,
        maxTokens: 2000,
      });

      const result = response?.choices?.[0]?.message?.content || 'Hey! I\'m here to help. What\'s on your mind?';

      const duration = Date.now() - startTime;
      this.logExecution('/human', prompt, result, duration);
      
      return result;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      return '❌ Error in human mode: ' + msg;
    }
  }

  async handleEssay(prompt: string, context: any): Promise<string> {
    const startTime = Date.now();
    
    try {
      let result = '📝 **Essay Writing Mode Activated**\n\n';
      result += '**Topic:** ' + this.extractEssayTopic(prompt) + '\n';
      result += '**Mode:** Streaming (text appears as it writes)\n\n';
      result += '---\n\n';

      // The actual essay will be streamed from the queryAI function
      // This tool just sets up the mode indicator
      result += '*Essay generation started. Text will stream in real-time...*\n\n';
      result += '**Instructions:**\n';
      result += '- Write in natural academic tone\n';
      result += '- Use varied sentence structures\n';
      result += '- Include evidence and examples\n';
      result += '- Provide critical analysis\n';

      const duration = Date.now() - startTime;
      this.logExecution('/essay', prompt, result, duration);
      
      return result;
    } catch (error) {
      return '❌ Error in essay mode: ' + error.message;
    }
  }

  private extractEssayTopic(prompt: string): string {
    // Remove the /essay command prefix
    const cleaned = prompt.replace(/^\/essay\s*/i, '').trim();
    if (cleaned.length > 0) return cleaned.substring(0, 100);
    return 'General essay topic';
  }

  // Helper methods for /agents
  private detectDomain(prompt: string): string {
    if (/\b(medical|health|patient|diagnosis|treatment)\b/i.test(prompt)) return 'medical';
    if (/\b(engineering|technical|design|prototype|system)\b/i.test(prompt)) return 'engineering';
    if (/\b(business|market|financial|strategy|revenue)\b/i.test(prompt)) return 'business';
    if (/\b(legal|law|contract|regulation|compliance)\b/i.test(prompt)) return 'legal';
    return 'general';
  }

  private selectAgent(domain: string) {
    const agents = {
      medical: {
        name: 'Medical Expert',
        specialization: 'Healthcare & Medicine',
        sections: ['Patient History', 'Symptoms Analysis', 'Diagnosis', 'Treatment Plan', 'Prognosis']
      },
      engineering: {
        name: 'Engineering Expert',
        specialization: 'Technical & Design',
        sections: ['Requirements', 'Design Specifications', 'Implementation', 'Testing', 'Documentation']
      },
      business: {
        name: 'Business Analyst',
        specialization: 'Business Strategy',
        sections: ['Executive Summary', 'Market Analysis', 'Financial Projections', 'Risk Assessment', 'Recommendations']
      },
      legal: {
        name: 'Legal Expert',
        specialization: 'Legal Analysis',
        sections: ['Case Background', 'Legal Issues', 'Precedent Analysis', 'Arguments', 'Conclusion']
      },
      general: {
        name: 'General Analyst',
        specialization: 'Multi-Domain Analysis',
        sections: ['Overview', 'Analysis', 'Findings', 'Recommendations', 'Next Steps']
      }
    };
    
    return agents[domain] || agents.general;
  }

  // Utility methods
  getTool(command: string): AITool | undefined {
    return this.tools.get(command);
  }

  getAllTools(): AITool[] {
    return Array.from(this.tools.values());
  }

  getToolsByCategory(category: 'analysis' | 'generation' | 'conversation'): AITool[] {
    return Array.from(this.tools.values()).filter(tool => tool.category === category);
  }

  private logExecution(tool: string, input: string, output: string, duration: number): void {
    const execution: ToolExecution = {
      id: Date.now().toString(),
      tool,
      input,
      output,
      timestamp: new Date(),
      duration
    };

    this.executionHistory.push(execution);
    
    // Keep only last 50 executions
    if (this.executionHistory.length > 50) {
      this.executionHistory = this.executionHistory.slice(-50);
    }

    // Save to Supabase for analytics
    this.saveExecutionToDatabase(execution);
  }

  private async saveExecutionToDatabase(execution: ToolExecution): Promise<void> {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        await supabase
          .from('ai_tool_executions')
          .insert({
            user_id: user.id,
            tool: execution.tool,
            input_length: execution.input.length,
            output_length: execution.output.length,
            duration_ms: execution.duration,
            timestamp: execution.timestamp.toISOString()
          });
      }
    } catch (error) {
      console.warn('Failed to save tool execution to database:', error);
    }
  }

  getExecutionHistory(): ToolExecution[] {
    return this.executionHistory;
  }

  clearHistory(): void {
    this.executionHistory = [];
  }

  // Production-ready features
  async validateInput(prompt: string, tool: string): Promise<{ valid: boolean; error?: string }> {
    if (!prompt || prompt.trim().length === 0) {
      return { valid: false, error: 'Input cannot be empty' };
    }

    if (prompt.length > 10000) {
      return { valid: false, error: 'Input too long (max 10,000 characters)' };
    }

    const selectedTool = this.getTool(tool);
    if (!selectedTool) {
      return { valid: false, error: 'Invalid tool selected' };
    }

    return { valid: true };
  }

  async getToolUsageStats(): Promise<{ tool: string; usage: number; avgDuration: number }[]> {
    const stats = new Map<string, { count: number; totalDuration: number }>();
    
    this.executionHistory.forEach(execution => {
      const current = stats.get(execution.tool) || { count: 0, totalDuration: 0 };
      stats.set(execution.tool, {
        count: current.count + 1,
        totalDuration: current.totalDuration + execution.duration
      });
    });

    return Array.from(stats.entries()).map(([tool, data]) => ({
      tool,
      usage: data.count,
      avgDuration: Math.round(data.totalDuration / data.count)
    }));
  }
}

// Singleton instance
export const aiTutorTools = new AITutorTools();
