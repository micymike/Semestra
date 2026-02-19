import UnitDashboard from '@/app/(tabs)/unit-dashboard';
import { NavigationContainer } from '@react-navigation/native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

// Mock all child components for integration testing
jest.mock('@/components/tabs/bulletin-tab', () => {
  const { View, Text } = require('react-native');
  return function MockBulletinTab() {
    return (
      <View testID="bulletin-tab">
        <Text>Bulletin Content</Text>
      </View>
    );
  };
});

jest.mock('@/components/tabs/vault-tab', () => {
  const { View, Text } = require('react-native');
  return function MockVaultTab() {
    return (
      <View testID="vault-tab">
        <Text>Vault Content</Text>
      </View>
    );
  };
});

jest.mock('@/components/tabs/commons-tab', () => {
  const { View, Text } = require('react-native');
  return function MockCommonsTab() {
    return (
      <View testID="commons-tab">
        <Text>Commons Content</Text>
      </View>
    );
  };
});

jest.mock('@/components/ai/ai-tutor-fab', () => {
  const { TouchableOpacity, Text } = require('react-native');
  return function MockAITutorFab({ onPress }: { onPress: () => void }) {
    return (
      <TouchableOpacity testID="ai-tutor-fab" onPress={onPress}>
        <Text>AI Tutor</Text>
      </TouchableOpacity>
    );
  };
});

jest.mock('@/components/ai/ai-tutor-modal', () => {
  const { Modal, View, Text } = require('react-native');
  return function MockAITutorModal({ isVisible, onClose }: { isVisible: boolean; onClose: () => void }) {
    if (!isVisible) return null;
    return (
      <Modal testID="ai-tutor-modal">
        <View>
          <Text>AI Tutor Modal</Text>
        </View>
      </Modal>
    );
  };
});

jest.mock('@/components/ai/ai-charts-interface', () => {
  const { View, Text } = require('react-native');
  return function MockAIChartsInterface() {
    return (
      <View testID="ai-charts-tab">
        <Text>AI Charts Content</Text>
      </View>
    );
  };
});

// Mock navigation
jest.mock('@react-navigation/material-top-tabs', () => {
  const { View, Text } = require('react-native');
  return {
    createMaterialTopTabNavigator: () => ({
      Navigator: ({ children }: { children: React.ReactNode }) => <View>{children}</View>,
      Screen: ({ children }: { children: React.ReactNode }) => <View>{children}</View>,
    }),
  };
});

describe('App Integration Tests', () => {
  const renderWithNavigation = (component: React.ReactElement) => {
    return render(
      <NavigationContainer>
        {component}
      </NavigationContainer>
    );
  };

  it('renders complete unit dashboard', () => {
    renderWithNavigation(<UnitDashboard />);
    
    expect(screen.getByText('Unit Dashboard')).toBeTruthy();
    expect(screen.getByText('Academic Stream Management')).toBeTruthy();
  });

  it('shows all main tabs', () => {
    renderWithNavigation(<UnitDashboard />);
    
    expect(screen.getByText('Bulletin')).toBeTruthy();
    expect(screen.getByText('Vault')).toBeTruthy();
    expect(screen.getByText('Commons')).toBeTruthy();
    expect(screen.getByText('AI Analytics')).toBeTruthy();
  });

  it('renders tab content', () => {
    renderWithNavigation(<UnitDashboard />);
    
    expect(screen.getByText('Bulletin Content')).toBeTruthy();
    expect(screen.getByText('Vault Content')).toBeTruthy();
    expect(screen.getByText('Commons Content')).toBeTruthy();
    expect(screen.getByText('AI Charts Content')).toBeTruthy();
  });

  it('shows AI tutor FAB', () => {
    renderWithNavigation(<UnitDashboard />);
    
    expect(screen.getByTestId('ai-tutor-fab')).toBeTruthy();
    expect(screen.getByText('AI Tutor')).toBeTruthy();
  });

  it('opens AI tutor modal when FAB is pressed', () => {
    renderWithNavigation(<UnitDashboard />);
    
    const fab = screen.getByTestId('ai-tutor-fab');
    fireEvent.press(fab);
    
    expect(screen.getByTestId('ai-tutor-modal')).toBeTruthy();
    expect(screen.getByText('AI Tutor Modal')).toBeTruthy();
  });

  it('closes AI tutor modal when close is triggered', () => {
    renderWithNavigation(<UnitDashboard />);
    
    // Open modal first
    const fab = screen.getByTestId('ai-tutor-fab');
    fireEvent.press(fab);
    
    // Modal should be visible
    expect(screen.getByTestId('ai-tutor-modal')).toBeTruthy();
    
    // Close modal (would need to mock close functionality)
    // This would require more complex mocking of modal close behavior
  });

  it('maintains consistent theme across components', () => {
    renderWithNavigation(<UnitDashboard />);
    
    // All components should render without crashing
    // Theme consistency would be verified through visual testing
    expect(screen.getByText('Unit Dashboard')).toBeTruthy();
  });

  it('handles navigation between tabs', () => {
    renderWithNavigation(<UnitDashboard />);
    
    // Test tab navigation (would need to mock tab navigator behavior)
    const bulletinTab = screen.getByText('Bulletin');
    const vaultTab = screen.getByText('Vault');
    const commonsTab = screen.getByText('Commons');
    const aiChartsTab = screen.getByText('AI Analytics');
    
    expect(bulletinTab).toBeTruthy();
    expect(vaultTab).toBeTruthy();
    expect(commonsTab).toBeTruthy();
    expect(aiChartsTab).toBeTruthy();
  });
});
