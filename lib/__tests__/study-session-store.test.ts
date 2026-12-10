import { clearStudySession, loadStudySession, saveStudySession } from '../study-session-store';

function fakeStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
  };
}

const record = { roomId: 'room', memberId: 'member', inviteUrl: 'https://app.example/study?invite=abc', invite: 'abc', camera: true, microphone: false };

describe('study session store', () => {
  beforeEach(() => { (global as any).sessionStorage = fakeStorage(); });
  afterEach(() => { delete (global as any).sessionStorage; });
  it('round-trips a session record', () => {
    saveStudySession(record);
    expect(loadStudySession()).toEqual(record);
  });
  it('returns null for missing, corrupt, or partial records', () => {
    expect(loadStudySession()).toBeNull();
    (global as any).sessionStorage.setItem('semestra:study-session', '{broken');
    expect(loadStudySession()).toBeNull();
    (global as any).sessionStorage.setItem('semestra:study-session', JSON.stringify({ roomId: 'room' }));
    expect(loadStudySession()).toBeNull();
  });
  it('clears the record', () => {
    saveStudySession(record);
    clearStudySession();
    expect(loadStudySession()).toBeNull();
  });
  it('survives without sessionStorage', () => {
    delete (global as any).sessionStorage;
    expect(loadStudySession()).toBeNull();
    expect(() => { saveStudySession(record); clearStudySession(); }).not.toThrow();
  });
});
