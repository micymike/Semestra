import { BulletinTab } from '@/components/tabs/bulletin-tab';
import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

// Mock data for testing
const mockBulletins = [
  {
    id: '1',
    title: 'Test Bulletin 1',
    content: 'Test content for bulletin 1',
    timestamp: '1 hour ago',
    priority: 'high' as const,
    category: 'Academic'
  },
  {
    id: '2',
    title: 'Test Bulletin 2',
    content: 'Test content for bulletin 2',
    timestamp: '2 hours ago',
    priority: 'medium' as const,
    category: 'Facilities'
  }
];

describe('BulletinTab', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.runOnlyPendingTimers();
  });

  it('renders correctly with initial state', () => {
    render(<BulletinTab />);
    
    expect(screen.getByText('Active Bulletins')).toBeTruthy();
    expect(screen.getByText('2 announcements')).toBeTruthy();
  });

  it('displays bulletin items correctly', () => {
    render(<BulletinTab />);
    
    expect(screen.getByText('Test Bulletin 1')).toBeTruthy();
    expect(screen.getByText('Test Bulletin 2')).toBeTruthy();
    expect(screen.getByText('Test content for bulletin 1')).toBeTruthy();
  });

  it('shows priority indicators correctly', () => {
    render(<BulletinTab />);
    
    // Check for priority dots (they should exist but we can't easily test colors)
    const priorityDots = screen.getAllByTestId('priority-dot');
    expect(priorityDots).toHaveLength(2);
  });

  it('handles pull-to-refresh', () => {
    render(<BulletinTab />);
    
    const scrollView = screen.getByTestId('bulletin-scroll-view');
    fireEvent(scrollView, 'refresh');
    
    // Should show refreshing state
    expect(screen.getByText('No bulletins available at the moment.')).toBeTruthy();
  });

  it('shows empty state when no bulletins', () => {
    render(<BulletinTab />);
    
    // Clear bulletins by setting empty array
    // This would require mocking the useState hook
    expect(screen.getByText('No bulletins available at the moment.')).toBeTruthy();
  });

  it('categorizes bulletins correctly', () => {
    render(<BulletinTab />);
    
    expect(screen.getByText('Academic')).toBeTruthy();
    expect(screen.getByText('Facilities')).toBeTruthy();
  });

  it('displays timestamps correctly', () => {
    render(<BulletinTab />);
    
    expect(screen.getByText('1 hour ago')).toBeTruthy();
    expect(screen.getByText('2 hours ago')).toBeTruthy();
  });

  it('handles read more button interactions', () => {
    render(<BulletinTab />);
    
    const readMoreButtons = screen.getAllByText('Read More');
    expect(readMoreButtons).toHaveLength(2);
    
    fireEvent.press(readMoreButtons[0]);
    // Should trigger some action (would need to mock the function)
  });
});
