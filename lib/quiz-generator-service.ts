import { SubscriptionService } from './subscription-service';

export interface QuizQuestion {
  id: string;
  question: string;
  type: 'multiple_choice' | 'short_answer' | 'true_false' | 'essay';
  options?: string[];
  correctAnswer: string;
  explanation?: string;
  hint?: string;
  difficulty: 'easy' | 'medium' | 'hard';
  points: number;
  section?: 'A' | 'B' | 'C';
  marks?: number;
}

export interface Quiz {
  id: string;
  title: string;
  description: string;
  sourceNoteId?: string;
  sourceNoteTitle?: string;
  questions: QuizQuestion[];
  totalPoints: number;
  timeLimit?: number; // in minutes
  createdAt: string;
  difficulty: 'easy' | 'medium' | 'hard';
}

export interface QuizAttempt {
  id: string;
  quizId: string;
  startTime: string;
  endTime?: string;
  answers: Record<string, string>;
  score: number;
  totalPoints: number;
  percentage: number;
  timeSpent: number; // in seconds
}

const LOCAL_QUIZZES_KEY = '@semestra_quizzes';
const LOCAL_ATTEMPTS_KEY = '@semestra_quiz_attempts';

export const QuizGeneratorService = {
  async canGenerateQuiz(): Promise<boolean> {
    return SubscriptionService.hasFeature('quiz_generator');
  },

  async generateFromText(
    text: string, 
    title: string, 
    difficulty: 'easy' | 'medium' | 'hard' = 'medium',
    questionCount: number = 20,
    consumeCredit: boolean = true
  ): Promise<QuizQuestion[]> {
    if (!await this.canGenerateQuiz()) {
      throw new Error('Quiz generation requires Pro or Premium subscription');
    }
    if (consumeCredit) {
      await SubscriptionService.consumeAiCredit('quiz_generator');
    }

    // This is a simplified version - in production, use AI
    const questions: QuizQuestion[] = [];
    const sentences = text.match(/[^\.!?]+[\.!?]+/g) || [];
    
    // Generate multiple choice questions
    const mcCount = Math.floor(questionCount * 0.6); // 60% multiple choice
    const saCount = Math.floor(questionCount * 0.3); // 30% short answer
    const tfCount = questionCount - mcCount - saCount; // 10% true/false

    // Multiple choice questions
    for (let i = 0; i < mcCount && i < sentences.length; i++) {
      const sentence = sentences[i].trim();
      if (sentence.length < 20) continue;

      const words = sentence.split(' ');
      const keyWords = words.filter(w => w.length > 4 && !['the', 'and', 'or', 'but', 'that', 'which'].includes(w.toLowerCase()));
      
      if (keyWords.length > 0) {
        const correctAnswer = keyWords[Math.floor(Math.random() * keyWords.length)];
        const questionText = sentence.replace(new RegExp(correctAnswer, 'gi'), '____');
        
        // Generate distractors
        const distractors = this.generateDistractors(correctAnswer, keyWords);
        const options = [correctAnswer, ...distractors].sort(() => Math.random() - 0.5);

        questions.push({
          id: `q-${Date.now()}-${i}`,
          question: `Fill in the blank: ${questionText}`,
          type: 'multiple_choice',
          options,
          correctAnswer,
          difficulty,
          points: difficulty === 'easy' ? 1 : difficulty === 'medium' ? 2 : 3,
        });
      }
    }

    // Short answer questions
    for (let i = 0; i < saCount && i < sentences.length - mcCount; i++) {
      const sentence = sentences[mcCount + i].trim();
      if (sentence.length < 15) continue;

      questions.push({
        id: `q-${Date.now()}-${mcCount + i}`,
        question: `Explain or define: ${sentence.split(' ').slice(0, 5).join(' ')}...`,
        type: 'short_answer',
        correctAnswer: sentence,
        difficulty,
        points: difficulty === 'easy' ? 2 : difficulty === 'medium' ? 3 : 4,
      });
    }

    // True/False questions
    for (let i = 0; i < tfCount && i < sentences.length - mcCount - saCount; i++) {
      const sentence = sentences[mcCount + saCount + i].trim();
      if (sentence.length < 10) continue;

      const isTrue = Math.random() > 0.5;
      const questionText = isTrue ? sentence : this.createFalseStatement(sentence);

      questions.push({
        id: `q-${Date.now()}-${mcCount + saCount + i}`,
        question: `True or False: ${questionText}`,
        type: 'true_false',
        options: ['True', 'False'],
        correctAnswer: isTrue ? 'True' : 'False',
        difficulty,
        points: 1,
      });
    }

    return questions.slice(0, questionCount);
  },

  generateDistractors(correctAnswer: string, availableWords: string[]): string[] {
    const distractors: string[] = [];
    const otherWords = availableWords.filter(w => w.toLowerCase() !== correctAnswer.toLowerCase());
    
    // Add similar length words
    for (const word of otherWords) {
      if (Math.abs(word.length - correctAnswer.length) <= 2 && distractors.length < 3) {
        distractors.push(word);
      }
    }

    // Fill remaining slots with common academic terms
    const fillers = ['concept', 'theory', 'principle', 'method', 'process', 'system', 'factor', 'element'];
    while (distractors.length < 3) {
      const filler = fillers[Math.floor(Math.random() * fillers.length)];
      if (!distractors.includes(filler) && filler !== correctAnswer) {
        distractors.push(filler);
      }
    }

    return distractors.slice(0, 3);
  },

  createFalseStatement(originalStatement: string): string {
    const words = originalStatement.split(' ');
    const negations = ['not', 'never', 'no', 'none'];
    const affirmations = ['always', 'all', 'every', 'only'];
    
    // Simple negation strategy
    if (words.some(w => negations.includes(w.toLowerCase()))) {
      // Remove negation
      return words.filter(w => !negations.includes(w.toLowerCase())).join(' ');
    } else {
      // Add negation or change affirmation
      const randomNegation = negations[Math.floor(Math.random() * negations.length)];
      words.splice(1, 0, randomNegation);
      return words.join(' ');
    }
  },

  async createQuizFromNote(noteTitle: string, noteContent: string, noteId?: string): Promise<Quiz> {
    const questions = await this.generateFromText(noteContent, noteTitle, 'medium', 20);
    
    const quiz: Quiz = {
      id: `quiz-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      title: `${noteTitle} - Quiz`,
      description: `20-question quiz generated from: ${noteTitle}`,
      sourceNoteId: noteId,
      sourceNoteTitle: noteTitle,
      questions,
      totalPoints: questions.reduce((sum, q) => sum + q.points, 0),
      timeLimit: 30, // 30 minutes
      createdAt: new Date().toISOString(),
      difficulty: 'medium',
    };

    await this.saveQuiz(quiz);
    return quiz;
  },

  async saveQuiz(quiz: Quiz): Promise<void> {
    const { storage } = await import('./storage');
    const quizzes = await this.getQuizzes();
    const existingIndex = quizzes.findIndex(q => q.id === quiz.id);
    
    if (existingIndex >= 0) {
      quizzes[existingIndex] = quiz;
    } else {
      quizzes.push(quiz);
    }
    
    await storage.saveRawData(LOCAL_QUIZZES_KEY, quizzes);
  },

  async getQuizzes(): Promise<Quiz[]> {
    const { storage } = await import('./storage');
    return (await storage.getRawData<Quiz[]>(LOCAL_QUIZZES_KEY)) ?? [];
  },

  async deleteQuiz(quizId: string): Promise<void> {
    const { storage } = await import('./storage');
    const quizzes = await this.getQuizzes();
    const filtered = quizzes.filter(q => q.id !== quizId);
    await storage.saveRawData(LOCAL_QUIZZES_KEY, filtered);
  },

  async gradeQuiz(quiz: Quiz, answers: Record<string, string>): Promise<{
    score: number;
    totalPoints: number;
    percentage: number;
    results: Array<{questionId: string; correct: boolean; yourAnswer: string; correctAnswer: string}>;
  }> {
    let score = 0;
    const results: Array<{questionId: string; correct: boolean; yourAnswer: string; correctAnswer: string}> = [];

    for (const question of quiz.questions) {
      const userAnswer = answers[question.id]?.trim().toLowerCase() || '';
      const correctAnswer = question.correctAnswer.trim().toLowerCase();
      
      let isCorrect = false;
      
      if (question.type === 'multiple_choice' || question.type === 'true_false') {
        isCorrect = userAnswer === correctAnswer;
      } else if (question.type === 'essay') {
        const userWords = userAnswer.split(' ').filter(w => w.length > 4);
        const correctWords = correctAnswer.split(' ').filter(w => w.length > 4);
        const matchCount = userWords.filter(uw =>
          correctWords.some(cw => cw.includes(uw) || uw.includes(cw))
        ).length;
        isCorrect = matchCount >= Math.ceil(correctWords.length * 0.3);
      } else if (question.type === 'short_answer') {
        // Simple keyword matching for short answers
        const userWords = userAnswer.split(' ').filter(w => w.length > 3);
        const correctWords = correctAnswer.split(' ').filter(w => w.length > 3);
        const matchCount = userWords.filter(uw => 
          correctWords.some(cw => cw.includes(uw) || uw.includes(cw))
        ).length;
        isCorrect = matchCount >= Math.ceil(correctWords.length * 0.5); // 50% keyword match
      }

      if (isCorrect) {
        score += question.points;
      }

      results.push({
        questionId: question.id,
        correct: isCorrect,
        yourAnswer: answers[question.id] || 'No answer',
        correctAnswer: question.correctAnswer,
      });
    }

    const percentage = Math.round((score / quiz.totalPoints) * 100);

    return { score, totalPoints: quiz.totalPoints, percentage, results };
  },

  async saveAttempt(attempt: QuizAttempt): Promise<void> {
    const { storage } = await import('./storage');
    const attempts = await this.getAttempts();
    attempts.push(attempt);
    // Keep only last 50 attempts
    if (attempts.length > 50) {
      attempts.splice(0, attempts.length - 50);
    }
    await storage.saveRawData(LOCAL_ATTEMPTS_KEY, attempts);
  },

  async getAttempts(): Promise<QuizAttempt[]> {
    const { storage } = await import('./storage');
    return (await storage.getRawData<QuizAttempt[]>(LOCAL_ATTEMPTS_KEY)) ?? [];
  },

  async getQuizStats(quizId: string): Promise<{
    totalAttempts: number;
    averageScore: number;
    bestScore: number;
    averageTime: number;
  }> {
    const attempts = await this.getAttempts();
    const quizAttempts = attempts.filter(a => a.quizId === quizId);

    if (quizAttempts.length === 0) {
      return { totalAttempts: 0, averageScore: 0, bestScore: 0, averageTime: 0 };
    }

    const totalAttempts = quizAttempts.length;
    const averageScore = quizAttempts.reduce((sum, a) => sum + a.percentage, 0) / totalAttempts;
    const bestScore = Math.max(...quizAttempts.map(a => a.percentage));
    const averageTime = quizAttempts.reduce((sum, a) => sum + a.timeSpent, 0) / totalAttempts;

    return { totalAttempts, averageScore, bestScore, averageTime };
  },
};
