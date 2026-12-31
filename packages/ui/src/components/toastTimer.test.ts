import { expect, it, vi } from 'vitest';

import { toastTimer } from './toastTimer';

it('preserves unread time through repeated pauses and cancels on cleanup', () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  try {
    const dismiss = vi.fn();
    const pause = toastTimer(3000, dismiss);
    pause(false);
    vi.advanceTimersByTime(1800);
    pause(true);
    vi.advanceTimersByTime(5000);
    pause(true);
    pause(false);
    vi.advanceTimersByTime(1199);
    expect(dismiss).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(dismiss).toHaveBeenCalledTimes(1);
    const cancel = toastTimer(1000, dismiss);
    cancel(false);
    cancel(true);
    vi.advanceTimersByTime(1000);
    expect(dismiss).toHaveBeenCalledTimes(1);
  } finally {
    vi.useRealTimers();
  }
});
