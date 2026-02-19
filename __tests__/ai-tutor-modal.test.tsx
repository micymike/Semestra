import { AITutorModal } from '@/components/ai/ai-tutor-modal';
import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

describe('AITutorModal', () => {
  it('renders when visible', () => {
    render(<AITutorModal isVisible={true} onClose={jest.fn()} unitName="Test Unit" />);
    expect(screen.getByText('Semestra AI Tutor')).toBeTruthy();
  });

  it('does not render when hidden', () => {
    render(<AITutorModal isVisible={false} onClose={jest.fn()} unitName="Test Unit" />);
    expect(screen.queryByText('Semestra AI Tutor')).toBeFalsy();
  });

  it('handles chat input', () => {
    render(<AITutorModal isVisible={true} onClose={jest.fn()} unitName="Test Unit" />);
    const input = screen.getByPlaceholderText('Ask your AI tutor about this unit...');
    fireEvent.changeText(input, 'Test message');
    expect(input.props.value).toBe('Test message');
  });

  it('generates reading list', () => {
    render(<AITutorModal isVisible={true} onClose={jest.fn()} unitName="Test Unit" />);
    const button = screen.getByText('Generate Weekly Reading List');
    fireEvent.press(button);
    expect(screen.getByText('AI is generating your personalized reading list...')).toBeTruthy();
  });

  it('toggles reading completion', () => {
    render(<AITutorModal isVisible={true} onClose={jest.fn()} unitName="Test Unit" />);
    // After generation, test checkbox functionality
    jest.advanceTimersByTime(2000);
    const checkboxes = screen.getAllByTestId('reading-checkbox');
    fireEvent.press(checkboxes[0]);
  });
});
