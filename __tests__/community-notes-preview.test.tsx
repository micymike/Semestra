import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { CommunityNotesSheet } from '@/components/study-hub/community-notes-sheet';
import { supabase } from '@/lib/supabase-client';
import { useAuth } from '@/contexts/auth-context';

// This suite renders the full CommunityNotesSheet, which is slow enough to
// exceed Jest's default 5s per-test limit under full-suite parallel load —
// the pre-push gate runs all suites in parallel, so give these tests headroom.
jest.setTimeout(20000);

jest.mock('@/contexts/auth-context', () => ({ useAuth: jest.fn(() => ({ user: { id: 'student' } })) }));
jest.mock('@/contexts/theme-context', () => ({ useTheme: () => ({ isDark: false, palette: { text: '#111111', muted: '#666666', bg: '#ffffff', card: '#ffffff', border: '#eeeeee' } }) }));
jest.mock('@/lib/supabase-client', () => ({ supabase: { from: jest.fn() } }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('expo-file-system/legacy', () => ({ downloadAsync: jest.fn(), cacheDirectory: 'cache/' }));
jest.mock('@/lib/alert', () => ({ Alert: { alert: jest.fn() } }));
jest.mock('@/lib/api-config', () => ({ BACKEND_URL: 'https://api.example' }));
jest.mock('@/lib/form-data-file', () => ({ appendFileToFormData: jest.fn() }));
jest.mock('@/lib/vault-ai-service-streaming', () => ({ queryVaultAI: jest.fn() }));
jest.mock('@/lib/ai-memory-import', () => ({ getMemoryContext: jest.fn() }));
jest.mock('@/lib/flashcard-service', () => ({ FlashcardService: { saveDeck: jest.fn() } }));
jest.mock('@/components/markdown-text', () => ({ MarkdownText: () => null }));
jest.mock('@/components/summary/summary-generator', () => ({ SummaryGenerator: () => null }));
jest.mock('@/components/practice/practice-session', () => ({ PracticeSession: () => null }));
jest.mock('@/components/exam/exam-simulator', () => ({ ExamSimulatorLauncher: () => null }));
jest.mock('@/components/tabs/vault-ai-chat-modal', () => ({
  VaultAIChatModal: (props: any) => {
    if (!props.visible) return null;
    const { View, Text, TouchableOpacity } = require('react-native');
    return <View testID={props.viewerOnly ? 'community-reader' : 'community-chat'} {...props}><TouchableOpacity onPress={props.onClose}><Text>Close reader</Text></TouchableOpacity></View>;
  },
}));

describe('Community Notes shared document reader', () => {
  const note = { id: 'community-docx', title: 'OpenGL.docx', description: 'Saved lecture content', category: 'NOTES', file_url: 'https://storage.example/OpenGL.docx' };
  let query: any;
  beforeEach(() => {
    jest.clearAllMocks();
    (useAuth as jest.Mock).mockReturnValue({ user: { id: 'student' } });
    query = { select: jest.fn().mockReturnThis(), eq: jest.fn().mockReturnThis(), neq: jest.fn().mockReturnThis(), not: jest.fn().mockReturnThis(), order: jest.fn().mockReturnThis(), limit: jest.fn().mockResolvedValue({ data: [note], error: null }) };
    (supabase.from as jest.Mock).mockReturnValue(query);
  });
  async function selectNote() { fireEvent.press(await screen.findByText('OpenGL.docx')); }

  it('opens the full shared reader with file identity, original URL and saved-text recovery', async () => {
    render(<CommunityNotesSheet visible onClose={jest.fn()} />);
    await selectNote(); fireEvent.press(screen.getByText('Open Notes'));
    expect(screen.getByTestId('community-reader').props).toMatchObject({ fileId: note.id, pdfUrl: note.file_url, pdfTitle: note.title, fallbackContent: note.description, viewerOnly: true });
    expect(query.eq).toHaveBeenCalledWith('ownership_scope', 'community');
  });
  it('returns to note actions when the reader closes', async () => {
    render(<CommunityNotesSheet visible onClose={jest.fn()} />);
    await selectNote(); fireEvent.press(screen.getByText('Open Notes')); fireEvent.press(screen.getByText('Close reader'));
    expect(screen.queryByTestId('community-reader')).toBeNull();
    expect(screen.getByText('Open Notes')).toBeTruthy();
    expect(screen.getByText('Summary')).toBeTruthy();
  });
  it('passes the same file ID and fallback to AI Chat for preview and document context', async () => {
    render(<CommunityNotesSheet visible onClose={jest.fn()} />);
    await selectNote(); fireEvent.press(screen.getByText('AI Chat'));
    expect(screen.getByTestId('community-chat').props).toMatchObject({ fileId: note.id, pdfUrl: note.file_url, fallbackContent: note.description });
  });
  it('allows the reader to refresh an absent stored URL or show saved text', async () => {
    query.limit.mockResolvedValue({ data: [{ ...note, file_url: null }], error: null });
    render(<CommunityNotesSheet visible onClose={jest.fn()} />);
    await selectNote(); fireEvent.press(screen.getByText('Open Notes'));
    const props = screen.getByTestId('community-reader').props;
    expect(props).toMatchObject({ fileId: note.id, fallbackContent: note.description });
    expect(props.pdfUrl).toBeUndefined();
  });
  it('closes the reader when the parent sheet is hidden', async () => {
    const { rerender } = render(<CommunityNotesSheet visible onClose={jest.fn()} />);
    await selectNote(); fireEvent.press(screen.getByText('Open Notes'));
    rerender(<CommunityNotesSheet visible={false} onClose={jest.fn()} />);
    await waitFor(() => expect(screen.queryByTestId('community-reader')).toBeNull());
  });
  it('keeps community notes behind sign-in', () => {
    (useAuth as jest.Mock).mockReturnValue({ user: null });
    render(<CommunityNotesSheet visible onClose={jest.fn()} />);
    expect(screen.getByText('Sign in to browse')).toBeTruthy();
    expect(supabase.from).not.toHaveBeenCalled();
  });
});
