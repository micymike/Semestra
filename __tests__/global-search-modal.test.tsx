import { GlobalSearchModal } from '@/components/search/global-search-modal';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

describe('GlobalSearchModal', () => {
  it('renders when visible', () => {
    render(<GlobalSearchModal isVisible={true} onClose={jest.fn()} />);
    expect(screen.getByText('Global Search & Archive')).toBeTruthy();
  });

  it('does not render when hidden', () => {
    render(<GlobalSearchModal isVisible={false} onClose={jest.fn()} />);
    expect(screen.queryByText('Global Search & Archive')).toBeFalsy();
  });

  it('handles search input', () => {
    render(<GlobalSearchModal isVisible={true} onClose={jest.fn()} />);
    const input = screen.getByPlaceholderText('Search across all semesters...');
    fireEvent.changeText(input, 'test query');
    expect(input.props.value).toBe('test query');
  });

  it('shows semester filters', () => {
    render(<GlobalSearchModal isVisible={true} onClose={jest.fn()} />);
    expect(screen.getByText('All Time')).toBeTruthy();
    expect(screen.getByText('Fall 2024')).toBeTruthy();
    expect(screen.getByText(/Spring 2024/)).toBeTruthy();
  });

  it('shows content type filters', () => {
    render(<GlobalSearchModal isVisible={true} onClose={jest.fn()} />);
    expect(screen.getByText('All Types')).toBeTruthy();
    expect(screen.getByText('Bulletins')).toBeTruthy();
    expect(screen.getByText('Resources')).toBeTruthy();
  });

  it('performs search', () => {
    render(<GlobalSearchModal isVisible={true} onClose={jest.fn()} />);
    const input = screen.getByPlaceholderText('Search across all semesters...');
    fireEvent.changeText(input, 'test');
    const searchButton = screen.getByText('Search');
    fireEvent.press(searchButton);
    expect(screen.getByText('Searching across semesters...')).toBeTruthy();
  });

  it('shows archived indicators on archived search results', async () => {
    jest.useFakeTimers();
    render(<GlobalSearchModal isVisible={true} onClose={jest.fn()} />);
    fireEvent.press(screen.getByText('All Time'));
    fireEvent.changeText(screen.getByPlaceholderText('Search across all semesters...'), 'Linear');
    fireEvent.press(screen.getByText('Search'));
    await act(async () => { jest.advanceTimersByTime(1500); });
    expect(screen.getByText('Archived')).toBeTruthy();
    jest.useRealTimers();
  });

  it('shows relevance indicators after a search', async () => {
    jest.useFakeTimers();
    render(<GlobalSearchModal isVisible={true} onClose={jest.fn()} />);
    fireEvent.press(screen.getByText('All Time'));
    fireEvent.changeText(screen.getByPlaceholderText('Search across all semesters...'), 'Linear');
    fireEvent.press(screen.getByText('Search'));
    await act(async () => { jest.advanceTimersByTime(1500); });
    expect(screen.getByText(/% match/)).toBeTruthy();
    jest.useRealTimers();
  });
});
