import { CollaborativeRoom, StudyEffect, StudyMediaOptions } from './collaborative-study-types';
export interface StudyRoomPanelProps {
  room: CollaborativeRoom; memberId: string; inviteUrl: string; busy: boolean; error: string | null;
  effect: StudyEffect; onEffect: (effect: StudyEffect) => Promise<void>;
  localStream: MediaStream | null; remoteStreams: Record<string, MediaStream>; options: StudyMediaOptions;
  clockOffset: number; minimized: boolean; onMinimize: () => void; onLeave: () => void;
  onToggle: (kind: 'video' | 'audio') => void; onReconnect: () => void;
  onTimer: (action: 'start' | 'pause' | 'reset' | 'lengths', phase?: 'focus' | 'break', minutes?: { focus: number; break: number }) => void;
  onChat: (text: string) => Promise<boolean>; onLock: () => void; onVisibility: () => void; onEnd: () => void;
}
