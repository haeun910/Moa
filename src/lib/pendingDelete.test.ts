import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cancelDelete, flushPendingDeletes, restoreLeftoverDelete, scheduleDelete, takeLeftoverDeletes } from './pendingDelete';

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

  describe('앱이 닫혀 끝내지 못한 삭제', () => {
    function fakeStorage(): Storage {
      const data = new Map<string, string>();
      return {
        getItem: k => data.get(k) ?? null,
        setItem: (k, v) => { data.set(k, v); },
        removeItem: k => { data.delete(k); },
        clear: () => data.clear(),
        key: () => null,
        get length() { return data.size; },
      };
    }
    beforeEach(() => {
      vi.stubGlobal('localStorage', fakeStorage());
      vi.stubGlobal('sessionStorage', fakeStorage());
    });
    afterEach(() => { vi.unstubAllGlobals(); });

    it('삭제가 끝난 것이 확인되면 적어 둔 것을 지움', async () => {
      scheduleDelete('a', () => Promise.resolve(), 5000, 'todo');
      expect(JSON.parse(localStorage.getItem('moa-pending-deletes') ?? '[]')).toHaveLength(1);
      vi.advanceTimersByTime(5000);
      await vi.runAllTicks();
      await Promise.resolve();
      expect(localStorage.getItem('moa-pending-deletes')).toBeNull();
    });

    it('되돌리면 적어 둔 것도 지움', () => {
      scheduleDelete('a', () => Promise.resolve(), 5000, 'dday');
      cancelDelete('a');
      expect(localStorage.getItem('moa-pending-deletes')).toBeNull();
    });

    it('끝나지 못한 삭제는 남아 있다가, 같은 창을 다시 열면 바로 꺼내짐', () => {
      // 삭제 요청이 끝나지 않은 채(창이 닫힘) 남은 경우
      scheduleDelete('a', () => new Promise(() => {}), 5000, 'goal');
      flushPendingDeletes();
      const left = takeLeftoverDeletes();
      expect(left.map(e => [e.kind, e.id])).toEqual([['goal', 'a']]);
      expect(takeLeftoverDeletes()).toEqual([]); // 한 번 꺼내면 비워짐
      restoreLeftoverDelete(left[0]); // 다시 실패하면 되돌려 놓고 다음에 또 시도
      expect(takeLeftoverDeletes()).toHaveLength(1);
    });

    it('다른 창이 방금 적은 것은 건드리지 않고(되돌리기를 기다리는 중일 수 있음), 오래된 것만 꺼냄', () => {
      const now = Date.now();
      localStorage.setItem('moa-pending-deletes', JSON.stringify([
        { kind: 'todo', id: 'fresh', at: now - 1000, tab: 'other' },
        { kind: 'schedule', id: 'old', at: now - 60_000, tab: 'other' },
        { kind: 'weird', id: 'x', at: now - 60_000 },
      ]));
      expect(takeLeftoverDeletes(now).map(e => e.id)).toEqual(['old']);
      expect(JSON.parse(localStorage.getItem('moa-pending-deletes') ?? '[]').map((e: { id: string }) => e.id)).toEqual(['fresh']);
    });
  });
});
