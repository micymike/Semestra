import {
  findGuidedSessionForConversation,
  getGuidedTopicName,
  isNewTopicRequest,
  type TutorChatMessage,
} from '@/lib/guided-learning-session';
import { createSession, type StudySession } from '@/lib/study-session';
import { buildGuidedLearningPrompt } from '@/lib/guided-learning-prompt';

function makeSession(
  topicName: string,
  conversationId?: string,
  completed = false,
): StudySession {
  return {
    ...createSession({ id: topicName.toLowerCase().replace(/\s+/g, '-'), name: topicName }),
    conversationId,
    completed,
    messages: [
      {
        id: 'student-1',
        role: 'student',
        content: `Let's study ${topicName}`,
        timestamp: new Date('2026-10-01T10:00:00Z'),
      },
      {
        id: 'tutor-1',
        role: 'tutor',
        content: `We'll begin with ${topicName}.`,
        timestamp: new Date('2026-10-01T10:01:00Z'),
      },
    ],
  };
}

describe('findGuidedSessionForConversation', () => {
  const transcript: TutorChatMessage[] = [
    { role: 'user', content: "Let's study Linear Algebra II" },
    { role: 'ai', content: "We'll begin with Linear Algebra II." },
  ];

  it('restores only the unfinished session linked to the selected chat', () => {
    const unrelated = makeSession('Fluid Mechanics', 'other-chat');
    const matching = makeSession('Linear Algebra II', 'current-chat');

    expect(
      findGuidedSessionForConversation([unrelated, matching], 'current-chat', transcript),
    ).toBe(matching);
  });

  it('recovers a legacy session only when its full exchange appears in the chat', () => {
    const legacy = makeSession('Linear Algebra II');

    expect(findGuidedSessionForConversation([legacy], 'current-chat', transcript)).toBe(legacy);
    expect(
      findGuidedSessionForConversation(
        [legacy],
        'different-chat',
        [{ role: 'user', content: 'What did I miss?' }],
      ),
    ).toBeNull();
  });

  it('does not restore completed sessions', () => {
    expect(
      findGuidedSessionForConversation(
        [makeSession('Linear Algebra II', 'current-chat', true)],
        'current-chat',
        transcript,
      ),
    ).toBeNull();
  });
});

describe('isNewTopicRequest', () => {
  const session = makeSession('What should we study today?');

  it('recognizes the phrasing that starts a new topic', () => {
    expect(isNewTopicRequest("not really, let's start with linear algebra 2", session)).toBe(true);
    expect(getGuidedTopicName("not really, let's start with linear algebra 2, boy do I know nothing there"))
      .toBe('linear algebra 2');
  });

  it('does not switch sessions for a continuation', () => {
    expect(isNewTopicRequest('Okay, proceed and remember I am a beginner', session)).toBe(false);
  });
});

describe('Guided Learning teaching prompt', () => {
  it('prioritizes chat continuity and short beginner-sized explanations', () => {
    const session = makeSession('Linear Algebra II');
    session.phase = 'teach';
    const prompt = buildGuidedLearningPrompt(session);

    expect(prompt).toContain('messages before the current student message are the history of this exact chat');
    expect(prompt).toContain('There is no fixed word limit');
    expect(prompt).toContain('Do not dump an entire chapter, syllabus');
    expect(prompt).toContain('check for understanding');
    expect(prompt).toContain('Do not force local references or jokes');
    expect(prompt).toContain('Q1: question');
    expect(prompt).toContain('valid LaTeX');
    expect(prompt).toContain('never repeat an equation in plain text/Unicode');
    expect(prompt).not.toContain('2-4 connected ideas');
  });

  it('does not invent a subject when the student asks what to study', () => {
    const session = makeSession('What should we study today?');
    expect(buildGuidedLearningPrompt(session)).toContain('Do not invent a topic');
  });
});
