import { format, parseISO } from 'date-fns';
import { Check, Repeat } from 'lucide-react';
import { isMultiDay, scheduleEndDate } from '../../lib/scheduleDates';
import type { ScheduleItem } from '../../types';

// 일정 시간: "14:00 – 15:30", 시간이 없으면 "종일", 여러 날이면 기간
function scheduleTimeLabel(s: ScheduleItem, dayKey: string): string {
  if (isMultiDay(s)) {
    const range = `${format(parseISO(s.date), 'M/d')} ~ ${format(parseISO(scheduleEndDate(s)), 'M/d')}`;
    return s.startTime && s.date === dayKey ? `${range} · ${s.startTime} 시작` : range;
  }
  if (!s.startTime) return '종일';
  return s.endTime && s.endTime > s.startTime ? `${s.startTime} – ${s.endTime}` : s.startTime;
}

// 폰 화면의 일정 한 줄: 파란 띠 + 제목 + 시간, 오른쪽 동그라미로 완료 체크
export default function MobileScheduleRow({ schedule, dayKey, dim, onOpen, onToggle }: {
  schedule: ScheduleItem;
  dayKey: string;
  dim?: boolean; // 이미 지난 일정은 흐리게
  onOpen: () => void;
  onToggle: () => void;
}) {
  return (
    <li className={`m-row ${dim ? 'opacity-55' : ''}`}>
      <span className="flex-shrink-0 w-1 self-stretch my-2.5 rounded-full bg-blue-500" aria-hidden />
      <button type="button" onClick={onOpen} className="flex-1 min-w-0 min-h-[52px] py-2 flex flex-col justify-center text-left">
        <span className={`text-base font-semibold truncate ${schedule.completed ? 'line-through text-gray-500 dark:text-gray-400' : 'text-gray-900 dark:text-gray-100'}`}>{schedule.title}</span>
        <span className="flex items-center gap-1.5 text-13px font-semibold text-blue-500 dark:text-blue-400 tabular-nums">
          {scheduleTimeLabel(schedule, dayKey)}
          {schedule.seriesId && <Repeat size={12} aria-label="반복 일정" />}
        </span>
      </button>
      <button type="button" onClick={onToggle} aria-pressed={schedule.completed} aria-label={schedule.completed ? '일정 완료 취소' : '일정 완료'}
        className="flex-shrink-0 w-11 h-11 -mr-2.5 flex items-center justify-center">
        <span className={`w-6 h-6 rounded-full border-2 flex items-center justify-center ${schedule.completed ? 'bg-blue-500 border-blue-500 text-white' : 'border-blue-300 dark:border-blue-700'}`}>
          {schedule.completed && <Check size={14} strokeWidth={3.2} />}
        </span>
      </button>
    </li>
  );
}
