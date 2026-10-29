import { isExitGuidedRequest, isNewTopicRequest } from '@/lib/guided-utils';
import type { StudySession } from '@/lib/study-session';

const session = (topicName: string) =>
  ({ topicName }) as StudySession;

describe('isNewTopicRequest', () => {
  it('returns false without a session', () => {
    expect(isNewTopicRequest("let's study physics", null)).toBe(false);
  });

  it('detects a clear topic switch', () => {
    expect(
      isNewTopicRequest('lets study linear algebra 2', session('Balloon related rates')),
    ).toBe(true);
  });

  it('ignores follow-ups on the same topic', () => {
    expect(
      isNewTopicRequest('can you show the related rates steps for the balloon?', session('Balloon related rates')),
    ).toBe(false);
  });

  it('ignores messages without switch phrases', () => {
    expect(isNewTopicRequest('what is the derivative?', session('Balloon related rates'))).toBe(false);
  });

  it('treats switch phrases with heavy overlap as the same topic', () => {
    expect(
      isNewTopicRequest('teach me more about balloon related rates', session('Balloon related rates')),
    ).toBe(false);
  });
});

describe('isExitGuidedRequest', () => {
  it.each(['exit', 'quit', 'stop', 'exit guided', 'stop tutoring', 'back to normal chat', 'normal mode'])(
    'detects exit: %s',
    (text) => expect(isExitGuidedRequest(text)).toBe(true),
  );

  it.each(['explain osmosis', 'exit velocity of a rocket', 'stop codon in translation'])(
    'does not exit on: %s',
    (text) => expect(isExitGuidedRequest(text)).toBe(false),
  );
});
