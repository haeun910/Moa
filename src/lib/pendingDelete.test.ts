import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cancelDelete, flushPendingDeletes, leftoverDeleteWait, scheduleDelete, setPendingDeleteOwner, settleLeftoverDelete, takeLeftoverDeletes } from './pendingDelete';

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
      expect(takeLeftoverDeletes()).toEqual([]); // 지우는 중인 것은 또 꺼내지 않음
      settleLeftoverDelete(left[0], false); // 다시 실패하면 다음에 또 시도
      const again = takeLeftoverDeletes();
      expect(again).toHaveLength(1);
      settleLeftoverDelete(again[0], true);
      expect(localStorage.getItem('moa-pending-deletes')).toBeNull();
    });

    it('꺼낸 삭제는 끝난 것이 확인될 때까지 적어 둔 채로 둠 (지우는 도중에 창이 닫혀도 다음에 다시 시도)', () => {
      const now = Date.now();
      localStorage.setItem('moa-pending-deletes', JSON.stringify([
        { kind: 'todo', id: 'first', at: now - 60_000, tab: 'other' },
        { kind: 'dday', id: 'second', at: now - 60_000, tab: 'other' },
      ]));
      const stored = () => JSON.parse(localStorage.getItem('moa-pending-deletes') ?? '[]').map((e: { id: string }) => e.id);
      const [first, second] = takeLeftoverDeletes(now);
      expect(stored()).toEqual(['first', 'second']); // 아직 아무것도 끝나지 않음
      settleLeftoverDelete(first, true);
      expect(stored()).toEqual(['second']); // 여기서 창이 닫혀도 두 번째는 남아 있음
      settleLeftoverDelete(second, true);
      expect(stored()).toEqual([]);
    });

    it('다른 창이 방금 적은 것은 건드리지 않고(되돌리기를 기다리는 중일 수 있음), 오래된 것만 꺼냄', () => {
      const now = Date.now();
      localStorage.setItem('moa-pending-deletes', JSON.stringify([
        { kind: 'todo', id: 'fresh', at: now - 1000, tab: 'other' },
        { kind: 'schedule', id: 'old', at: now - 60_000, tab: 'other' },
        { kind: 'weird', id: 'x', at: now - 60_000 },
      ]));
      const due = takeLeftoverDeletes(now);
      expect(due.map(e => e.id)).toEqual(['old']);
      settleLeftoverDelete(due[0], true);
      expect(JSON.parse(localStorage.getItem('moa-pending-deletes') ?? '[]').map((e: { id: string }) => e.id)).toEqual(['fresh']);
    });

    it('다른 창이 방금 적은 것은 꺼낼 수 있게 될 때까지 남은 시간을 알려 줌 (그 뒤에는 꺼내짐)', () => {
      const now = Date.now();
      localStorage.setItem('moa-pending-deletes', JSON.stringify([{ kind: 'todo', id: 'fresh', at: now - 4000, tab: 'other' }]));
      expect(takeLeftoverDeletes(now)).toEqual([]);
      expect(leftoverDeleteWait(now)).toBe(11_000);
      expect(leftoverDeleteWait(now + 11_000)).toBeNull();
      const due = takeLeftoverDeletes(now + 11_000);
      expect(due.map(e => e.id)).toEqual(['fresh']);
      expect(leftoverDeleteWait(now + 11_000)).toBeNull();
      settleLeftoverDelete(due[0], true);
    });

    it('적어 둔 삭제는 그것을 적은 계정으로 들어와 있을 때만 꺼냄', () => {
      setPendingDeleteOwner('user-a');
      scheduleDelete('mine', () => new Promise(() => {}), 5000, 'dday');
      flushPendingDeletes();
      expect(JSON.parse(localStorage.getItem('moa-pending-deletes') ?? '[]')[0].user).toBe('user-a');

      // 같은 창에서 다른 계정으로 들어옴: 꺼내지 않고 그대로 둠 (남은 시간도 없음)
      setPendingDeleteOwner('user-b');
      expect(takeLeftoverDeletes()).toEqual([]);
      expect(leftoverDeleteWait()).toBeNull();
      expect(JSON.parse(localStorage.getItem('moa-pending-deletes') ?? '[]')).toHaveLength(1);

      // 원래 계정이 돌아오면 마저 지움
      setPendingDeleteOwner('user-a');
      const due = takeLeftoverDeletes();
      expect(due.map(e => e.id)).toEqual(['mine']);
      settleLeftoverDelete(due[0], true);
      setPendingDeleteOwner(null);
    });

    it('한 달이 넘은 다른 계정의 기록은 치움', () => {
      const now = Date.now();
      localStorage.setItem('moa-pending-deletes', JSON.stringify([
        { kind: 'todo', id: 'ancient', at: now - 31 * 24 * 60 * 60_000, tab: 'other', user: 'someone-else' },
        { kind: 'todo', id: 'recent', at: now - 60_000, tab: 'other', user: 'someone-else' },
      ]));
      setPendingDeleteOwner('me');
      expect(takeLeftoverDeletes(now)).toEqual([]);
      expect(JSON.parse(localStorage.getItem('moa-pending-deletes') ?? '[]').map((e: { id: string }) => e.id)).toEqual(['recent']);
      setPendingDeleteOwner(null);
    });
  });
});
