import { useState } from 'react';
import { addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameMonth, parseISO, startOfMonth, startOfWeek, subMonths } from 'date-fns';
import { ChevronLeft, ChevronRight } from 'lucide-react';

const DAY_LABELS = ['일', '월', '화', '수', '목', '금', '토'];

// 시트 안에 펼쳐 두는 작은 월 달력 (날짜 하나 고르기). min을 주면 그보다 앞 날짜는 못 고름
export default function MiniMonthPicker({ value, onChange, min }: {
  value: string; // YYYY-MM-DD ('' = 아직 안 고름)
  onChange: (date: string) => void;
  min?: string;
}) {
  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const [month, setMonth] = useState(() => startOfMonth(value ? parseISO(value) : new Date()));
  const days = eachDayOfInterval({ start: startOfWeek(startOfMonth(month)), end: endOfWeek(endOfMonth(month)) });

  return (
    <div>
      <div className="flex items-center justify-between pl-5 pr-3">
        <p className="text-base font-bold text-gray-900 dark:text-white tabular-nums">{format(month, 'yyyy년 M월')}</p>
        <div className="flex">
          <button type="button" onClick={() => setMonth(m => subMonths(m, 1))} aria-label="이전 달" className="m-icon-btn"><ChevronLeft size={20} /></button>
          <button type="button" onClick={() => setMonth(m => addMonths(m, 1))} aria-label="다음 달" className="m-icon-btn"><ChevronRight size={20} /></button>
        </div>
      </div>
      <div className="grid grid-cols-7 px-3 text-center text-xs font-semibold text-gray-500 dark:text-gray-400" aria-hidden>
        {DAY_LABELS.map((d, i) => (
          <span key={d} className={`py-1 ${i === 0 ? 'text-red-500 dark:text-red-400' : i === 6 ? 'text-blue-500 dark:text-blue-400' : ''}`}>{d}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 px-3" role="grid" aria-label={format(month, 'yyyy년 M월')}>
        {days.map(day => {
          const key = format(day, 'yyyy-MM-dd');
          if (!isSameMonth(day, month)) return <span key={key} />;
          const selected = key === value;
          const disabled = !!min && key < min;
          const dow = day.getDay();
          return (
            <button key={key} type="button" disabled={disabled} onClick={() => onChange(key)}
              aria-label={format(day, 'M월 d일')} aria-pressed={selected}
              className="h-10 flex items-center justify-center disabled:opacity-30">
              <span className={`w-9 h-9 flex items-center justify-center rounded-xl text-15px tabular-nums ${
                selected ? 'bg-leaf-600 text-white font-bold'
                  : `${key === todayStr ? 'ring-1 ring-inset ring-leaf-500 font-semibold' : 'font-medium'} ${
                    dow === 0 ? 'text-red-500 dark:text-red-400' : dow === 6 ? 'text-blue-500 dark:text-blue-400' : 'text-gray-900 dark:text-gray-100'}`
              }`}>{format(day, 'd')}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
