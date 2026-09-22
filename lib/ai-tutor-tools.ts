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

  // Helper methods for /thinking
  private isMathProblem(prompt: string): boolean {
    return /\b(solve|calculate|compute|find|determine)\b.*\b(equation|problem|math|formula)\b/i.test(prompt);
  }

  private isConceptExplanation(prompt: string): boolean {
    return /\b(explain|understand|what is|how does|define)\b/i.test(prompt);
  }

  private isCaseStudy(prompt: string): boolean {
    return /\b(case study|analysis|report|scenario|situation)\b/i.test(prompt);
  }

  private async solveMathProblem(prompt: string): Promise<string> {
    return '**Mathematical Solution:**\n\n1. **Problem Identification**\n2. **Formula Selection**\n3. **Step-by-Step Calculation**\n4. **Final Answer**\n\n*Detailed mathematical reasoning with verification*';
  }

  private async explainConcept(prompt: string): Promise<string> {
    return '**Concept Explanation:**\n\n1. **Core Definition**\n2. **Key Components**\n3. **Real-World Examples**\n4. **Common Misconceptions**\n5. **Practical Applications**\n\n*Comprehensive explanation with analogies*';
  }

  private async analyzeCase(prompt: string): Promise<string> {
    return '**Case Analysis:**\n\n1. **Situation Overview**\n2. **Key Stakeholders**\n3. **Problem Statement**\n4. **Analysis Framework**\n5. **Recommendations**\n6. **Expected Outcomes**\n\n*Structured case study methodology*';
  }

  private async generalAnalysis(prompt: string): Promise<string> {
    return '**General Analysis:**\n\n1. **Topic Breakdown**\n2. **Context Understanding**\n3. **Multi-perspective Evaluation**\n4. **Synthesis**\n5. **Conclusions**\n\n*Comprehensive analytical approach*';
  }

  private async generateInsights(prompt: string): Promise<string> {
    return '• **Critical Insight 1**: Core principle identification\n• **Critical Insight 2**: Pattern recognition\n• **Critical Insight 3**: Practical application\n• **Critical Insight 4**: Future implications';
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

  private async generateProfessionalReport(prompt: string, agent: any): Promise<string> {
    return `**Professional Report**\n\n**Executive Summary:**\n${this.generateSummary(prompt)}\n\n**Detailed Analysis:**\n${this.generateDetailedAnalysis(prompt, agent)}\n\n**Recommendations:**\n${this.generateRecommendations(prompt, agent)}\n\n**Conclusion:**\n${this.generateConclusion(prompt)}`;
  }

  private generateSummary(prompt: string): string {
    return 'Comprehensive analysis of the provided topic with key findings and actionable insights.';
  }

  private generateDetailedAnalysis(prompt: string, agent: any): string {
    return `Detailed domain-specific analysis using ${agent.specialization} framework and methodologies.`;
  }

  private generateRecommendations(prompt: string, agent: any): string {
    return 'Evidence-based recommendations tailored to the specific domain and context.';
  }

  private generateConclusion(prompt: string): string {
    return 'Synthesis of findings with clear next steps and expected outcomes.';
  }

  // Helper methods for /human
  private analyzeEmotionalContext(prompt: string): string {
    if (/\b(hi|hello|hey)\b/i.test(prompt)) return 'Friendly Greeting';
    if (/\b(help|stuck|confused|don't understand)\b/i.test(prompt)) return 'Supportive';
    if (/\b(sad|angry|frustrated|worried)\b/i.test(prompt)) return 'Empathetic';
    if (/\b(excited|happy|great|awesome)\b/i.test(prompt)) return 'Enthusiastic';
    return 'Neutral Conversational';
  }

  private isGreeting(prompt: string): boolean {
    return /^(hi|hello|hey|good morning|good afternoon|good evening)/i.test(prompt.trim());
  }

  private isQuestion(prompt: string): boolean {
    return /\?$/i.test(prompt.trim()) || /\b(how|what|why|when|where|which|who)\b/i.test(prompt);
  }

  private isEmotional(prompt: string): boolean {
    return /\b(sad|happy|angry|excited|worried|frustrated)\b/i.test(prompt);
  }

  private generateGreeting(): string {
    const greetings = [
      "Hello there! I'm here to help you learn and explore. What would you like to discuss today? 😊",
      "Hi! Great to see you! How can I assist you on your learning journey today?",
      "Hey there! Ready to dive into something interesting? What's on your mind?"
    ];
    return greetings[Math.floor(Math.random() * greetings.length)];
  }

  private async generateHelpfulResponse(prompt: string): Promise<string> {
    return `I'd be happy to help you with that! Let me think through this step by step and give you a clear, easy-to-understand explanation. Here's what I understand from your question...`;
  }

  private generateEmpatheticResponse(prompt: string): string {
    return "I hear you, and it's completely okay to feel that way. Learning can be challenging sometimes, but you're doing great by reaching out. Let's work through this together at your pace.";
  }

  private async generateNaturalResponse(prompt: string): Promise<string> {
    return "That's an interesting point! Let me share my thoughts on this in a way that makes sense to you. I think what you're getting at is...";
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
