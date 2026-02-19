import { VaultTab } from '@/components/tabs/vault-tab';
import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

// Mock data for testing
const mockResources = [
  {
    id: '1',
    title: 'Test Resource 1',
    description: 'Test description for resource 1',
    category: 'notes' as const,
    size: '2.4 MB',
    uploadDate: '2 days ago',
    starred: true,
    cached: true,
  },
  {
    id: '2',
    title: 'Test Resource 2',
    description: 'Test description for resource 2',
    category: 'cats' as const,
    size: '1.2 MB',
    uploadDate: '1 week ago',
    starred: false,
    cached: false,
  }
];

describe('VaultTab', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.runOnlyPendingTimers();
  });

  it('renders correctly with initial state', () => {
    render(<VaultTab />);
    
    expect(screen.getByPlaceholderText('Search resources...')).toBeTruthy();
    expect(screen.getByText('Total Files')).toBeTruthy();
    expect(screen.getByText('Starred')).toBeTruthy();
    expect(screen.getByText('Cached')).toBeTruthy();
  });

  it('displays resource items correctly', () => {
    render(<VaultTab />);
    
    expect(screen.getByText('Test Resource 1')).toBeTruthy();
    expect(screen.getByText('Test Resource 2')).toBeTruthy();
    expect(screen.getByText('Test description for resource 1')).toBeTruthy();
  });

  it('shows category filters', () => {
    render(<VaultTab />);
    
    expect(screen.getByText('All')).toBeTruthy();
    expect(screen.getByText('Notes')).toBeTruthy();
    expect(screen.getByText('CATs')).toBeTruthy();
    expect(screen.getByText('Assignments')).toBeTruthy();
  });

  it('handles search functionality', () => {
    render(<VaultTab />);
    
    const searchInput = screen.getByPlaceholderText('Search resources...');
    fireEvent.changeText(searchInput, 'Test Resource');
    
    // Should filter results
    expect(screen.getByText('Test Resource 1')).toBeTruthy();
    expect(screen.queryByText('Test Resource 2')).toBeFalsy();
  });

  it('handles category filtering', () => {
    render(<VaultTab />);
    
    const notesFilter = screen.getByText('Notes');
    fireEvent.press(notesFilter);
    
    // Should filter to show only notes
    expect(screen.getByText('Test Resource 1')).toBeTruthy();
    expect(screen.queryByText('Test Resource 2')).toBeFalsy();
  });

  it('handles star toggle', () => {
    render(<VaultTab />);
    
    const starButtons = screen.getAllByTestId('star-button');
    expect(starButtons).toHaveLength(2);
    
    // Toggle first resource star
    fireEvent.press(starButtons[0]);
    // Should update star state (would need to mock useState)
  });

  it('handles cache toggle', () => {
    render(<VaultTab />);
    
    const cacheButtons = screen.getAllByTestId('cache-button');
    expect(cacheButtons).toHaveLength(2);
    
    // Toggle first resource cache
    fireEvent.press(cacheButtons[0]);
    // Should show confirmation dialog
  });

  it('shows starred only filter', () => {
    render(<VaultTab />);
    
    const starredOnlyButton = screen.getByText('Starred Only');
    fireEvent.press(starredOnlyButton);
    
    // Should filter to show only starred items
    expect(screen.getByText('Test Resource 1')).toBeTruthy();
    expect(screen.queryByText('Test Resource 2')).toBeFalsy();
  });

  it('displays resource metadata correctly', () => {
    render(<VaultTab />);
    
    expect(screen.getByText('2.4 MB')).toBeTruthy();
    expect(screen.getByText('1.2 MB')).toBeTruthy();
    expect(screen.getByText('2 days ago')).toBeTruthy();
    expect(screen.getByText('1 week ago')).toBeTruthy();
  });

  it('shows category badges with correct colors', () => {
    render(<VaultTab />);
    
    // Check for category badges
    const categoryBadges = screen.getAllByTestId('category-badge');
    expect(categoryBadges).toHaveLength(2);
    
    // Notes should be blue, CATs should be yellow
    expect(categoryBadges[0]).toHaveStyle({ backgroundColor: '#3b82f620' });
    expect(categoryBadges[1]).toHaveStyle({ backgroundColor: '#f59e0b20' });
  });

  it('shows empty state when no resources', () => {
    render(<VaultTab />);
    
    // Clear search to show empty state
    const searchInput = screen.getByPlaceholderText('Search resources...');
    fireEvent.changeText(searchInput, 'Nonexistent Resource');
    
    expect(screen.getByText('No resources found matching your search.')).toBeTruthy();
  });

  it('handles read more button interactions', () => {
    render(<VaultTab />);
    
    const readMoreButtons = screen.getAllByText('Read More');
    expect(readMoreButtons).toHaveLength(2);
    
    fireEvent.press(readMoreButtons[0]);
    // Should trigger some action (would need to mock the function)
  });

  it('updates statistics correctly', () => {
    render(<VaultTab />);
    
    expect(screen.getByText('2')).toBeTruthy(); // Total files
    expect(screen.getByText('1')).toBeTruthy(); // Starred
    expect(screen.getByText('1')).toBeTruthy(); // Cached
  });
});
