import { format, parseISO } from 'date-fns';
import { ko } from 'date-fns/locale';
import { Clock10, Plus } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { progressOf } from '../../lib/homeStats';
import { usePendingDeleteIds } from '../../lib/pendingDelete';
import { openQuickAdd } from '../../lib/quickAddStore';
import { ddayLabel, todayKey } from '../../lib/timeLabel';
import type { DDay, ScheduleItem, Todo } from '../../types';
import MobileScheduleRow from './MobileScheduleRow';
import MobileSheet from './MobileSheet';
import MobileTodoList from './MobileTodoList';

// 폰·태블릿 달력에서 날짜를 누르면 올라오는 시트: 그날의 D-Day·일정·할 일을 보고 바로 추가
export default function MobileDaySheet({ date, todos, schedules, ddays, holiday, onEditTodo, onOpenSchedule, onOpenDday, onTimetable, onClose }: {
  date: string;
  todos: Todo[]; // 그날 할 일 (목록 표시 설정이 적용된 것)
  schedules: ScheduleItem[];
  ddays: DDay[];
  holiday: string | null;
  onEditTodo: (todo: Todo) => void;
  onOpenSchedule: (schedule: ScheduleItem) => void;
  onOpenDday: (dday: DDay) => void;
  onTimetable: () => void;
  onClose: () => void;
}) {
  const { toggleSchedule } = useApp();
  const hiddenIds = usePendingDeleteIds();
  const visible = todos.filter(t => !hiddenIds.has(t.id));
  const progress = progressOf(visible);
  const day = parseISO(date);
  const isToday = date === todayKey();
  const dateLabel = format(day, 'M월 d일', { locale: ko });
  const empty = visible.length === 0 && schedules.length === 0 && ddays.length === 0;
  const sorted = [...schedules].sort((a, b) => Number(a.completed) - Number(b.completed) || (a.startTime ?? '').localeCompare(b.startTime ?? ''));

  return (
    <MobileSheet label={`${dateLabel} 할 일과 일정`} onClose={onClose} layer="z-[56]" height="h-[72dvh]"
      footer={
        <div className="flex items-center gap-2.5 px-4 pt-2.5 border-t border-gray-100 dark:border-gray-800">
          <button type="button" onClick={() => openQuickAdd({ date })}
            className="flex-1 min-w-0 min-h-[48px] px-4 rounded-2xl bg-gray-100 dark:bg-gray-800 text-base text-left text-gray-400 dark:text-gray-500 truncate">
            {dateLabel}에 추가
          </button>
          <button type="button" onClick={() => openQuickAdd({ date })} aria-label={`${dateLabel}에 추가`}
            className="flex-shrink-0 w-12 h-12 rounded-2xl bg-leaf-600 active:bg-leaf-700 text-white flex items-center justify-center">
            <Plus size={24} strokeWidth={2.4} />
          </button>
        </div>
      }>
      <div className="flex items-center justify-between gap-3 pl-5 pr-3 pt-1 pb-1.5">
        <div className="min-w-0">
          <p className="text-13px text-gray-500 dark:text-gray-400">
            {format(day, 'EEEE', { locale: ko })}
            {holiday && <span className="ml-1.5 font-semibold text-red-600 dark:text-red-400">{holiday}</span>}
            {isToday && <span className="ml-1.5 font-semibold text-leaf-600 dark:text-leaf-400">오늘</span>}
          </p>
          <h2 className="text-22px leading-tight font-extrabold tracking-[-0.02em] text-gray-900 dark:text-white tabular-nums">{dateLabel}</h2>
        </div>
        <div className="flex-shrink-0 flex items-center">
          {progress.total > 0 && <p className="text-13px text-gray-500 dark:text-gray-400 tabular-nums">{progress.done}/{progress.total} 완료</p>}
          <button type="button" onClick={onTimetable} aria-label="시간표로 보기" className="m-icon-btn"><Clock10 size={20} /></button>
        </div>
      </div>

      {empty ? (
        <div className="px-5 pt-12 text-center">
          <p className="text-base font-bold text-gray-900 dark:text-white">이 날은 비어 있어요</p>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">아래 칸을 눌러 할 일이나 일정을 추가해 보세요</p>
        </div>
      ) : (
        <>
          {ddays.length > 0 && (
            <ul aria-label="D-Day">
              {ddays.map(d => (
                <li key={d.id}>
                  <button type="button" onClick={() => onOpenDday(d)} className="m-row w-full text-left">
                    <span className="flex-shrink-0 w-1 self-stretch my-2.5 rounded-full bg-leaf-500" aria-hidden />
                    <span className="flex-1 min-w-0 truncate text-base font-semibold text-gray-900 dark:text-gray-100">{d.title}</span>
                    <span className="flex-shrink-0 text-13px font-extrabold text-leaf-700 dark:text-leaf-300 tabular-nums">{ddayLabel(d.targetDate)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {sorted.length > 0 && (
            <ul aria-label="일정">
              {sorted.map(s => <MobileScheduleRow key={s.id} schedule={s} dayKey={date} dim={s.completed} onOpen={() => onOpenSchedule(s)} onToggle={() => { void toggleSchedule(s.id); }} />)}
            </ul>
          )}
          <MobileTodoList todos={visible} listDate={date} onEdit={onEditTodo} />
        </>
      )}
    </MobileSheet>
  );
}
