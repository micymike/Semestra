import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

jest.mock('@/contexts/auth-context', () => ({ useAuth: jest.fn() }));
jest.mock('expo-router', () => ({ Stack: { Screen: () => null }, router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true } }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock('@/lib/wrap-file-delivery', () => ({ deliverWrapFile: jest.fn(), downloadWrapFile: jest.fn() }));
jest.mock('@react-navigation/native', () => ({ useIsFocused: () => true }));
jest.mock('@/lib/wrap-service', () => ({ WRAP_2026_ENABLED: true, loadWrap: jest.fn(), fetchWrapImage: jest.fn(), pngDataUri: () => 'data:image/png;base64,test', forgetWrap: jest.fn() }));

import Wrap2026Screen from '@/app/wrap/2026';
import { WrapEntry } from '@/components/study-hub/wrap-entry';
import { useAuth } from '@/contexts/auth-context';
import { loadWrap, fetchWrapImage, forgetWrap } from '@/lib/wrap-service';
import { deliverWrapFile, downloadWrapFile } from '@/lib/wrap-file-delivery';
import { router } from 'expo-router';

const snapshot = {
  variant: 'mini', id: '1', generatedAt: '2026-12-05T09:00:00Z',
  period: { end: '2026-12-05T09:00:00Z', preview: true }, unavailableSources: [],
  cards: [{ id: 'opening', eyebrow: 'YOUR YEAR SO FAR', headline: 'Your year of showing up.', body: 'Your story.', accent: 'teal' }, { id: 'notes', eyebrow: 'YOUR NOTES', headline: 'You made room for ideas.', body: 'Notes saved.', value: '2', accent: 'amber' }, { id: 'next', eyebrow: 'NEXT', headline: 'Momentum. Not pressure.', body: 'Your choice.', accent: 'teal' }],
};
beforeEach(() => { jest.clearAllMocks(); (useAuth as jest.Mock).mockReturnValue({ user: { id: 'owner' } }); (loadWrap as jest.Mock).mockResolvedValue({ snapshot, offline: false }); (fetchWrapImage as jest.Mock).mockResolvedValue(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])); });

describe('Wrap screen', () => {
  it('opens from the Study Hub entry', () => {
    const screen = render(<WrapEntry />);
    fireEvent.press(screen.getByTestId('wrap-2026-entry'));
    expect(router.push).toHaveBeenCalledWith('/wrap/2026');
  });
  it('requires sign-in without requesting private data', () => {
    (useAuth as jest.Mock).mockReturnValue({ user: null });
    const screen = render(<Wrap2026Screen />);
    expect(screen.getByText('Your story is personal.')).toBeTruthy(); expect(loadWrap).not.toHaveBeenCalled();
  });
  it('lets a user advance, revisit, and replay their story', async () => {
    const screen = render(<Wrap2026Screen />);
    await waitFor(() => screen.getByText('Your year of showing up.'));
    fireEvent.press(screen.getByText('Next page →'));
    expect(screen.getByText('You made room for ideas.')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Previous card'));
    expect(screen.getByText('Your year of showing up.')).toBeTruthy();
    fireEvent.press(screen.getByText('Next page →')); fireEvent.press(screen.getByText('Next page →'));
    fireEvent.press(screen.getByText('Replay my Wrap'));
    expect(screen.getByText('Your year of showing up.')).toBeTruthy();
  });
  it('shows a simple retry state when preparation fails', async () => {
    (loadWrap as jest.Mock).mockRejectedValue(new Error('Please try again shortly.'));
    const screen = render(<Wrap2026Screen />);
    await waitFor(() => screen.getByText('Please try again shortly.'));
    expect(screen.getByText('Try again')).toBeTruthy();
  });
  it('requires an exact image preview before exporting', async () => {
    const screen = render(<Wrap2026Screen />);
    await waitFor(() => screen.getByText('Your year of showing up.'));
    fireEvent.press(screen.getByText('Share preview ↗'));
    await waitFor(() => screen.getByLabelText('Semestra Wrap share image, showing only your signature and recorded totals'));
    expect(deliverWrapFile).not.toHaveBeenCalled();
    fireEvent.press(screen.getByText('Share image ↗'));
    await waitFor(() => expect(deliverWrapFile).toHaveBeenCalledWith(expect.objectContaining({ kind: 'bytes', mimeType: 'image/png' })));
  });
  it('keeps the main story usable if image preparation fails', async () => {
    (fetchWrapImage as jest.Mock).mockRejectedValue(new Error('provider secret'));
    const screen = render(<Wrap2026Screen />);
    await waitFor(() => screen.getByText('Your year of showing up.'));
    fireEvent.press(screen.getByText('Share preview ↗'));
    await waitFor(() => screen.getByText('We couldn’t prepare the image. Your Wrap is still here—try again shortly.'));
    expect(screen.queryByText('provider secret')).toBeNull();
    fireEvent.press(screen.getByText('Keep it private'));
    expect(screen.getByText('Your year of showing up.')).toBeTruthy();
  });
  it('allows declining sharing without exporting anything', async () => {
    const screen = render(<Wrap2026Screen />);
    await waitFor(() => screen.getByText('Your year of showing up.'));
    fireEvent.press(screen.getByText('Share preview ↗'));
    await waitFor(() => screen.getByText('Only share what you see.'));
    fireEvent.press(screen.getByText('Keep it private'));
    expect(deliverWrapFile).not.toHaveBeenCalled();
    expect(screen.getByText('Your year of showing up.')).toBeTruthy();
  });
  it('shows a safe fallback when native file sharing is unsupported', async () => {
    (deliverWrapFile as jest.Mock).mockRejectedValueOnce(new Error('internal filesystem path'));
    const screen = render(<Wrap2026Screen />);
    await waitFor(() => screen.getByText('Your year of showing up.'));
    fireEvent.press(screen.getByText('Share preview ↗'));
    await waitFor(() => screen.getByLabelText('Semestra Wrap share image, showing only your signature and recorded totals'));
    fireEvent.press(screen.getByText('Share image ↗'));
    await waitFor(() => screen.getByText('This device couldn’t share the image. Try again, or download it from Semestra on the web.'));
    expect(screen.queryByText('internal filesystem path')).toBeNull();
  });
  it('clears the caller’s summary without touching original study records', async () => {
    (forgetWrap as jest.Mock).mockResolvedValue(undefined);
    const screen = render(<Wrap2026Screen />);
    await waitFor(() => screen.getByText('Your year of showing up.'));
    fireEvent.press(screen.getByText('About your Wrap'));
    fireEvent.press(screen.getByText('Clear my Wrap summary'));
    await waitFor(() => screen.getByText('Your Wrap has been cleared.'));
    expect(forgetWrap).toHaveBeenCalledWith('owner');
  });
  it('does not render another account’s snapshot after account switching', async () => {
    const screen = render(<Wrap2026Screen />);
    await waitFor(() => screen.getByText('Your year of showing up.'));
    (useAuth as jest.Mock).mockReturnValue({ user: { id: 'other-owner' } });
    (loadWrap as jest.Mock).mockImplementation(() => new Promise(() => {}));
    screen.rerender(<Wrap2026Screen />);
    expect(screen.queryByText('Your year of showing up.')).toBeNull();
  });
  it('has a distinct download action that uses the previewed PNG bytes', async () => {
    const screen = render(<Wrap2026Screen />);
    await waitFor(() => screen.getByText('Your year of showing up.'));
    fireEvent.press(screen.getByText('Download image ↓'));
    await waitFor(() => screen.getByLabelText('Semestra Wrap share image, showing only your signature and recorded totals'));
    fireEvent.press(screen.getByText('Download PNG ↓'));
    await waitFor(() => expect(downloadWrapFile).toHaveBeenCalledWith(expect.objectContaining({ mimeType: 'image/png', kind: 'bytes' })));
    expect(deliverWrapFile).not.toHaveBeenCalled();
  });
  it('supports hold-to-pause and an explicit play/pause toggle', async () => {
    const screen = render(<Wrap2026Screen />);
    await waitFor(() => screen.getByText('Your year of showing up.'));
    fireEvent(screen.getByTestId('wrap-story-surface'), 'pressIn');
    expect(screen.getByText('PAUSED · YOUR PACE, YOUR STORY')).toBeTruthy();
    fireEvent(screen.getByTestId('wrap-story-surface'), 'pressOut');
    await waitFor(() => screen.getByText('TAP TO SKIP · HOLD TO PAUSE'));
    fireEvent.press(screen.getByLabelText('Pause story'));
    expect(screen.getByText('PAUSED · YOUR PACE, YOUR STORY')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Play story'));
    await waitFor(() => screen.getByText('TAP TO SKIP · HOLD TO PAUSE'));
  });
});
