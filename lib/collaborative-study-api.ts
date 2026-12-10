import { BACKEND_URL } from './api-config';
import { apiErrorMessage } from './api-error';
import { supabase } from './supabase-client';
import { CollaborativeJoin, CollaborativeRoom, OpenRoomSummary } from './collaborative-study-types';
export async function studyAuthorization() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) throw new Error('Sign in to join a study room.');
  return { Authorization: 'Bearer ' + session.access_token };
}
export async function studyRequest<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(BACKEND_URL + '/study-rooms' + path, {
    method: body === undefined ? 'GET' : 'POST', signal: signal || AbortSignal.timeout(30000),
    headers: { ...await studyAuthorization(), 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) throw new Error(apiErrorMessage(await response.text(), response.status, 'Study room'));
  return response.json();
}
export function studyMemberPath(roomId: string, memberId: string, suffix = '') {
  return '/' + encodeURIComponent(roomId) + suffix + '?memberId=' + encodeURIComponent(memberId);
}
export const createCollaborativeRoom = (name: string, open = false) => studyRequest<CollaborativeJoin>('', { name, open });
export const joinCollaborativeRoom = (invite: string) => studyRequest<CollaborativeJoin>('/join', { invite });
export const quickCreateRoom = () => studyRequest<CollaborativeJoin>('/quick', {});
export const listOpenRooms = () => studyRequest<OpenRoomSummary[]>('/open');
export const joinOpenRoom = (roomId: string) => studyRequest<CollaborativeJoin>('/open-join', { roomId });
/** Authenticated streaming fetch: no access tokens in URLs, unlike EventSource. */
export async function streamStudyRoom(roomId: string, memberId: string, signal: AbortSignal, onRoom: (room: CollaborativeRoom) => void) {
  const response = await fetch(BACKEND_URL + '/study-rooms' + studyMemberPath(roomId, memberId, '/events'), {
    headers: { ...await studyAuthorization(), Accept: 'text/event-stream' }, signal,
  });
  if (!response.ok) throw new Error(apiErrorMessage(await response.text(), response.status, 'Study connection'));
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Your browser does not support live study-room updates.');
  const decoder = new TextDecoder(); let buffer = '';
  try {
    while (!signal.aborted) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let end: number;
      // Normalize only after a complete frame so CRLF split across chunks is safe.
      while ((end = buffer.search(/\r?\n\r?\n/)) >= 0) {
        const separator = buffer.slice(end).match(/^\r?\n\r?\n/)![0];
        const event = buffer.slice(0, end).replace(/\r\n/g, '\n'); buffer = buffer.slice(end + separator.length);
        const type = event.split('\n').find(l => l.startsWith('event:'))?.slice(6).trim();
        const data = event.split('\n').filter(l => l.startsWith('data:')).map(l => l.slice(5).trimStart()).join('\n');
        if (!data) continue;
        if (type === 'room-error') throw new Error(JSON.parse(data).message);
        if (type === 'room') onRoom(JSON.parse(data));
      }
      if (buffer.length > 200000) throw new Error('Invalid study-room update.');
    }
  } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
}
