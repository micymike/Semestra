import { VaultTab } from '@/components/tabs/vault-tab';
import { render, screen } from '@testing-library/react-native';
import React from 'react';

jest.mock('@/contexts/auth-context', () => ({
  useAuth: () => ({ user: null, role: 'student', isEnrolled: false, loading: false, bootstrapped: true }),
}));
jest.mock('@/lib/supabase-client', () => require('./fixtures/supabase-mock'));
jest.mock('@/lib/baas-service', () => ({
  __esModule: true,
  default: {
    getUnitFiles: jest.fn(() => Promise.resolve([])),
    subscribeToFiles: jest.fn(() => ({ unsubscribe: jest.fn() })),
  },
}));
jest.mock('@/lib/vault-ai-context.service', () => ({
  vaultAIContext: { initialize: jest.fn(), updateContext: jest.fn() },
}));
jest.mock('@/components/tabs/vault-ai-chat-modal', () => ({ VaultAIChatModal: () => null }));
jest.mock('@/contexts/theme-context', () => ({
  useTheme: () => ({
    theme: 'light',
    isDark: false,
    palette: require('@/lib/app-theme').AppColors.light,
    navigationTheme: {},
    setTheme: jest.fn(),
  }),
}));

describe('VaultTab guest state', () => {
  it('shows public study features without loading private resources', () => {
    render(<VaultTab />);

    expect(screen.getByText('Note organizer')).toBeTruthy();
    expect(screen.getByText('AI study tools')).toBeTruthy();
    expect(screen.getByText(/Folders by unit or topic/)).toBeTruthy();
    expect(screen.getByPlaceholderText('Search resources...')).toBeTruthy();
  });

  it('does not show signed-in resource data to a guest', () => {
    render(<VaultTab />);

    expect(screen.queryByText('Test Resource 1')).toBeNull();
    expect(screen.queryByText('Test Resource 2')).toBeNull();
  });
});
