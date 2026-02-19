import { NavigationContainer } from '@react-navigation/native';
import { render, RenderOptions } from '@testing-library/react-native';
import React from 'react';

// Custom render function with navigation context
export const renderWithNavigation = (
  ui: React.ReactElement,
  options?: RenderOptions
) => {
  return render(
    <NavigationContainer>
      {ui}
    </NavigationContainer>,
    options
  );
};

// Mock data generators
export const generateMockBulletins = (count = 5) => {
  return Array.from({ length: count }, (_, index) => ({
    id: `bulletin-${index}`,
    title: `Bulletin ${index + 1}`,
    content: `This is the content for bulletin ${index + 1}`,
    timestamp: `${index + 1} hour${index > 0 ? 's' : ''} ago`,
    priority: ['high', 'medium', 'low'][index % 3] as 'high' | 'medium' | 'low',
    category: ['Academic', 'Facilities', 'Events'][index % 3],
  }));
};

export const generateMockResources = (count = 5) => {
  return Array.from({ length: count }, (_, index) => ({
    id: `resource-${index}`,
    title: `Resource ${index + 1}`,
    description: `Description for resource ${index + 1}`,
    category: ['notes', 'cats', 'assignments', 'past-papers', 'references'][index % 5] as any,
    size: `${(Math.random() * 10).toFixed(1)} MB`,
    uploadDate: `${index + 1} day${index > 0 ? 's' : ''} ago`,
    starred: index % 2 === 0,
    cached: index % 3 === 0,
  }));
};

export const generateMockSearchResults = (count = 5) => {
  return Array.from({ length: count }, (_, index) => ({
    id: `result-${index}`,
    title: `Search Result ${index + 1}`,
    content: `Content for search result ${index + 1}`,
    type: ['bulletin', 'resource', 'discussion', 'assignment', 'note'][index % 5] as any,
    semester: ['current', 'summer2024', 'spring2024', 'fall2023'][index % 4],
    unit: `Unit ${index + 1}`,
    date: `2024-${String(index + 1).padStart(2, '0')}-15`,
    isArchived: index > 1,
    relevanceScore: Math.floor(Math.random() * 40) + 60,
    author: `Author ${index + 1}`,
  }));
};

export const generateMockSemesters = () => {
  return [
    {
      id: 'current',
      name: 'Fall 2024',
      year: '2024',
      startDate: '2024-09-01',
      endDate: '2024-12-15',
      isCurrent: true,
      isArchived: false,
      units: 6,
      completedUnits: 4,
      highlights: [
        'Advanced Mathematics - 85% complete',
        'Physics II - Midterm next week',
        'Study group formed for Chemistry',
      ],
    },
    {
      id: 'summer2024',
      name: 'Summer 2024',
      year: '2024',
      startDate: '2024-06-01',
      endDate: '2024-08-15',
      isCurrent: false,
      isArchived: false,
      units: 4,
      completedUnits: 4,
      highlights: [
        'Research Methods - Completed',
        'Statistics - A grade achieved',
        'Lab work completed successfully',
      ],
    },
    {
      id: 'spring2024',
      name: 'Spring 2024',
      year: '2024',
      startDate: '2024-01-15',
      endDate: '2024-05-15',
      isCurrent: false,
      isArchived: true,
      units: 5,
      completedUnits: 5,
      highlights: [
        'Calculus I - Final grade: A-',
        'Biology Fundamentals - Completed',
        'English Composition - Strong performance',
      ],
    },
  ];
};

// Test helpers
export const waitForAsync = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms));

export const mockAsyncFunction = <T extends any[], R>(
  implementation?: (...args: T) => Promise<R>
) => jest.fn().mockImplementation(implementation || (() => Promise.resolve({} as R)));

export const createMockProps = <T extends Record<string, any>>(overrides: Partial<T> = {}): T => {
  return {
    // Default mock props
    isVisible: true,
    onClose: jest.fn(),
    onPress: jest.fn(),
    // Apply overrides
    ...overrides,
  } as T;
};

// Theme constants for testing
export const mockTheme = {
  colors: {
    background: '#0a0a0f',
    primary: '#e94560',
    secondary: '#1a1a2e',
    text: '#f8fafc',
    textSecondary: '#a0a0a0',
    border: '#16213e',
    success: '#10b981',
    warning: '#f59e0b',
    error: '#ef4444',
  },
  fonts: {
    primary: 'Georgia',
    secondary: 'System',
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 16,
    lg: 24,
    xl: 32,
  },
};
