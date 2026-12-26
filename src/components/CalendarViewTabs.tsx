import { saveCalendarView } from '../lib/calendarView';

// 컴퓨터 달력의 월 · 주 전환 (타임박스는 왼쪽 메뉴에 따로 있음. 폰·태블릿은 MobileCalendarHeader의 '보기 바꾸기')
export default function CalendarViewTabs({ value, onChange }: { value: 'month' | 'week'; onChange: (view: 'month' | 'week') => void }) {
  const views: { v: 'month' | 'week'; label: string }[] = [
    { v: 'month', label: '월' },
    { v: 'week', label: '주' },
  ];

  function pick(v: 'month' | 'week') {
    if (v === value) return;
    saveCalendarView(v);
    onChange(v);
  }

  return (
    <div className="flex p-0.5 rounded-lg bg-gray-200/60 dark:bg-gray-800 text-13px font-medium" role="tablist" aria-label="달력 보기">
      {views.map(({ v, label }) => (
        <button key={v} role="tab" aria-selected={value === v} onClick={() => pick(v)}
          className={`h-8 touch:h-10 px-3 touch:px-4 rounded-md transition-all ${
            value === v
              ? 'bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm font-semibold'
              : 'text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'
          }`}>
          {label}
        </button>
      ))}
    </div>
  );
}
