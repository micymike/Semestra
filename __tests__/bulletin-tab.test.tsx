import { BulletinTab } from '@/components/tabs/bulletin-tab';
import { render, screen } from '@testing-library/react-native';
import React from 'react';

jest.mock('@/contexts/auth-context', () => ({
  useAuth: () => ({ user: null, role: 'student', isEnrolled: false, loading: false, bootstrapped: true }),
}));
jest.mock('@/lib/supabase-client', () => require('./fixtures/supabase-mock'));
jest.mock('@/contexts/theme-context', () => ({
  useTheme: () => ({
    theme: 'light',
    isDark: false,
    palette: require('@/lib/app-theme').AppColors.light,
    navigationTheme: {},
    setTheme: jest.fn(),
  }),
}));

describe('BulletinTab guest state', () => {
  it('explains that class bulletins require sign-in and class access', () => {
    render(<BulletinTab />);

    expect(screen.getByText('Bulletins are class-based')).toBeTruthy();
    expect(screen.getByText(/announcements and class bulletin boards become available after sign in/)).toBeTruthy();
    expect(screen.getByText('Sign in to view your class announcements.')).toBeTruthy();
  });

  it('does not expose private bulletin content to a guest', () => {
    render(<BulletinTab />);

    expect(screen.queryByText('Test Bulletin 1')).toBeNull();
    expect(screen.queryByText('Test Bulletin 2')).toBeNull();
  });
});
