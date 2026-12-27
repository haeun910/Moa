import { beforeEach, describe, expect, it, vi } from 'vitest';
import { describeWrite, expectEchoes, consumeEcho, cancelEchoes, settleWrite, onOwnDelete, __resetWriteTrackerForTest } from './writeTracker';

const BASE = 'https://x.supabase.co/rest/v1';
const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';

beforeEach(() => __resetWriteTrackerForTest());

describe('describeWrite', () => {
  it('추가는 보낸 줄의 id, id 로 고르는 수정은 그 id', () => {
    expect(describeWrite(`${BASE}/todos?select=*`, 'POST', JSON.stringify({ id: A, title: 'x' }))).toEqual({ table: 'todos', method: 'POST', ids: [A] });
    expect(describeWrite(`${BASE}/todos`, 'POST', JSON.stringify([{ id: A }, { id: B }]))).toEqual({ table: 'todos', method: 'POST', ids: [A, B] });
    expect(describeWrite(`${BASE}/todos?id=eq.${A}`, 'PATCH', '{"completed":true}')).toEqual({ table: 'todos', method: 'PATCH', ids: [A] });
    expect(describeWrite(`${BASE}/todos?id=in.(${A},${B})`, 'PATCH', '{}')?.ids).toEqual([A, B]);
    expect(describeWrite(`${BASE}/todos?id=in.(%22${A}%22,%22${B}%22)`, 'PATCH', '{}')?.ids).toEqual([A, B]);
  });

  it('어느 줄이 바뀔지 알 수 없는 요청은 id 없음', () => {
    expect(describeWrite(`${BASE}/todos?series_id=eq.${A}`, 'PATCH', '{}')?.ids).toBeNull(); // 반복 묶음 수정
    expect(describeWrite(`${BASE}/todos?on_conflict=id`, 'POST', JSON.stringify([{ id: A }]))?.ids).toBeNull(); // 있으면 건너뛰는 추가
    expect(describeWrite(`${BASE}/user_settings?on_conflict=user_id`, 'POST', '{"theme":"dark"}')?.ids).toBeNull();
    expect(describeWrite(`${BASE}/todos`, 'POST', JSON.stringify([{ id: A }, { title: 'id 없음' }]))?.ids).toBeNull();
    expect(describeWrite(`${BASE}/todos?id=eq.${A}`, 'DELETE', null)).toEqual({ table: 'todos', method: 'DELETE', ids: null });
  });

  it('내 데이터 표의 변경이 아니면 null', () => {
    expect(describeWrite(`${BASE}/rpc/reorder_items`, 'POST', '{}')).toBeNull();
    expect(describeWrite(`${BASE}/todos?select=*`, 'GET', null)).toBeNull();
    expect(describeWrite('not a url', 'POST', '{}')).toBeNull();
  });
});

describe('되돌아온 알림 세기', () => {
  const patch = describeWrite(`${BASE}/todos?id=eq.${A}`, 'PATCH', '{}')!;

  it('보낸 만큼만 내 것으로 보고, 더 오면 다른 기기의 변경', () => {
    expectEchoes(patch, 1000);
    expectEchoes(patch, 1100);
    expect(consumeEcho('todos', A, 1200)).toBe(true);
    expect(consumeEcho('todos', A, 1300)).toBe(true);
    expect(consumeEcho('todos', A, 1400)).toBe(false);
    expect(consumeEcho('todos', B, 1400)).toBe(false);
    expect(consumeEcho('notes', A, 1400)).toBe(false);
  });

  it('요청이 실패하면 세지 않고, 5초가 지나면 잊음', () => {
    expectEchoes(patch, 1000);
    settleWrite(patch, false);
    expect(consumeEcho('todos', A, 1100)).toBe(false);
    expectEchoes(patch, 2000);
    expect(consumeEcho('todos', A, 7001)).toBe(false);
    expectEchoes(patch, 8000);
    cancelEchoes(patch);
    expect(consumeEcho('todos', A, 8100)).toBe(false);
  });

  it('id 를 모르는 요청과 삭제는 세지 않음', () => {
    expectEchoes(describeWrite(`${BASE}/todos?series_id=eq.${A}`, 'PATCH', '{}')!, 1000);
    expectEchoes(describeWrite(`${BASE}/todos?id=eq.${A}`, 'DELETE', null)!, 1000);
    expect(consumeEcho('todos', A, 1100)).toBe(false);
  });
});

describe('삭제 알리기', () => {
  it('삭제가 성공했을 때만 그 표 이름을 알림', () => {
    const seen = vi.fn();
    const off = onOwnDelete(seen);
    const del = describeWrite(`${BASE}/categories?id=eq.${A}`, 'DELETE', null)!;
    settleWrite(del, false);
    expect(seen).not.toHaveBeenCalled();
    settleWrite(del, true);
    settleWrite(describeWrite(`${BASE}/todos?id=eq.${A}`, 'PATCH', '{}')!, true);
    expect(seen.mock.calls).toEqual([['categories']]);
    off();
    settleWrite(del, true);
    expect(seen).toHaveBeenCalledTimes(1);
  });
});
