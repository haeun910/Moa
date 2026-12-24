import { describe, expect, it } from 'vitest';
import { applySeriesUpdate, endAfterStart, endLabel, getBlockSpan, getBlockSpans, spanEndClock, spanMinutes, spanToRange } from './timebox';
import { buildRecurringDates } from './recurrence';
import type { DbTimeBlock } from './supabase';

function row(dateKey: string, startMin: number, endMin: number, extra: Partial<DbTimeBlock> = {}): DbTimeBlock {
  const r = spanToRange(dateKey, startMin, endMin);
  return {
    id: dateKey, user_id: 'u', todo_id: null, title: '운동', color: '#86A03F',
    start_at: r.startAt, end_at: r.endAt, completed: false, remind_minutes: 0,
    notified_at: '2026-10-01T00:00:00Z', created_at: '2026-10-01T00:00:00Z', series_id: 's', ...extra,
  };
}

describe('applySeriesUpdate', () => {
  it('시간을 바꾸면 각 회차의 날짜는 그대로 두고 시각만 바꾼다', () => {
    const rows = [row('2026-10-12', 7 * 60, 8 * 60), row('2026-10-19', 7 * 60, 8 * 60)];
    const next = applySeriesUpdate(rows, { startMin: 6 * 60 + 30, endMin: 7 * 60 });
    expect(next.map(r => getBlockSpan({ startAt: r.start_at, endAt: r.end_at }))).toEqual([
      { dateKey: '2026-10-12', startMin: 390, endMin: 420 },
      { dateKey: '2026-10-19', startMin: 390, endMin: 420 },
    ]);
    expect(next.every(r => r.notified_at === null)).toBe(true); // 새 시간에 다시 알림
  });

  it('제목만 바꾸면 따로 옮겨 둔 회차의 시간과 알림 상태는 그대로', () => {
    const moved = row('2026-10-19', 9 * 60, 10 * 60);
    const [next] = applySeriesUpdate([moved], { title: '헬스', color: '#4F73A8', remindMinutes: 0 });
    expect(next.title).toBe('헬스');
    expect(next.color).toBe('#4F73A8');
    expect(next.start_at).toBe(moved.start_at);
    expect(next.notified_at).toBe(moved.notified_at);
  });
});

describe('매주 고정 블록 날짜', () => {
  it('매주 월·수·금을 1년 동안 만들면 회차가 요일에만 생긴다', () => {
    const dates = buildRecurringDates('2026-10-12', { freq: 'weekly', weekdays: [1, 3, 5], until: '2027-10-12' });
    expect(dates.length).toBe(157);
    expect(dates.every(d => [1, 3, 5].includes(new Date(`${d}T00:00:00`).getDay()))).toBe(true);
  });
});

describe('자정을 넘기는 블록', () => {
  const block = (dateKey: string, startMin: number, endMin: number) => spanToRange(dateKey, startMin, endMin);

  it('같은 날 안의 블록은 범위 하나, 자정에 끝나면 1440', () => {
    expect(getBlockSpans(block('2026-12-24', 600, 660))).toEqual([{ dateKey: '2026-12-24', startMin: 600, endMin: 660 }]);
    expect(getBlockSpans(block('2026-12-24', 1380, 1440))).toEqual([{ dateKey: '2026-12-24', startMin: 1380, endMin: 1440 }]);
  });

  it('23:30 ~ 다음 날 00:30 은 시작한 날과 다음 날 두 칸으로 나뉘고, 길이는 합쳐서 1시간', () => {
    const b = block('2026-12-31', 1410, 1470);
    const head = getBlockSpan(b);
    expect(head).toEqual({ dateKey: '2026-12-31', startMin: 1410, endMin: 1440, overflowMin: 30 });
    expect(getBlockSpans(b)).toEqual([head, { dateKey: '2027-01-01', startMin: 0, endMin: 30, tail: true }]);
    expect(spanMinutes(head)).toBe(60);
    expect(spanEndClock(head)).toBe(30);
    // 다시 시각으로 바꿔도 같은 블록
    expect(spanToRange(head.dateKey, head.startMin, head.endMin + head.overflowMin!)).toEqual(b);
  });

  it('끝 시간이 시작보다 이르면 다음 날로, 같으면 정할 수 없음 (0시~0시만 하루 종일)', () => {
    expect(endAfterStart(600, 660)).toBe(660);
    expect(endAfterStart(1410, 30)).toBe(1470);
    expect(endAfterStart(1380, 0)).toBe(1440);
    expect(endAfterStart(600, 600)).toBeNull();
    expect(endAfterStart(0, 0)).toBe(1440);
    expect(endAfterStart(null, 30)).toBeNull();
    expect(endLabel(1470)).toBe('다음 날 00:30');
    expect(endLabel(1440)).toBe('24:00');
  });

  it('반복 블록의 시간을 자정 넘게 바꾸면 회차마다 다음 날로 이어짐', () => {
    const rows = [row('2026-12-21', 600, 660), row('2026-12-23', 600, 660)];
    const next = applySeriesUpdate(rows, { startMin: 1410, endMin: 1470 });
    expect(next.map(r => getBlockSpans({ startAt: r.start_at, endAt: r.end_at }).map(s => s.dateKey))).toEqual([
      ['2026-12-21', '2026-12-22'], ['2026-12-23', '2026-12-24'],
    ]);
  });
});
