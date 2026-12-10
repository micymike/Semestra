export interface StudyMediaSession {
  id: string;
  sourceId?: string;
  mids: string[];
  awaitingAnswer?: boolean;
}
export interface StudyMember {
  id: string;
  userId: string;
  name: string;
  lastSeen: number;
  leaving?: boolean;
  publicationId?: string;
  publisher?: StudyMediaSession;
  receivers: StudyMediaSession[];
  iceServers?: unknown[];
}
export interface StudyRoom {
  id: string;
  name: string;
  visibility: 'open' | 'private';
  hostId: string;
  invite: string;
  createdAt: number;
  expiresAt: number;
  ended: boolean;
  locked: boolean;
  members: StudyMember[];
  closedMembers?: { id: string; userId: string }[];
  orphaned?: StudyMediaSession[];
  timer: { phase: 'focus' | 'break'; status: 'paused' | 'running'; remainingSeconds: number; endsAt: number | null; lengths: { focus: number; break: number } };
  messages: { id: string; memberId: string; name: string; text: string; createdAt: number }[];
}
