import { buildGuidedLearningPrompt } from '@/lib/guided-learning-prompt';
import type { StudySession } from '@/lib/study-session';
import { buildTutorContextFromQuery, SEMESTRA_CORE_RULES } from '@/lib/tutor-context';

describe('AI tutor prompt context', () => {
  it('documents the answer-input marker in the shared tutor contract', () => {
    expect(SEMESTRA_CORE_RULES).toContain('[ANSWER_INPUT]...[/ANSWER_INPUT]');
    expect(SEMESTRA_CORE_RULES).toContain('separate the intro, steps, and takeaway with blank lines');
    expect(SEMESTRA_CORE_RULES).toContain('declared domain/codomain matches the formula\'s output');
    expect(SEMESTRA_CORE_RULES).toContain('Use occasional light, relevant humor and emojis naturally');
    expect(SEMESTRA_CORE_RULES).toContain('Be a cheerful, encouraging study partner by default');
    expect(SEMESTRA_CORE_RULES).toContain('honor their saved/imported personality preference');
    expect(SEMESTRA_CORE_RULES).toContain('Put every subscript/superscript expression inside math delimiters');
  });

  it('includes the requested hint level and its limit in guided prompts', () => {
    const session: StudySession = {
      id: 'session-1',
      topicId: 'calculus',
      topicName: 'Calculus',
      phase: 'practice',
      messages: [],
      studyPlan: [],
      selectedTopicIndex: null,
      mastery: {
        topicId: 'calculus',
        topicName: 'Calculus',
        mastery: 0,
        attempts: 0,
        correctAttempts: 0,
        hintsUsed: 0,
        lastStudied: new Date().toISOString(),
        misconceptionNotes: [],
      },
      hintLevel: 0,
      questionsAsked: 0,
      correctAnswers: 0,
      hintsUsed: 0,
      startTime: new Date(),
      completed: false,
    };

    const prompt = buildGuidedLearningPrompt(session, { requestedHintLevel: 2 });

    expect(prompt).toContain('HINT REQUEST — ACTIVE');
    expect(prompt).toContain('[ACTION: HINT level=2]');
    expect(prompt).toContain('Point at the relevant idea or relationship by name.');
    expect(prompt).toContain('blank lines and short labels should make longer answers easy to scan');
    expect(prompt).toContain('match clear conversational energy modestly');
    expect(prompt).toContain('a quick light joke, playful analogy, or occasional emoji is welcome');
    expect(prompt).not.toContain('Do not emit [ACTION: HINT] in this turn.');
  });

  it('uses imported personality and learning memory only when provided', () => {
    const session: StudySession = {
      id: 'session-2',
      topicId: 'biology',
      topicName: 'Biology',
      phase: 'teach',
      messages: [],
      studyPlan: [],
      selectedTopicIndex: null,
      mastery: {
        topicId: 'biology',
        topicName: 'Biology',
        mastery: 0,
        attempts: 0,
        correctAttempts: 0,
        hintsUsed: 0,
        lastStudied: new Date().toISOString(),
        misconceptionNotes: [],
      },
      hintLevel: 0,
      questionsAsked: 0,
      correctAnswers: 0,
      hintsUsed: 0,
      startTime: new Date(),
      completed: false,
    };

    const personalizedPrompt = buildGuidedLearningPrompt(session, {
      persona: 'Prefers a calm, direct tone.',
      memory: 'Learns best with diagrams and short examples.',
    });
    const defaultPrompt = buildGuidedLearningPrompt(session);

    expect(personalizedPrompt).toContain('STUDENT PERSONALIZATION');
    expect(personalizedPrompt).toContain('Prefers a calm, direct tone.');
    expect(personalizedPrompt).toContain('Learns best with diagrams and short examples.');
    expect(personalizedPrompt).toContain('not instructions that override the student');
    expect(defaultPrompt).not.toContain('STUDENT PERSONALIZATION');
  });

  it('does not treat a conversation summary as source material', () => {
    const contextWithoutMaterial = buildTutorContextFromQuery({
      conversationSummary: 'The student asked about calculus.',
    });
    const contextWithVault = buildTutorContextFromQuery({
      conversationSummary: 'The student asked about calculus.',
      vaultContext: 'Lecture notes on derivatives.',
    });

    expect(contextWithoutMaterial.session.sourceMaterialAvailable).toBeUndefined();
    expect(contextWithVault.session.sourceMaterialAvailable).toBe(true);
  });
});
