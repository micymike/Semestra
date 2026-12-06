import { act, renderHook } from '@testing-library/react-native';
import { useWrapPlayer, WRAP_PAGE_MS } from '@/lib/use-wrap-player';

beforeEach(() => jest.useFakeTimers().setSystemTime(new Date('2026-12-06T00:00:00Z')));
afterEach(() => jest.useRealTimers());
it('auto-advances status pages and stops at the final page', () => {
  const { result } = renderHook(() => useWrapPlayer(3, 'story', false));
  act(() => jest.advanceTimersByTime(WRAP_PAGE_MS + 80));
  expect(result.current.index).toBe(1);
  act(() => jest.advanceTimersByTime(WRAP_PAGE_MS + 80));
  expect(result.current.index).toBe(2);
  act(() => jest.advanceTimersByTime(30000));
  expect(result.current.index).toBe(2);
});
it('holds progress while paused, then resumes the remaining time', () => {
  const { result, rerender } = renderHook(({ paused }) => useWrapPlayer(3, 'story', paused), { initialProps: { paused: false } });
  act(() => jest.advanceTimersByTime(4000));
  const saved = result.current.progress;
  rerender({ paused: true });
  act(() => jest.advanceTimersByTime(30000));
  expect(result.current.progress).toBe(saved); expect(result.current.index).toBe(0);
  rerender({ paused: false });
  act(() => jest.advanceTimersByTime(WRAP_PAGE_MS - 4000 + 80));
  expect(result.current.index).toBe(1);
});
it('resets the clock on manual skip, replay, and account/story changes', () => {
  const { result, rerender } = renderHook(({ key }) => useWrapPlayer(4, key, false), { initialProps: { key: 'owner:a' } });
  act(() => jest.advanceTimersByTime(3000));
  act(() => result.current.next()); expect(result.current.progress).toBe(0);
  act(() => result.current.previous()); expect(result.current.index).toBe(0);
  act(() => result.current.goTo(3));
  act(() => result.current.replay()); expect(result.current.index).toBe(0);
  act(() => result.current.goTo(2));
  rerender({ key: 'other-owner:b' }); expect(result.current.index).toBe(0); expect(result.current.progress).toBe(0);
});
it('does not advance absent stories or leave timers behind after unmount', () => {
  const empty = renderHook(() => useWrapPlayer(0, '', false));
  act(() => jest.advanceTimersByTime(30000)); expect(empty.result.current.index).toBe(0); empty.unmount();
  const player = renderHook(() => useWrapPlayer(3, 'story', false)); player.unmount();
  expect(jest.getTimerCount()).toBe(0);
});
