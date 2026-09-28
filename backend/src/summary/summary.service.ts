import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiGatewayService } from '../ai/ai-gateway.service';

export type SummaryStyle = 'bullet' | 'paragraph' | 'cornell' | 'key-terms';

export interface SummaryResult {
  summaryId: string;
  sourceId: string;
  sourceTitle: string;
  style: SummaryStyle;
  mainIdea: string;
  keyPoints: string[];
  definitions: Record<string, string>;
  detailedSummary?: string;
  targetPages?: number;
  estimatedReadTime: number;
  generatedAt: string;
  model: string;
}

const STYLE_INSTRUCTIONS: Record<SummaryStyle, string> = {
  bullet: 'Organize the summary as concise bullet points. Each key point should be 1-2 sentences.',
  paragraph: 'Write the summary as 2-3 well-structured paragraphs. Use transition words for flow.',
  cornell: 'Use Cornell note format: cues/questions on the left, notes on the right, summary at the bottom.',
  'key-terms': 'Focus on identifying and defining all key terms, concepts, and formulas from the material.',
};

@Injectable()
export class SummaryService {
  constructor(
    private readonly config: ConfigService,
    private readonly aiGateway: AiGatewayService,
  ) {}

  async generate(
    userId: string,
    sourceId: string,
    sourceContent: string,
    sourceTitle: string,
    style: SummaryStyle,
    targetPages?: number,
  ): Promise<SummaryResult> {
    const pages = Math.max(1, Math.min(targetPages || 1, 10));
    const targetWords = pages * 500;
    const maxTokens = Math.min(pages * 2000 + 1024, 16000);
    const wantsDetailed = pages > 1;

    const lengthInstruction = pages === 1
      ? 'Keep the summary concise but informative. Approximately 500 words.'
      : `Produce a DETAILED summary of approximately ${targetWords} words (${pages} pages). Do NOT over-summarize — preserve all important concepts, examples, explanations, and relationships between ideas. Each key point should be thorough (3-5 sentences).`;

    const detailedField = wantsDetailed
      ? `\n  "detailedSummary": "A flowing, well-structured markdown summary of approximately ${targetWords} words. Use headings (##), sub-points, and paragraphs. This is the main deliverable."`
      : '';

    const systemPrompt = `You are an expert academic tutor. Generate a comprehensive summary of the provided study material.

${STYLE_INSTRUCTIONS[style]}

${lengthInstruction}

Return ONLY a valid JSON object with this exact structure:
{
  "mainIdea": "A single sentence capturing the core concept",
  "keyPoints": ["Point 1", "Point 2", ...],
  "definitions": { "Term1": "Definition1", "Term2": "Definition2", ... }${detailedField}
}

Rules:
- mainIdea: One clear sentence summarizing the entire material
- keyPoints: ${pages <= 1 ? '5-10' : `${pages * 5}-${pages * 10}`} key points, each ${pages <= 1 ? 'concise' : 'thorough (3-5 sentences)'}
- definitions: Key terms and their definitions (empty object if none found)${wantsDetailed ? '\n- detailedSummary: The full detailed summary in markdown format with headings and paragraphs' : ''}
- Do NOT include markdown formatting inside the JSON values (except detailedSummary which uses markdown)
- Return ONLY the JSON, no preamble or explanation`;

    const userPrompt = `Title: ${sourceTitle}\n\nContent:\n${sourceContent}`;

    try {
      const result = await this.aiGateway.complete({
        userId,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        action: 'ai_chat',
        options: { temperature: 0.3, maxTokens },
      });

      const content: string = result?.choices?.[0]?.message?.content || '';
      const parsed = this.parseSummaryJson(content);

      const allText = parsed.mainIdea + ' ' + parsed.keyPoints.join(' ') + ' ' + (parsed.detailedSummary || '');
      const wordCount = allText.split(/\s+/).length;
      const estimatedReadTime = Math.max(10, Math.round((wordCount / 200) * 60));

      return {
        summaryId: `summary-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        sourceId,
        sourceTitle,
        style,
        mainIdea: parsed.mainIdea,
        keyPoints: parsed.keyPoints,
        definitions: parsed.definitions,
        detailedSummary: parsed.detailedSummary,
        targetPages: pages,
        estimatedReadTime,
        generatedAt: new Date().toISOString(),
        model: result?.model || 'groq',
      };
    } catch (error) {
      console.error('[SummaryService] Generation failed:', error);
      throw new InternalServerErrorException('Failed to generate summary');
    }
  }

  private parseSummaryJson(content: string): { mainIdea: string; keyPoints: string[]; definitions: Record<string, string>; detailedSummary?: string } {
    let jsonStr = content.trim();

    const fenceMatch = jsonStr.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (fenceMatch) {
      jsonStr = fenceMatch[1].trim();
    }

    const firstBrace = jsonStr.indexOf('{');
    const lastBrace = jsonStr.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace !== -1) {
      jsonStr = jsonStr.substring(firstBrace, lastBrace + 1);
    }

    try {
      const parsed = JSON.parse(jsonStr);
      return {
        mainIdea: String(parsed.mainIdea || ''),
        keyPoints: Array.isArray(parsed.keyPoints) ? parsed.keyPoints.map(String) : [],
        definitions: typeof parsed.definitions === 'object' && parsed.definitions !== null
          ? Object.fromEntries(Object.entries(parsed.definitions).map(([k, v]) => [String(k), String(v)]))
          : {},
        detailedSummary: parsed.detailedSummary ? String(parsed.detailedSummary) : undefined,
      };
    } catch {
      return {
        mainIdea: content.substring(0, 200),
        keyPoints: [content.substring(0, 500)],
        definitions: {},
        detailedSummary: content.length > 500 ? content : undefined,
      };
    }
  }
}