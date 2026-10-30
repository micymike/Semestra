import { AITutorModal } from '@/components/ai/ai-tutor-modal';
import { queryAI } from '@/lib/services/ai-service';
import { buildAITutorContext } from '@/lib/ai-tutor-context';
import { fetchMentionedFileContext } from '@/lib/file-context';
import { suggestVideos } from '@/lib/youtube-search';
import { vaultAIContext } from '@/lib/vault-ai-context.service';
import { supabase } from '@/lib/supabase-client';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import React from 'react';

jest.mock('@/lib/services/ai-service', () => ({ queryAI: jest.fn() }));
jest.mock('@/lib/ai-tutor-context', () => ({ buildAITutorContext: jest.fn() }));
jest.mock('@/lib/file-context', () => ({ fetchMentionedFileContext: jest.fn() }));
jest.mock('@/lib/youtube-search', () => ({ suggestVideos: jest.fn() }));
jest.mock('@/lib/vault-ai-context.service', () => ({
  vaultAIContext: { initialize: jest.fn(), syncWithVault: jest.fn(), getAllNotes: jest.fn() },
}));
jest.mock('@/lib/enhanced-ai-context.service', () => ({
  enhancedAIContext: {
    initialize: jest.fn(),
    syncEnhancedContext: jest.fn(),
    processFileForAI: jest.fn(),
    getContextForAI: jest.fn(),
  },
}));
jest.mock('@/lib/supabase-client', () => ({
  supabase: { auth: { getUser: jest.fn(), getSession: jest.fn() }, from: jest.fn() },
}));
jest.mock('@/components/math-markdown', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return { MathMarkdownText: ({ text }: { text: string }) => <Text>{text}</Text> };
});
jest.mock('@/components/ai/thinking-status', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return { ThinkingStatus: () => <Text>thinking</Text> };
});
jest.mock('expo-linear-gradient', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    LinearGradient: ({ children, ...props }: { children?: React.ReactNode }) => (
      <View {...props}>{children}</View>
    ),
  };
});

const queryAIMock = queryAI as jest.Mock;
const buildContextMock = buildAITutorContext as jest.Mock;
const fetchFilesMock = fetchMentionedFileContext as jest.Mock;
const suggestVideosMock = suggestVideos as jest.Mock;
const getAllNotesMock = vaultAIContext.getAllNotes as jest.Mock;
const getUserMock = (supabase.auth as unknown as { getUser: jest.Mock }).getUser;
const fromMock = supabase.from as jest.Mock;

function stubQueryChains() {
  const chain: Record<string, jest.Mock> = {};
  chain.select = jest.fn(() => chain);
  chain.eq = jest.fn(() => chain);
  chain.or = jest.fn(() => chain);
  chain.order = jest.fn(() => chain);
  chain.limit = jest.fn(async () => ({ data: [], error: null }));
  chain.single = jest.fn(async () => ({ data: null, error: null }));
  fromMock.mockImplementation(() => chain);
}

beforeEach(() => {
  jest.clearAllMocks();
  stubQueryChains();
  getAllNotesMock.mockResolvedValue([]);
  fetchFilesMock.mockResolvedValue('');
  suggestVideosMock.mockResolvedValue([]);
  buildContextMock.mockResolvedValue({
    conversationSummary: null,
    academicContext: {},
    vaultContext: '',
    units: [],
    announcements: [],
    notifications: [],
  });
  queryAIMock.mockResolvedValue('AI answer here');
  getUserMock.mockResolvedValue({ data: { user: null } });
});

describe('AITutorModal', () => {
  it('renders nothing when hidden', () => {
    render(<AITutorModal isVisible={false} onClose={jest.fn()} unitName="Test Unit" />);
    expect(screen.queryByText('◉ AI TUTOR')).toBeNull();
  });

  it('renders header, input, and quick prompts when visible', () => {
    render(<AITutorModal isVisible={true} onClose={jest.fn()} unitName="Test Unit" />);
    expect(screen.getByText('◉ AI TUTOR')).toBeTruthy();
    expect(screen.getByText('↳ Test Unit')).toBeTruthy();
    expect(screen.getByText('Ask me anything')).toBeTruthy();
    expect(screen.getByPlaceholderText('Ask about Test Unit...')).toBeTruthy();
    expect(screen.getByText('Missed this week?')).toBeTruthy();
    expect(screen.getByText('Deadlines')).toBeTruthy();
  });

  it('updates the input as the student types', () => {
    render(<AITutorModal isVisible={true} onClose={jest.fn()} unitName="Test Unit" />);
    const input = screen.getByPlaceholderText('Ask about Test Unit...');
    fireEvent.changeText(input, 'What is mitosis?');
    expect(input.props.value).toBe('What is mitosis?');
  });

  it('answers guests offline without calling the model', async () => {
    render(<AITutorModal isVisible={true} onClose={jest.fn()} unitName="Test Unit" />);
    const input = screen.getByPlaceholderText('Ask about Test Unit...');
    fireEvent.changeText(input, 'What does Pro cost?');
    fireEvent.press(screen.getByText('↑'));
    await waitFor(() => expect(screen.getByText(/Free, Pro, and Premium/)).toBeTruthy());
    expect(queryAIMock).not.toHaveBeenCalled();
  });

  it('sends signed-in questions to the tutor with unit context', async () => {
    getUserMock.mockResolvedValue({ data: { user: { id: 'u1' } } });
    render(
      <AITutorModal isVisible={true} onClose={jest.fn()} unitName="Biology 101" unitId="unit-1" />,
    );
    fireEvent.changeText(
      screen.getByPlaceholderText('Ask about Biology 101...'),
      'Explain mitosis',
    );
    fireEvent.press(screen.getByText('↑'));
    await waitFor(() => expect(screen.getByText('AI answer here')).toBeTruthy());
    expect(buildContextMock).toHaveBeenCalledWith('u1', 'Explain mitosis', 'unit-1');
    expect(queryAIMock).toHaveBeenCalled();
    const [sentText, context] = queryAIMock.mock.calls[0];
    expect(sentText).toBe('Explain mitosis');
    expect(context.currentUnit).toBe('unit-1');
    expect(context.unitName).toBe('Biology 101');
  });

  it('labels AI answers as AI-generated', async () => {
    getUserMock.mockResolvedValue({ data: { user: { id: 'u1' } } });
    render(<AITutorModal isVisible={true} onClose={jest.fn()} unitName="Test Unit" />);
    fireEvent.changeText(
      screen.getByPlaceholderText('Ask about Test Unit...'),
      'Hello tutor',
    );
    fireEvent.press(screen.getByText('↑'));
    await waitFor(() => expect(screen.getByText(/AI-generated/)).toBeTruthy());
  });

  it('sends quick prompts directly', async () => {
    getUserMock.mockResolvedValue({ data: { user: { id: 'u1' } } });
    render(<AITutorModal isVisible={true} onClose={jest.fn()} unitName="Test Unit" />);
    fireEvent.press(screen.getByText('Deadlines'));
    await waitFor(() => expect(queryAIMock).toHaveBeenCalled());
    expect(queryAIMock.mock.calls[0][0]).toContain('upcoming deadlines');
  });
});
