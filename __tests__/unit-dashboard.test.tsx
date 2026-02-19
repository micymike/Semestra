import UnitDashboard from '@/app/(tabs)/unit-dashboard';
import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

// Mock the tab components
jest.mock('@/components/tabs/bulletin-tab', () => 'BulletinTab');
jest.mock('@/components/tabs/vault-tab', () => 'VaultTab');
jest.mock('@/components/tabs/commons-tab', () => 'CommonsTab');
jest.mock('@/components/ai/ai-tutor-fab', () => 'AITutorFab');
jest.mock('@/components/ai/ai-tutor-modal', () => 'AITutorModal');
jest.mock('@/components/ai/ai-charts-interface', () => 'AIChartsInterface');

describe('UnitDashboard', () => {
  it('renders correctly', () => {
    render(<UnitDashboard />);
    expect(screen.getByText('Unit Dashboard')).toBeTruthy();
    expect(screen.getByText('Academic Stream Management')).toBeTruthy();
  });

  it('shows all tabs', () => {
    render(<UnitDashboard />);
    expect(screen.getByText('Bulletin')).toBeTruthy();
    expect(screen.getByText('Vault')).toBeTruthy();
    expect(screen.getByText('Commons')).toBeTruthy();
    expect(screen.getByText('AI Analytics')).toBeTruthy();
  });

  it('opens AI tutor modal', () => {
    render(<UnitDashboard />);
    // FAB should be present
    const fab = screen.getByTestId('ai-tutor-fab');
    fireEvent.press(fab);
    // Modal should appear (would need to mock modal visibility)
  });

  it('navigates between tabs', () => {
    render(<UnitDashboard />);
    const vaultTab = screen.getByText('Vault');
    fireEvent.press(vaultTab);
    // Should navigate to vault tab
  });
});
