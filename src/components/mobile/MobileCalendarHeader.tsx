import { useState } from 'react';
import { AlertCircle, CalendarDays, Check, ChevronLeft, ChevronRight, LayoutList, Megaphone, Search, SlidersHorizontal, Timer } from 'lucide-react';
import type React from 'react';
import { useApp } from '../../context/AppContext';
import { saveCalendarView } from '../../lib/calendarView';
import { openSearch } from '../../lib/searchStore';
import MobileSheet from './MobileSheet';

// 폰·태블릿 달력의 머리글: 큰 제목 + 앞뒤 이동, 오른쪽에 오늘 · 밀린 할 일(있을 때만) · 보기 바꾸기
// 타임박스도 같은 머리글을 씀 (view='timebox'). 그때는 월·주를 고르면 달력 화면으로 넘어감
export default function MobileCalendarHeader({ title, view, onView, prevLabel, nextLabel, onPrev, onNext, onToday, hasOverdue = false, onOverdue, hasUnreadNotice = false, onNotice, extra }: {
  title: string;
  view: 'month' | 'week' | 'timebox';
  onView?: (view: 'month' | 'week') => void;
  prevLabel: string;
  nextLabel: string;
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
  hasOverdue?: boolean;
  onOverdue?: () => void;
  hasUnreadNotice?: boolean;
  onNotice?: () => void;
  /** '보기 바꾸기' 앞에 놓는 화면별 버튼 (타임박스의 '할 일 넣기') */
  extra?: React.ReactNode;
}) {
  const { settings, setCurrentScreen } = useApp();
  const [menuOpen, setMenuOpen] = useState(false);
  const showTimebox = !settings.hiddenFeatures.includes('timebox');

  function pick(next: 'month' | 'week') {
    setMenuOpen(false);
    if (next === view) return;
    saveCalendarView(next);
    if (onView) onView(next);
    else setCurrentScreen('month');
  }

  const row = 'w-full flex items-center gap-3 min-h-[52px] px-5 border-b border-gray-100 dark:border-gray-800 text-left text-base font-semibold text-gray-900 dark:text-gray-100';
  const items: { key: string; label: string; icon: React.ReactNode; current?: boolean; onClick: () => void }[] = [
    { key: 'month', label: '월 달력', icon: <CalendarDays size={20} />, current: view === 'month', onClick: () => pick('month') },
    { key: 'week', label: '주 목록', icon: <LayoutList size={20} />, current: view === 'week', onClick: () => pick('week') },
    ...(showTimebox ? [{ key: 'timebox', label: '타임박스', icon: <Timer size={20} />, current: view === 'timebox', onClick: () => { setMenuOpen(false); if (view !== 'timebox') setCurrentScreen('timebox'); } }] : []),
    { key: 'search', label: '검색', icon: <Search size={20} />, onClick: () => { setMenuOpen(false); openSearch(); } },
  ];

  return (
    <header className="flex-shrink-0 flex items-center justify-between pl-1 -mr-2 mb-1">
      <div className="flex items-center min-w-0">
        <h1 className="text-2xl font-extrabold tracking-[-0.03em] text-gray-900 dark:text-white tabular-nums truncate">{title}</h1>
        <button type="button" onClick={onPrev} aria-label={prevLabel} className="m-icon-btn w-9 ml-1"><ChevronLeft size={22} /></button>
        <button type="button" onClick={onNext} aria-label={nextLabel} className="m-icon-btn w-9"><ChevronRight size={22} /></button>
      </div>
      <div className="flex items-center flex-shrink-0">
        <button type="button" onClick={onToday} className="min-h-[44px] px-3 text-sm font-semibold text-leaf-600 dark:text-leaf-400">오늘</button>
        {hasUnreadNotice && onNotice && (
          <button type="button" onClick={onNotice} aria-label="새 공지사항" className="m-icon-btn relative">
            <Megaphone size={21} />
            <span className="absolute top-2.5 right-2.5 w-2 h-2 rounded-full bg-red-500" />
          </button>
        )}
        {hasOverdue && onOverdue && (
          <button type="button" onClick={onOverdue} aria-label="밀린 할 일" className="m-icon-btn text-amber-600 dark:text-amber-400"><AlertCircle size={22} /></button>
        )}
        {extra}
        <button type="button" onClick={() => setMenuOpen(true)} aria-label="보기 바꾸기" aria-haspopup="dialog" className="m-icon-btn"><SlidersHorizontal size={21} /></button>
      </div>

      {menuOpen && (
        <MobileSheet label="보기 바꾸기" onClose={() => setMenuOpen(false)}>
          <p className="px-5 pt-1 pb-2 text-17px font-extrabold text-gray-900 dark:text-white">보기 바꾸기</p>
          {items.map(item => (
            <button key={item.key} type="button" onClick={item.onClick} aria-current={item.current ? 'true' : undefined} className={`${row} last:border-b-0`}>
              <span className="flex-shrink-0 text-gray-500 dark:text-gray-400">{item.icon}</span>
              <span className="flex-1">{item.label}</span>
              {item.current && <Check size={20} strokeWidth={2.6} className="flex-shrink-0 text-leaf-600 dark:text-leaf-400" />}
            </button>
          ))}
        </MobileSheet>
      )}
    </header>
  );
}
