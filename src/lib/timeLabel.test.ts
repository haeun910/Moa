import { describe, expect, it } from 'vitest';
import { ddayLabel, koTime, shortDateLabel } from './timeLabel';

const today = new Date(2026, 11, 23, 15, 0); // 2026-12-23 (수)

describe('timeLabel', () => {
  it('시간을 오전·오후로', () => {
    expect(koTime('00:00')).toBe('오전 12:00');
    expect(koTime('09:05')).toBe('오전 9:05');
    expect(koTime('12:00')).toBe('오후 12:00');
    expect(koTime('20:00')).toBe('오후 8:00');
    expect(koTime('')).toBe('');
    expect(koTime(null)).toBe('');
  });

  it('날짜를 짧게: 오늘, 내일, 그 밖에는 날짜와 요일 (해가 다르면 연도까지)', () => {
    expect(shortDateLabel('2026-12-23', today)).toBe('오늘');
    expect(shortDateLabel('2026-12-24', today)).toBe('내일');
    expect(shortDateLabel('2026-12-25', today)).toBe('12월 25일 (금)');
    expect(shortDateLabel('2026-12-22', today)).toBe('12월 22일 (화)');
    expect(shortDateLabel('2027-01-10', today)).toBe('2027년 1월 10일 (일)');
  });

  it('D-Day 숫자', () => {
    expect(ddayLabel('2026-12-23', today)).toBe('D-Day');
    expect(ddayLabel('2027-01-10', today)).toBe('D-18');
    expect(ddayLabel('2026-12-20', today)).toBe('D+3');
  });
});
