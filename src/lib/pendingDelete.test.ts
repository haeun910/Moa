import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cancelDelete, flushPendingDeletes, scheduleDelete } from './pendingDelete';

describe('pendingDelete (되돌릴 수 있는 삭제)', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { flushPendingDeletes(); vi.useRealTimers(); });

  it('기다린 뒤에 실제로 지움', () => {
    const run = vi.fn();
    scheduleDelete('a', run, 5000);
    vi.advanceTimersByTime(4999);
    expect(run).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('되돌리면 지우지 않고, 이미 지워졌으면 되돌릴 수 없음', () => {
    const run = vi.fn();
    scheduleDelete('a', run, 5000);
    expect(cancelDelete('a')).toBe(true);
    vi.advanceTimersByTime(10000);
    expect(run).not.toHaveBeenCalled();
    expect(cancelDelete('a')).toBe(false);
  });

  it('같은 항목을 두 번 예약해도 한 번만 지움', () => {
    const first = vi.fn();
    const second = vi.fn();
    scheduleDelete('a', first, 5000);
    scheduleDelete('a', second, 5000);
    vi.advanceTimersByTime(5000);
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
  });

  it('앱을 떠날 때는 기다리지 않고 모두 지움', () => {
    const a = vi.fn();
    const b = vi.fn();
    scheduleDelete('a', a, 5000);
    scheduleDelete('b', b, 5000);
    flushPendingDeletes();
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(10000);
    expect(a).toHaveBeenCalledTimes(1);
  });
});
