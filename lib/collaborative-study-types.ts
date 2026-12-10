export interface CollaborativeMember { id: string; userId: string; name: string; publicationId: string | null }
export interface CollaborativeRoom {
  id: string; name: string; hostId: string; locked: boolean; visibility: 'open' | 'private'; expiresAt: number; ended: boolean; serverTime: number; maxParticipants: number;
  members: CollaborativeMember[];
  timer: { phase: 'focus' | 'break'; status: 'paused' | 'running'; remainingSeconds: number; endsAt: number | null; lengths: { focus: number; break: number } };
  messages: { id: string; memberId: string; name: string; text: string; createdAt: number }[];
}
export interface CollaborativeJoin { room: CollaborativeRoom; memberId: string; inviteUrl: string }
export interface StudyMediaOptions { camera: boolean; microphone: boolean }
export type BackgroundEffect =
  | { kind: 'off' }
  | { kind: 'blur'; strength: 'light' | 'heavy' }
  | { kind: 'scene'; scene: 'night' | 'sunset' | 'ocean' }
  | { kind: 'studio'; preset: 'amber' | 'ocean' }
  | { kind: 'custom'; image: unknown; preview: string };
export type FilterEffect =
  | { kind: 'none' } | { kind: 'mono' } | { kind: 'sepia' } | { kind: 'vivid' } | { kind: 'warm' } | { kind: 'cool' };
export type AppearanceEffect =
  | { kind: 'off' } | { kind: 'studio-light' } | { kind: 'soft-glow' };
/** Stackable, Meet-style: background, color filter, and appearance combine. */
export interface StudyEffect { background: BackgroundEffect; filter: FilterEffect; appearance: AppearanceEffect }
export const NO_EFFECT: StudyEffect = { background: { kind: 'off' }, filter: { kind: 'none' }, appearance: { kind: 'off' } };
export interface OpenRoomSummary { id: string; name: string; members: number; maxParticipants: number; locked: boolean; expiresAt: number }
export interface CollaborativeStudyContextValue {
  room: CollaborativeRoom | null; busy: boolean; error: string | null; resuming: boolean;
  create: (name: string, options: StudyMediaOptions, open?: boolean) => Promise<void>;
  join: (invite: string, options: StudyMediaOptions) => Promise<void>;
  quick: (options: StudyMediaOptions) => Promise<void>;
  joinOpen: (roomId: string, options: StudyMediaOptions) => Promise<void>;
}
