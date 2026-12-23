import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns';
import { ko } from 'date-fns/locale';
import { parseMinutes } from './timebox';

// "20:00" → "오후 8:00" (폰 화면의 시간 고르기에서 씀)
export function koTime(hhmm: string | null | undefined): string {
  const min = hhmm ? parseMinutes(hhmm) : null;
  if (min === null) return '';
  const h = Math.floor(min / 60);
  return `${h < 12 ? '오전' : '오후'} ${h % 12 === 0 ? 12 : h % 12}:${String(min % 60).padStart(2, '0')}`;
}

// 날짜를 짧게: 오늘 / 내일 / 12월 25일 (금) / 2027년 1월 10일 (일)
export function shortDateLabel(date: string, today = new Date()): string {
  const d = parseISO(date);
  const diff = differenceInCalendarDays(d, today);
  if (diff === 0) return '오늘';
  if (diff === 1) return '내일';
  return format(d, d.getFullYear() === today.getFullYear() ? 'M월 d일 (EEE)' : 'yyyy년 M월 d일 (EEE)', { locale: ko });
}

export function todayKey(now = new Date()): string {
  return format(now, 'yyyy-MM-dd');
}

export function tomorrowKey(now = new Date()): string {
  return format(addDays(now, 1), 'yyyy-MM-dd');
}

// D-Day 숫자: 오늘이면 D-Day, 남았으면 D-18, 지났으면 D+3
export function ddayLabel(targetDate: string, today = new Date()): string {
  const diff = differenceInCalendarDays(parseISO(targetDate), today);
  return diff === 0 ? 'D-Day' : diff > 0 ? `D-${diff}` : `D+${-diff}`;
}
