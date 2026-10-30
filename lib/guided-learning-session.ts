import type { StudySession } from '@/lib/study-session';

export type TutorChatMessage = {
  role: 'user' | 'ai';
  content: string;
};

const NON_TOPIC_WORDS = new Set([
  'again', 'beginner', 'know', 'nothing', 'please', 'really', 'start',
  'study', 'teach', 'today', 'understand', 'want', 'with',
]);

export function getGuidedTopicName(text: string): string {
  const normalizedText = text.replace(/[’]/g, "'");
  const withoutFillers = normalizedText.replace(
    /^(?:(?:not really|okay|ok|hey|please|can we|could we|can you|could you|i want to|i'd like to|let's|lets|i mean let's|i mean lets)[,\s]+)+/i,
    '',
  );
  const requestPrefix = /^(?:start\s+with|start\s+studying|start\s+learning|study|learn|teach me|help me learn|switch to)\s+/i;
  const match = withoutFillers.match(requestPrefix);
  let topic = match ? withoutFillers.slice(match[0].length) : withoutFillers;
  topic = topic.split(/\s*,\s*/)[0].replace(/[.!?;]+$/, '').trim();
  return topic.length > 80 ? `${topic.slice(0, 77)}…` : topic || text.slice(0, 80);
}

export function findGuidedSessionForConversation(
  sessions: StudySession[],
  conversationId: string,
  transcript: TutorChatMessage[],
): StudySession | null {
  const matchingSession = [...sessions].reverse().find(
    (session) =>
      !session.completed &&
      session.messages.length > 0 &&
      session.conversationId === conversationId,
  );
  if (matchingSession) return matchingSession;

  return (
    [...sessions].reverse().find((session) => {
      if (session.completed || session.conversationId || session.messages.length < 2) {
        return false;
      }

      let transcriptIndex = 0;
      let matchedStudent = false;
      let matchedTutor = false;
      for (const message of session.messages) {
        const expectedRole = message.role === 'student' ? 'user' : 'ai';
        const expectedContent = message.content.trim();
        const foundIndex = transcript.findIndex(
          (chatMessage, index) =>
            index >= transcriptIndex &&
            chatMessage.role === expectedRole &&
            chatMessage.content.trim() === expectedContent,
        );
        if (foundIndex === -1) return false;
        transcriptIndex = foundIndex + 1;
        matchedStudent ||= message.role === 'student';
        matchedTutor ||= message.role === 'tutor';
      }
      return matchedStudent && matchedTutor;
    }) ?? null
  );
}

export function isNewTopicRequest(text: string, session: StudySession | null): boolean {
  if (!session) return false;
  const normalizedText = text.replace(/[’]/g, "'");
  const withoutFillers = normalizedText.replace(
    /^(?:(?:not really|okay|ok|hey|please|can we|could we|can you|could you|i want to|i'd like to|let's|lets|i mean let's|i mean lets)[,\s]+)+/i,
    '',
  );
  if (!/^(?:start\s+with|start\s+studying|start\s+learning|study|learn|teach me|help me learn|switch to)\s+/i.test(withoutFillers)) {
    return false;
  }

  const requestedTopic = getGuidedTopicName(text);
  const requestedWords = requestedTopic
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 2 && !NON_TOPIC_WORDS.has(word));
  if (requestedWords.length === 0) return false;

  const topicWords = session.topicName
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 2 && !NON_TOPIC_WORDS.has(word));
  if (topicWords.length === 0) return true;
  const overlap = topicWords.filter((word) => requestedWords.includes(word)).length;
  return overlap / topicWords.length < 0.5;
}
