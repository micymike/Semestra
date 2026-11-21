import { TimeTravelNavigator } from '@/components/search/time-travel-navigator';
import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

describe('TimeTravelNavigator', () => {
  it('renders when visible', () => {
    render(<TimeTravelNavigator isVisible={true} onClose={jest.fn()} onSemesterSelect={jest.fn()} currentSemester="current" />);
    expect(screen.getByText('Time Travel Navigator')).toBeTruthy();
  });

  it('does not render when hidden', () => {
    render(<TimeTravelNavigator isVisible={false} onClose={jest.fn()} onSemesterSelect={jest.fn()} currentSemester="current" />);
    expect(screen.queryByText('Time Travel Navigator')).toBeFalsy();
  });

  it('shows timeline items', () => {
    render(<TimeTravelNavigator isVisible={true} onClose={jest.fn()} onSemesterSelect={jest.fn()} currentSemester="current" />);
    expect(screen.getByText('Fall 2024')).toBeTruthy();
    expect(screen.getByText('Summer 2024')).toBeTruthy();
    expect(screen.getByText('Spring 2024')).toBeTruthy();
    expect(screen.getByText('Fall 2023')).toBeTruthy();
  });

  it('shows current semester indicator', () => {
    render(<TimeTravelNavigator isVisible={true} onClose={jest.fn()} onSemesterSelect={jest.fn()} currentSemester="current" />);
    expect(screen.getByText('Current')).toBeTruthy();
  });

  it('shows archived indicators', () => {
    render(<TimeTravelNavigator isVisible={true} onClose={jest.fn()} onSemesterSelect={jest.fn()} currentSemester="current" />);
    const archivedIndicators = screen.getAllByText('Archived');
    expect(archivedIndicators.length).toBe(2);
  });

  it('shows semester progress', () => {
    render(<TimeTravelNavigator isVisible={true} onClose={jest.fn()} onSemesterSelect={jest.fn()} currentSemester="current" />);
    expect(screen.getByText('4/6')).toBeTruthy();
    expect(screen.getByText('4/4')).toBeTruthy();
  });

  it('shows key highlights', () => {
    render(<TimeTravelNavigator isVisible={true} onClose={jest.fn()} onSemesterSelect={jest.fn()} currentSemester="current" />);
    expect(screen.getAllByText('Key Highlights').length).toBeGreaterThan(0);
    expect(screen.getByText('Advanced Mathematics - 85% complete')).toBeTruthy();
  });

  it('handles semester selection', () => {
    const mockSelect = jest.fn();
    render(<TimeTravelNavigator isVisible={true} onClose={jest.fn()} onSemesterSelect={mockSelect} currentSemester="current" />);
    
    const semesterCard = screen.getByText('Fall 2024');
    fireEvent.press(semesterCard);
    expect(mockSelect).toHaveBeenCalledWith('current');
  });

  it('shows action buttons', () => {
    render(<TimeTravelNavigator isVisible={true} onClose={jest.fn()} onSemesterSelect={jest.fn()} currentSemester="current" />);
    expect(screen.getByText('Continue Learning')).toBeTruthy();
    expect(screen.getByText('Review Semester')).toBeTruthy();
    expect(screen.getAllByText(/View Archive/).length).toBeGreaterThan(0);
  });
});
