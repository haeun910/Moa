import { describe, expect, it } from 'vitest';
import { isValidTimeRange, shiftTimeRange, timeRangeEnd, timeRangeLabel } from './timeRange';

describe('timeRange', () => {
  it('끝 시각: 끝이 있으면 그대로, 없거나 잘못되면 1시간 뒤', () => {
    expect(timeRangeEnd('09:00', '10:30')).toBe(630);
    expect(timeRangeEnd('09:00', null)).toBe(600);
    expect(timeRangeEnd('09:00', '08:00')).toBe(600);
    expect(timeRangeEnd('23:30', null)).toBe(1440);
    expect(timeRangeEnd(null, '10:00')).toBeNull();
  });

  it('끝은 시작보다 늦어야 하고, 시작 없이 끝만 있으면 안 됨', () => {
    expect(isValidTimeRange('09:00', '10:00')).toBe(true);
    expect(isValidTimeRange('09:00', '09:00')).toBe(false);
    expect(isValidTimeRange(null, '10:00')).toBe(false);
    expect(isValidTimeRange('09:00', null)).toBe(true);
  });

  it('보여줄 글자', () => {
    expect(timeRangeLabel('09:00', '10:30')).toBe('09:00~10:30');
    expect(timeRangeLabel('09:00', null)).toBe('09:00');
    expect(timeRangeLabel(null, null)).toBe('');
  });
});

describe('shiftTimeRange', () => {
  it('시작을 옮기면 끝도 같은 길이만큼 따라감', () => {
    expect(shiftTimeRange('09:00', '10:30', '14:00')).toEqual(['14:00', '15:30']);
  });
  it('끝이 없거나 잘못돼 있으면 시작만 바뀜', () => {
    expect(shiftTimeRange('09:00', '', '14:00')).toEqual(['14:00', '']);
    expect(shiftTimeRange('', '', '14:00')).toEqual(['14:00', '']);
    expect(shiftTimeRange('09:00', '08:00', '14:00')).toEqual(['14:00', '08:00']);
  });
  it('옮긴 끝이 자정을 넘으면 끝은 비움, 시작을 지우면 둘 다 비움', () => {
    expect(shiftTimeRange('09:00', '11:00', '23:00')).toEqual(['23:00', '']);
    expect(shiftTimeRange('09:00', '11:00', '')).toEqual(['', '']);
  });
});
