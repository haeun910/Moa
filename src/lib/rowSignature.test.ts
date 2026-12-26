import { beforeEach, describe, expect, it } from 'vitest';
import { forgetRows, isKnownRow, rememberRows, rowSignature } from './rowSignature';

const todo = { id: 'a', user_id: 'u', title: '할 일', completed: false, date: '2026-12-24', sort_order: 3, notified_at: null, remind_at: null, created_at: '2026-12-01T00:00:00+00:00' };

beforeEach(() => forgetRows());

describe('rowSignature', () => {
  it('알림 보냄 표시만 바뀌면 같은 줄, 보이는 내용이나 순서가 바뀌면 다른 줄', () => {
    const base = rowSignature(todo);
    expect(rowSignature({ ...todo, notified_at: '2026-12-24T00:00:00+00:00', remind_at: '2026-12-24T00:00:00+00:00' })).toBe(base);
    expect(rowSignature({ ...todo, completed: true })).not.toBe(base);
    expect(rowSignature({ ...todo, sort_order: 4 })).not.toBe(base);
    expect(rowSignature({ ...todo, title: '할 일 ' })).not.toBe(base);
  });

  it('칸 순서나 시각 표기가 달라도 같은 값이면 같은 줄', () => {
    const base = rowSignature(todo);
    const { id, ...rest } = todo;
    expect(rowSignature({ ...rest, id })).toBe(base);
    expect(rowSignature({ ...todo, created_at: '2026-12-01 00:00:00+00' })).toBe(base);
    expect(rowSignature({ ...todo, created_at: '2026-12-01T09:00:00+09:00' })).toBe(base);
    expect(rowSignature({ ...todo, created_at: '2026-12-01T00:00:01+00:00' })).not.toBe(base);
    // 날짜(시각 아님)는 글자 그대로
    expect(rowSignature({ ...todo, date: '2026-12-25' })).not.toBe(base);
  });

  it('칸이 빠진 줄(너무 커서 잘려 온 알림)은 같은 줄로 보지 않음', () => {
    const { title: _title, ...cut } = todo;
    expect(rowSignature(cut)).not.toBe(rowSignature(todo));
  });
});

describe('기억해 둔 줄과 비교', () => {
  it('받은 적 있는 줄만, 그 표 안에서만 같다고 봄', () => {
    rememberRows('todos', [todo]);
    expect(isKnownRow('todos', { ...todo, notified_at: 'x' })).toBe(true);
    expect(isKnownRow('todos', { ...todo, completed: true })).toBe(false);
    expect(isKnownRow('schedules', todo)).toBe(false);
    expect(isKnownRow('todos', { ...todo, id: 'b' })).toBe(false);
  });

  it('통째로 다시 받으면 예전 줄은 잊고, 덧붙이면 남김', () => {
    rememberRows('todos', [todo]);
    rememberRows('todos', [{ ...todo, id: 'b' }], false);
    expect(isKnownRow('todos', todo)).toBe(true);
    rememberRows('todos', [{ ...todo, id: 'b' }]);
    expect(isKnownRow('todos', todo)).toBe(false);
    expect(isKnownRow('todos', { ...todo, id: 'b' })).toBe(true);
  });
});
