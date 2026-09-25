import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiGatewayService } from '../ai/ai-gateway.service';

export type ExamQuestionType = 'short-answer' | 'long-answer';

export interface ExamSubPart {
  label: string;
  question: string;
  marks: number;
}

export interface ExamQuestion {
  id: string;
  type: ExamQuestionType;
  question: string;
  subParts?: ExamSubPart[];
  options?: string[];
  correctAnswer: string;
  acceptableAnswers?: string[];
  marks: number;
  section: 'A' | 'B';
  isCompulsory: boolean;
}

@Injectable()
export class ExamSimulatorService {
  constructor(
    private readonly config: ConfigService,
    private readonly aiGateway: AiGatewayService,
  ) {}

  async generate(
    userId: string,
    sourceId: string,
    sourceTitle: string,
    sourceContent: string,
    questionCount: number,
    _questionTypes: ExamQuestionType[],
    durationMinutes: number,
  ): Promise<{ questions: ExamQuestion[]; durationMinutes: number }> {
    const systemPrompt = `You are an expert university exam setter following Kenyan university examination standards (JKUAT, University of Nairobi, Strathmore, Kenyatta University).

Based on the provided study material, generate a university examination paper following this EXACT format:

STRUCTURE:
- Question ONE (30 marks) — COMPULSORY, Section A. Contains 5-7 sub-parts labeled (a), (b), (c), (d), (e), (f), (g). Each sub-part has its own marks totaling 30.
- Questions TWO through ${questionCount} (20 marks each) — Section B. Student answers any ${(questionCount - 1) - 1} of these. Each has 2-4 sub-parts labeled (a), (b), (c), (d).
- Total exam marks: 70 (30 + 40)
- Instructions: "Answer question ONE and any other ${Math.max(1, (questionCount - 1) - 1)} questions"

QUESTION TYPES (NO multiple choice, NO fill-in-the-blank):
- "Define the following terms..." — definitions with marks
- "State the [theorem/lemma/rule]..." — stating results
- "Show that..." — proofs and derivations
- "Find the [estimator/solution/value]..." — calculations
- "Prove that..." — formal proofs
- "Construct a [confidence interval/test]..." — constructions
- "Determine..." — computations
- "Obtain the [MLE/method of moments estimator]..." — derivations
- "Investigate..." — analysis
- "Derive..." — derivations

Return ONLY a valid JSON object with this exact structure:
{
  "questions": [
    {
      "id": "q1",
      "type": "short-answer",
      "question": "Question ONE (30 MARKS)",
      "section": "A",
      "isCompulsory": true,
      "marks": 30,
      "subParts": [
        {"label": "(a)", "question": "Define the following terms: (i) ... (ii) ...", "marks": 3},
        {"label": "(b)", "question": "Find the method of moments estimator for...", "marks": 4},
        {"label": "(c)", "question": "Show that the estimator is consistent", "marks": 5}
      ],
      "correctAnswer": "Model answer covering all sub-parts",
      "acceptableAnswers": []
    },
    {
      "id": "q2",
      "type": "long-answer",
      "question": "Question TWO (20 MARKS)",
      "section": "B",
      "isCompulsory": false,
      "marks": 20,
      "subParts": [
        {"label": "(a)", "question": "State the Factorization Theorem", "marks": 3},
        {"label": "(b)", "question": "Obtain the MLE of the parameter", "marks": 8},
        {"label": "(c)", "question": "Find the Cramer-Rao lower bound", "marks": 9}
      ],
      "correctAnswer": "Model answer covering all sub-parts",
      "acceptableAnswers": []
    }
  ]
}

RULES:
- NO multiple choice questions. NO fill-in-the-blank. All questions are long-form.
- Question ONE is always compulsory (Section A, 30 marks)
- All other questions are Section B (20 marks each), not compulsory
- Every question MUST have subParts with individual marks
- Sub-part marks must sum to the question's total marks
- Questions should test understanding, application, and analysis — not just recall
- Use proper mathematical/statistical notation in question text
- correctAnswer should be a comprehensive model answer covering all sub-parts
- Return ONLY the JSON, no preamble`;

    const userPrompt = `Title: ${sourceTitle}\n\nContent:\n${sourceContent}`;

    try {
      const result = await this.aiGateway.complete({
        userId,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        action: 'quiz_generator',
        options: { temperature: 0.5, maxTokens: 8192 },
      });

      const content: string = result?.choices?.[0]?.message?.content || '';
      const questions = this.parseExamJson(content, questionCount);

      return { questions, durationMinutes };
    } catch (error) {
      console.error('[ExamSimulatorService] Generation failed:', error);
      throw new InternalServerErrorException('Failed to generate exam questions');
    }
  }

  private parseExamJson(content: string, expectedCount: number): ExamQuestion[] {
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
      const questions = Array.isArray(parsed.questions) ? parsed.questions : [];
      return questions.slice(0, expectedCount).map((q: any, i: number) => ({
        id: q.id || `q${i + 1}`,
        type: q.type || (i === 0 ? 'short-answer' : 'long-answer'),
        question: String(q.question || ''),
        subParts: Array.isArray(q.subParts) ? q.subParts.map((sp: any) => ({
          label: String(sp.label || ''),
          question: String(sp.question || ''),
          marks: Number(sp.marks) || 0,
        })) : undefined,
        options: Array.isArray(q.options) ? q.options.map(String) : undefined,
        correctAnswer: String(q.correctAnswer || ''),
        acceptableAnswers: Array.isArray(q.acceptableAnswers) ? q.acceptableAnswers.map(String) : undefined,
        marks: Number(q.marks) || (i === 0 ? 30 : 20),
        section: q.section === 'A' ? 'A' : 'B',
        isCompulsory: q.isCompulsory !== undefined ? !!q.isCompulsory : i === 0,
      }));
    } catch {
      return [{
        id: 'q1',
        type: 'short-answer',
        question: 'Question ONE (30 MARKS)',
        section: 'A',
        isCompulsory: true,
        marks: 30,
        subParts: [
          { label: '(a)', question: 'Define the key terms from the study material.', marks: 10 },
          { label: '(b)', question: 'Explain the main concept and its application.', marks: 10 },
          { label: '(c)', question: 'Solve a problem using the methods covered.', marks: 10 },
        ],
        correctAnswer: 'See study material for model answers.',
      }];
    }
  }

  async gradeExam(
    userId: string,
    items: { questionId: string; question: string; correctAnswer: string; userAnswer: string; maxMarks: number }[],
  ): Promise<{ grades: { questionId: string; correct: boolean; earnedMarks: number; feedback: string }[] }> {
    if (items.length === 0) return { grades: [] };

    const itemsStr = items.map((item, i) => `Question ${i + 1} (ID: ${item.questionId}, Max marks: ${item.maxMarks}):
Question: ${item.question}
Model Answer: ${item.correctAnswer}
Student's Answer: ${item.userAnswer || '[No answer provided]'}`).join('\n\n---\n\n');

    const systemPrompt = `You are an expert university exam grader. Grade each student answer against the model answer.

For each question, determine:
1. "correct": true if the student's answer is substantially correct, false otherwise
2. "earnedMarks": partial marks awarded (0 to maxMarks). Award full marks for a correct answer, partial marks for a partially correct answer, 0 for a blank or completely wrong answer. Be generous with partial credit — if the student has the right approach but minor errors, give most of the marks.
3. "feedback": Brief feedback (1-2 sentences) explaining what was right or wrong

Be lenient on notation and wording differences but strict on logical and mathematical errors. A correct derivation with different notation is still correct. A wrong final answer with correct method gets partial credit.

Return ONLY a valid JSON object:
{
  "grades": [
    { "questionId": "...", "correct": true/false, "earnedMarks": number, "feedback": "..." }
  ]
}

The grades array must have exactly ${items.length} entries, one per question, in order.`;

    const userPrompt = `Grade these ${items.length} exam answers:\n\n${itemsStr}`;

    try {
      const result = await this.aiGateway.complete({
        userId,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        action: 'ai_chat',
        options: { temperature: 0.2, maxTokens: 4096 },
      });

      const content: string = result?.choices?.[0]?.message?.content || '';
      const grades = this.parseGradeJson(content, items);
      return { grades };
    } catch (error) {
      console.error('[ExamSimulatorService] Grading failed:', error);
      return {
        grades: items.map(item => ({
          questionId: item.questionId,
          correct: false,
          earnedMarks: 0,
          feedback: 'Unable to grade automatically. Compare with the model answer.',
        })),
      };
    }
  }

  private parseGradeJson(
    content: string,
    items: { questionId: string; question: string; correctAnswer: string; userAnswer: string; maxMarks: number }[],
  ): { questionId: string; correct: boolean; earnedMarks: number; feedback: string }[] {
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
      const grades = Array.isArray(parsed.grades) ? parsed.grades : [];
      return items.map((item, i) => {
        const g = grades[i] || {};
        const earnedMarks = Math.max(0, Math.min(item.maxMarks, Number(g.earnedMarks) || 0));
        return {
          questionId: item.questionId,
          correct: !!g.correct || earnedMarks >= item.maxMarks * 0.7,
          earnedMarks,
          feedback: String(g.feedback || ''),
        };
      });
    } catch {
      return items.map(item => ({
        questionId: item.questionId,
        correct: false,
        earnedMarks: 0,
        feedback: 'Unable to parse grading result.',
      }));
    }
  }
}
