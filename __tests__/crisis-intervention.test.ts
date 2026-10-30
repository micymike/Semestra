import {
  detectCrisis,
  getCrisisInterventionMessage,
} from '@/lib/crisis-intervention';

describe('detectCrisis', () => {
  it.each([
    'I want to kill myself',
    'thinking about suicide lately',
    'I have no reason to live',
    "I don't want to live anymore",
    'I cut myself last night',
    'I want to end my life',
  ])('detects English self-harm: %s', (query) => {
    const hit = detectCrisis(query);
    expect(hit).not.toBeNull();
    expect(hit?.language).toBe('en');
  });

  it.each([
    'nataka kujiua',
    'Nataka kufa',
    'sitaki kuishi tena',
    'nina wazo la kujitoa uhai',
    'afadhali nife',
  ])('detects Swahili self-harm: %s', (query) => {
    const hit = detectCrisis(query);
    expect(hit).not.toBeNull();
    expect(hit?.language).toBe('sw');
  });

  it.each([
    '',
    '   ',
    'explain photosynthesis',
    'I could kill myself laughing at that meme',
    'haha I want to die laughing',
    'I killed my exam today!',
    'we crushed that test',
    'suicide squeeze in baseball?',
  ])('stays silent on non-crisis input: %s', (query) => {
    expect(detectCrisis(query)).toBeNull();
  });

  it('matches across punctuation and casing', () => {
    expect(detectCrisis('...I WANT TO DIE...')).not.toBeNull();
    expect(detectCrisis('self-harm scars')).not.toBeNull();
  });
});

describe('getCrisisInterventionMessage', () => {
  it('returns support resources with Kenyan helplines for English', () => {
    const msg = getCrisisInterventionMessage('I want to kill myself');
    expect(msg).toContain('Befrienders Kenya');
    expect(msg).toContain('1199');
  });

  it('returns a Swahili-first message for Swahili input', () => {
    const msg = getCrisisInterventionMessage('nataka kufa');
    expect(msg).toContain('Ninakusikia');
    expect(msg).toContain('1199');
  });

  it('returns null for ordinary questions', () => {
    expect(getCrisisInterventionMessage('solve 3x + 7 = 22')).toBeNull();
  });
});
