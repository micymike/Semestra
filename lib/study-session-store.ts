export interface StudySessionRecord {
  roomId: string; memberId: string; inviteUrl: string; invite: string | null; camera: boolean; microphone: boolean;
}

const KEY = 'semestra:study-session';

/**
 * Per-tab resume ticket. sessionStorage survives reloads but not new tabs, so
 * reloading rejoins the same membership while a second tab stays a fresh (and
 * correctly duplicate-guarded) join. Never holds access tokens.
 */
export function loadStudySession(): StudySessionRecord | null {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || typeof data.roomId !== 'string' || typeof data.memberId !== 'string' || typeof data.inviteUrl !== 'string') return null;
    return {
      roomId: data.roomId, memberId: data.memberId, inviteUrl: data.inviteUrl,
      invite: typeof data.invite === 'string' ? data.invite : null,
      camera: data.camera === true, microphone: data.microphone === true,
    };
  } catch {
    return null;
  }
}

export function saveStudySession(record: StudySessionRecord): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(record));
  } catch { /* Storage is optional; the live room does not depend on it. */ }
}

export function clearStudySession(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch { /* ignore */ }
}
