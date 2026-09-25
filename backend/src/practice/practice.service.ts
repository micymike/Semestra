import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiGatewayService } from '../ai/ai-gateway.service';

export type ProblemType = 'mcq' | 'fill-blank' | 'short-answer' | 'proof' | 'true-false';
export type DifficultyLevel = 1 | 2 | 3 | 4 | 5;

export interface PracticeProblem {
  id: string;
  type: ProblemType;
  topic: string;
  difficulty: DifficultyLevel;
  question: string;
  options?: string[];
  correctAnswer: string;
  acceptableAnswers?: string[];
  workedSolution: string;
  hints: string[];
  estimatedTimeMin: number;
  sourceConcepts: string[];
}

const DIFFICULTY_LABELS: Record<DifficultyLevel, string> = {
  1: 'Remember (Bloom Level 1)',
  2: 'Understand (Bloom Level 2)',
  3: 'Apply (Bloom Level 3)',
  4: 'Analyze (Bloom Level 4)',
  5: 'Evaluate (Bloom Level 5)',
};

@Injectable()
export class PracticeService {
  constructor(
    private readonly config: ConfigService,
    private readonly aiGateway: AiGatewayService,
  ) {}

  async generate(
    userId: string,
    config: {
      sourceId: string;
      sourceTitle: string;
      sourceContent: string;
      topic?: string;
      difficulty?: DifficultyLevel;
      problemTypes?: ProblemType[];
      count: number;
      excludeProblemIds?: string[];
      adaptiveDifficulty?: boolean;
    },
  ): Promise<{ problems: PracticeProblem[] }> {
    const types = config.problemTypes?.length ? config.problemTypes : ['mcq', 'fill-blank'];
    const difficulty = config.difficulty || 3;
    const typeInstructions = types.map(t => {
      switch (t) {
        case 'mcq': return 'multiple choice (4 options)';
        case 'fill-blank': return 'fill in the blank';
        case 'short-answer': return 'short answer (1-3 sentences)';
        case 'proof': return 'proof or detailed derivation';
        case 'true-false': return 'true/false';
      }
    }).join(', ');

    const systemPrompt = `You are an expert practice problem creator for university-level courses. Generate practice problems based on the provided study material.

Create exactly ${config.count} problems using these types: ${typeInstructions}.
Target difficulty: ${DIFFICULTY_LABELS[difficulty]}.
${config.topic ? `Focus on topic: ${config.topic}` : 'Cover various topics from the material.'}

Return ONLY a valid JSON object with this exact structure:
{
  "problems": [
    {
      "id": "p1",
      "type": "mcq",
      "topic": "Topic name",
      "difficulty": 3,
      "question": "The question text",
      "options": ["A", "B", "C", "D"],
      "correctAnswer": "A",
      "acceptableAnswers": [],
      "workedSolution": "Step-by-step solution explanation",
      "hints": ["Hint 1", "Hint 2"],
      "estimatedTimeMin": 2,
      "sourceConcepts": ["concept1", "concept2"]
    }
  ]
}

Rules:
- For MCQ: exactly 4 options, correctAnswer matches one option
- For true-false: options are ["True", "False"], correctAnswer is "True" or "False"
- For fill-blank: correctAnswer is the word/phrase, provide acceptableAnswers for variations
- For short-answer/proof: correctAnswer is a model answer
- workedSolution: always include a step-by-step explanation
- hints: 2-3 progressive hints (from vague to specific)
- difficulty: 1-5 scale (1=easy, 5=hard)
- estimatedTimeMin: realistic time estimate
- sourceConcepts: key concepts tested
- Return ONLY the JSON, no preamble`;

    const userPrompt = `Title: ${config.sourceTitle}\n\nContent:\n${config.sourceContent}`;

    try {
      const result = await this.aiGateway.complete({
        userId,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        action: 'quiz_generator',
        options: { temperature: 0.6, maxTokens: 8192 },
      });

      const content: string = result?.choices?.[0]?.message?.content || '';
      const problems = this.parseProblemsJson(content, config.count);

      return { problems };
    } catch (error) {
      console.error('[PracticeService] Generation failed:', error);
      throw new InternalServerErrorException('Failed to generate practice problems');
    }
  }

  async gradeProof(
    userId: string,
    question: string,
    userAnswer: string,
    workedSolution: string,
  ): Promise<{ correct: boolean; feedback: string }> {
    const systemPrompt = `You are an expert grader for university-level proof and derivation questions. Compare the student's answer to the model solution and determine if the proof is correct.

Return ONLY a valid JSON object:
{
  "correct": true/false,
  "feedback": "Detailed feedback explaining what's right/wrong and how to improve"
}

Be lenient on notation differences but strict on logical errors. A proof is correct if it reaches the right conclusion with valid reasoning, even if the approach differs from the model solution.`;

    const userPrompt = `Question: ${question}\n\nStudent's Answer: ${userAnswer}\n\nModel Solution: ${workedSolution}`;

    try {
      const result = await this.aiGateway.complete({
        userId,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        action: 'ai_chat',
        options: { temperature: 0.2, maxTokens: 2048 },
      });

      const content: string = result?.choices?.[0]?.message?.content || '';
      return this.parseGradeJson(content);
    } catch (error) {
      console.error('[PracticeService] Proof grading failed:', error);
      return {
        correct: false,
        feedback: 'Unable to grade proof automatically. Compare your answer with the worked solution.',
      };
    }
  }

  private parseProblemsJson(content: string, expectedCount: number): PracticeProblem[] {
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
      const problems = Array.isArray(parsed.problems) ? parsed.problems : [];
      return problems.slice(0, expectedCount).map((p: any, i: number) => ({
        id: p.id || `p${Date.now()}-${i}`,
        type: p.type || 'mcq',
        topic: String(p.topic || 'General'),
        difficulty: Math.max(1, Math.min(5, Number(p.difficulty) || 3)) as DifficultyLevel,
        question: String(p.question || ''),
        options: Array.isArray(p.options) ? p.options.map(String) : undefined,
        correctAnswer: String(p.correctAnswer || ''),
        acceptableAnswers: Array.isArray(p.acceptableAnswers) ? p.acceptableAnswers.map(String) : undefined,
        workedSolution: String(p.workedSolution || ''),
        hints: Array.isArray(p.hints) ? p.hints.map(String) : [],
        estimatedTimeMin: Number(p.estimatedTimeMin) || 2,
        sourceConcepts: Array.isArray(p.sourceConcepts) ? p.sourceConcepts.map(String) : [],
      }));
    } catch {
      return [{
        id: `p${Date.now()}`,
        type: 'short-answer',
        topic: 'General',
        difficulty: 3,
        question: 'Explain the main concept from the study material.',
        correctAnswer: 'See study material',
        workedSolution: 'Refer to the study material for the solution.',
        hints: ['Review the key definitions'],
        estimatedTimeMin: 5,
        sourceConcepts: [],
      }];
    }
  }

  private parseGradeJson(content: string): { correct: boolean; feedback: string } {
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
        correct: !!parsed.correct,
        feedback: String(parsed.feedback || 'Unable to determine correctness.'),
      };
    } catch {
      return {
        correct: false,
        feedback: content.substring(0, 500) || 'Unable to grade proof.',
      };
    }
  }
}