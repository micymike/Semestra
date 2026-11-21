import UnitExplorer from '@/app/(tabs)/unit-dashboard';
import { render, screen } from '@testing-library/react-native';
import React from 'react';

jest.mock('@/contexts/auth-context', () => ({
  useAuth: () => ({ user: null, role: 'student', isEnrolled: false, loading: false, bootstrapped: true }),
}));
jest.mock('@/contexts/active-course-context', () => ({
  useActiveCourse: () => ({ activeClassId: null, setActiveClassId: jest.fn(), activeCourse: null }),
}));
jest.mock('@/lib/supabase-client', () => require('./fixtures/supabase-mock'));
jest.mock('@/lib/baas-service', () => ({
  __esModule: true,
  default: { getUnitFiles: jest.fn(() => Promise.resolve([])), subscribeToFiles: jest.fn(() => ({ unsubscribe: jest.fn() })) },
}));
jest.mock('@/lib/vault-ai-context.service', () => ({ vaultAIContext: { initialize: jest.fn(), updateContext: jest.fn() } }));
jest.mock('@/components/tabs/vault-ai-chat-modal', () => ({ VaultAIChatModal: () => null }));
jest.mock('@/components/tabs/unit-bulletin-tab', () => ({ UnitBulletinTab: () => null }));
jest.mock('@/components/tabs/vault-tab', () => ({ VaultTab: () => null }));
jest.mock('@/components/ai/ai-tutor-modal', () => ({ AITutorModal: () => null }));
jest.mock('@/contexts/theme-context', () => ({
  useTheme: () => ({
    theme: 'light',
    isDark: false,
    palette: require('@/lib/app-theme').AppColors.light,
    navigationTheme: {},
    setTheme: jest.fn(),
  }),
}));

describe('UnitExplorer', () => {
  it('renders the current units landing view', () => {
    render(<UnitExplorer />);

    expect(screen.getByText('My Units')).toBeTruthy();
    expect(screen.getByText('Loading units...')).toBeTruthy();
  });

  it('does not show the parked smart bulk upload action', () => {
    render(<UnitExplorer />);

    expect(screen.queryByText('Smart Bulk Upload')).toBeNull();
  });
});
