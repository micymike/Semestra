import React, { createContext, useContext } from 'react';
import { CollaborativeStudyContextValue } from '@/lib/collaborative-study-types';
const unavailable = async () => { throw new Error('Open Study Together in your browser.'); };
const StudyContext = createContext<CollaborativeStudyContextValue>({ room: null, busy: false, error: null, resuming: false, create: unavailable, join: unavailable, quick: unavailable, joinOpen: unavailable });
/** Native builds never import browser/WebRTC code or require a new native dependency. */
export function CollaborativeStudyProvider({ children }: { children: React.ReactNode }) { return <>{children}</>; }
export function useCollaborativeStudy() { return useContext(StudyContext); }
