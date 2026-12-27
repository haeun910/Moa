import { useRef, useState } from 'react';
import type React from 'react';
import { addDays, format, parseISO, startOfWeek } from 'date-fns';
import { ko } from 'date-fns/locale';
import { Archive, Check, ChevronDown, ChevronRight, Megaphone, Plus, Search, Sprout } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useNow } from '../hooks/useNow';
import { holidayLabel, useHolidays } from '../hooks/useHolidays';
import { todoDdays } from '../lib/agenda';
import { daysUntil, dueSoonTodos, nextSchedule, overdueTodos, progressOf, splitOverdue } from '../lib/homeStats';
import { applyListDisplaySettings } from '../lib/listDisplay';
import { planProgress } from '../lib/plan';
import { openQuickAdd } from '../lib/quickAddStore';
import { isMultiDay, scheduleEndDate, scheduleOnDate } from '../lib/scheduleDates';
import { openSearch } from '../lib/searchStore';
import { ddayLabel } from '../lib/timeLabel';
import { timeRangeEnd } from '../lib/timeRange';
import DDayModal from '../components/DDayModal';
import GoalModal from '../components/GoalModal';
import NoticeModal from '../components/NoticeModal';
import OverdueModal from '../components/OverdueModal';
import ScheduleModal from '../components/ScheduleModal';
import TodoModal from '../components/TodoModal';
import MobileScheduleRow from '../components/mobile/MobileScheduleRow';
import MobileTodoList from '../components/mobile/MobileTodoList';
import { QuickAddFab } from '../components/mobile/QuickAdd';
import type { DDay, MonthlyGoal, ScheduleItem, Todo } from '../types';

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

// 폰·태블릿 세로 화면의 홈: 한 줄 머리글, 이번 주 띠, D-Day 칩, 카드 없는 일정·할 일 목록.
// 넓은 화면(1024px 이상)은 예전 홈(HomePage)을 그대로 씀
export default function MobileHomePage() {
  const { activeTodos: todos, schedules, ddays, monthlyGoals, notices, settings, toggleMonthlyGoal, toggleSchedule, setCurrentScreen } = useApp();
  const now = useNow(60_000);
  const today = format(now, 'yyyy-MM-dd');
  const [picked, setPicked] = useState<string | null>(null); // 이번 주 띠에서 고른 날 (null = 오늘)
  const day = picked ?? today;
  const isToday = day === today;
  const dayDate = parseISO(day);
  const weekStart = startOfWeek(dayDate);
  const week = Array.from({ length: 7 }, (_, i) => format(addDays(weekStart, i), 'yyyy-MM-dd'));
  const holidays = useHolidays(week[0], week[6]);
  const hiddenFeatures = new Set(settings.hiddenFeatures);
  const hiddenCategories = new Set(settings.hiddenCategoryIds);

  const [todoModal, setTodoModal] = useState<Todo | null>(null);
  const [scheduleModal, setScheduleModal] = useState<ScheduleItem | null>(null);
  const [ddayModal, setDdayModal] = useState<DDay | null>(null);
  const [addingGoal, setAddingGoal] = useState(false);
  const [goalModal, setGoalModal] = useState<MonthlyGoal | null>(null);
  const [showOverdue, setShowOverdue] = useState(false);
  const [selecting, setSelecting] = useState(false); // 할 일 여러 개 고르는 중에는 + 버튼을 숨김
  const [showDoneSchedules, setShowDoneSchedules] = useState(false);
  const [showNotice, setShowNotice] = useState(false);
  const [lastSeenNotice, setLastSeenNotice] = useState(() => {
    try { return localStorage.getItem('notice-last-seen') ?? ''; } catch { return ''; }
  });
  const hasUnreadNotice = notices.length > 0 && notices[0].createdAt !== lastSeenNotice;

  function openNotice() {
    setShowNotice(true);
    if (notices[0]) {
      try { localStorage.setItem('notice-last-seen', notices[0].createdAt); } catch { /* 저장 못 해도 공지는 보여줌 */ }
      setLastSeenNotice(notices[0].createdAt);
    }
  }

  // ── 고른 날의 목록 ──
  const visibleTodos = todos.filter(t => !(t.categoryId && hiddenCategories.has(t.categoryId)));
  const dayTodos = visibleTodos.filter(t => t.date === day);
  const listTodos = applyListDisplaySettings(dayTodos, settings);
  const progress = progressOf(dayTodos);
  const daySchedules = schedules
    .filter(s => scheduleOnDate(s, day))
    .sort((a, b) => Number(isMultiDay(b)) - Number(isMultiDay(a)) || (a.startTime ?? '').localeCompare(b.startTime ?? ''));
  const openSchedules = daySchedules.filter(s => !s.completed);
  const doneSchedules = daySchedules.filter(s => s.completed);
  const upcoming = nextSchedule(schedules, now);
  const busyDays = new Set<string>();
  for (const key of week) {
    if (visibleTodos.some(t => t.date === key && !t.completed && !t.skipped) || schedules.some(s => !s.completed && scheduleOnDate(s, key))) busyDays.add(key);
  }

  // ── 오늘 기준 요약 ──
  const { recent: overdue } = splitOverdue(overdueTodos(visibleTodos, today), today);
  const dueSoon = dueSoonTodos(visibleTodos, now);
  const storedCount = visibleTodos.filter(t => !t.date && !t.completed).length;
  const upcomingDdays = [...ddays, ...todoDdays(todos, today)]
    .filter(d => d.targetDate >= today)
    .sort((a, b) => a.targetDate.localeCompare(b.targetDate))
    .slice(0, 6);
  const planByDday = new Map<string, Todo[]>();
  for (const t of todos) if (t.ddayId) planByDday.set(t.ddayId, [...(planByDday.get(t.ddayId) ?? []), t]);
  const monthKey = format(now, 'yyyy-MM');
  const goals = monthlyGoals.filter(g => g.month === monthKey);
  const goalsDone = goals.filter(g => g.completed).length;
  const holiday = holidayLabel(holidays, day);

  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  // 끝난 일정은 흐리게 (끝 시간이 없으면 시작부터 1시간, 여러 날 일정은 마지막 날이 아니면 아직 진행 중)
  const isPast = (s: ScheduleItem) => {
    if (!isToday || !s.startTime || scheduleEndDate(s) !== today || (isMultiDay(s) && !s.endTime)) return false;
    const end = timeRangeEnd(isMultiDay(s) ? '00:00' : s.startTime, s.endTime);
    return end !== null && end <= nowMinutes;
  };

  function openDday(d: DDay) {
    if (d.fromTodoId) {
      const todo = todos.find(t => t.id === d.fromTodoId);
      if (todo) setTodoModal(todo);
    } else setDdayModal(d);
  }

  const dayName = isToday ? '오늘' : '이날';
  const subtitle = progress.total === 0
    ? (daySchedules.length === 0 ? `${dayName}은 일정도 할 일도 비어 있어요` : `일정 ${daySchedules.length}개가 있어요`)
    : progress.done === progress.total ? `할 일 ${progress.total}개를 모두 끝냈어요`
    : `할 일 ${progress.total}개 중 ${progress.done}개 끝냈어요`;

  // 이번 주 띠를 옆으로 밀면 앞뒤 주로
  const swipe = useRef<{ x: number; y: number } | null>(null);
  function onStripDown(e: React.PointerEvent) { swipe.current = { x: e.clientX, y: e.clientY }; }
  function onStripUp(e: React.PointerEvent) {
    const s = swipe.current;
    swipe.current = null;
    if (!s) return;
    const dx = e.clientX - s.x;
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(e.clientY - s.y) * 1.5) return;
    setPicked(format(addDays(dayDate, dx < 0 ? 7 : -7), 'yyyy-MM-dd'));
  }

  return (
    <div className="h-screen overflow-y-auto bg-white dark:bg-gray-950 pb-[calc(62px+env(safe-area-inset-bottom))]">
      <div className="max-w-lg mx-auto pb-24">
        <header className="flex items-center justify-between gap-2 pl-5 pr-3 pt-[max(20px,env(safe-area-inset-top))]">
          <div className="min-w-0">
            <h1 className="text-2xl leading-tight font-extrabold tracking-[-0.03em] text-gray-900 dark:text-white">
              {format(dayDate, dayDate.getFullYear() === now.getFullYear() ? 'M월 d일 EEEE' : 'yyyy년 M월 d일 EEEE', { locale: ko })}
            </h1>
            <p className="mt-0.5 text-13px text-gray-500 dark:text-gray-400 truncate">
              {holiday && <span className="font-semibold text-red-600 dark:text-red-400">{holiday} · </span>}
              {subtitle}
            </p>
          </div>
          <div className="flex flex-shrink-0">
            {hasUnreadNotice && (
              <button type="button" onClick={openNotice} aria-label="새 공지사항" className="m-icon-btn relative">
                <Megaphone size={21} />
                <span className="absolute top-2.5 right-2.5 w-2 h-2 rounded-full bg-red-500" />
              </button>
            )}
            <button type="button" onClick={openSearch} aria-label="검색" className="m-icon-btn"><Search size={21} /></button>
            {!hiddenFeatures.has('all') && (
              <button type="button" onClick={() => setCurrentScreen('all')} aria-label="저장소" className="m-icon-btn"><Archive size={21} /></button>
            )}
          </div>
        </header>

        {/* ── 이번 주 띠 ── */}
        <div className="grid grid-cols-7 px-3 pt-3.5 pb-1.5 touch-pan-y" role="group" aria-label="날짜 고르기 (옆으로 밀면 다른 주)"
          onPointerDown={onStripDown} onPointerUp={onStripUp} onPointerCancel={() => { swipe.current = null; }}>
          {week.map((key, i) => {
            const selected = key === day;
            const red = i === 0 || !!holidayLabel(holidays, key);
            return (
              <button key={key} type="button" onClick={() => setPicked(key === today ? null : key)}
                aria-label={format(parseISO(key), 'M월 d일 EEEE', { locale: ko })} aria-pressed={selected}
                className="flex flex-col items-center gap-1 min-h-[58px]">
                <span className={`text-11px font-semibold ${red ? 'text-red-600 dark:text-red-400' : i === 6 ? 'text-blue-500 dark:text-blue-400' : 'text-gray-500 dark:text-gray-400'}`}>{WEEKDAYS[i]}</span>
                <span className={`w-[34px] h-[34px] rounded-xl flex items-center justify-center text-15px font-bold tabular-nums ${
                  selected ? 'bg-leaf-600 text-white'
                    : `${key === today ? 'ring-[1.5px] ring-inset ring-leaf-500' : ''} ${red ? 'text-red-600 dark:text-red-400' : i === 6 ? 'text-blue-500 dark:text-blue-400' : 'text-gray-900 dark:text-gray-100'}`
                }`}>{Number(key.slice(8))}</span>
                <span className={`w-1 h-1 rounded-full ${!selected && busyDays.has(key) ? 'bg-gray-300 dark:bg-gray-600' : ''}`} aria-hidden />
              </button>
            );
          })}
        </div>
        {!isToday && (
          <div className="flex justify-center pb-1">
            <button type="button" onClick={() => setPicked(null)} className="min-h-[36px] px-3 text-13px font-semibold text-leaf-600 dark:text-leaf-400">오늘로 돌아가기</button>
          </div>
        )}

        {/* ── D-Day 칩 ── */}
        <div className="flex gap-2 px-5 pt-1.5 pb-1 overflow-x-auto scrollbar-hide" role="group" aria-label="다가오는 D-Day">
          {upcomingDdays.map((d, i) => {
            const plan = planByDday.get(d.id);
            const planned = plan ? planProgress(plan) : null;
            return (
              <button key={d.id} type="button" onClick={() => openDday(d)}
                className={`flex-shrink-0 max-w-[78%] flex items-center gap-2.5 min-h-[44px] px-3.5 rounded-2xl ${i === 0 ? 'bg-red-50 dark:bg-red-900/25' : 'bg-gray-100 dark:bg-gray-800'}`}>
                <span className={`flex-shrink-0 text-15px font-extrabold tabular-nums ${i === 0 ? 'text-red-600 dark:text-red-400' : 'text-gray-900 dark:text-gray-100'}`}>{ddayLabel(d.targetDate, now)}</span>
                <span className="min-w-0 truncate text-sm font-semibold text-gray-900 dark:text-gray-100">{d.title}</span>
                {planned && planned.total > 0 && <span className="flex-shrink-0 text-xs text-gray-500 dark:text-gray-400 tabular-nums">준비 {planned.done}/{planned.total}</span>}
              </button>
            );
          })}
          <button type="button" onClick={() => openQuickAdd({ kind: 'dday' })} aria-label="D-Day 추가"
            className="flex-shrink-0 flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-2xl text-sm font-semibold text-gray-500 dark:text-gray-400 border border-dashed border-gray-300 dark:border-gray-700">
            <Plus size={16} />{upcomingDdays.length === 0 ? 'D-Day 추가' : ''}
          </button>
        </div>

        {/* ── 밀린 할 일 (오늘 화면에서만) ── */}
        {isToday && overdue.length > 0 && progress.total + daySchedules.length > 0 && (
          <button type="button" onClick={() => setShowOverdue(true)}
            className="mt-2.5 mx-5 w-[calc(100%-40px)] flex items-center justify-between min-h-[44px] px-3.5 rounded-xl bg-amber-50 dark:bg-amber-900/25 text-amber-800 dark:text-amber-300 text-sm font-semibold text-left">
            <span>밀린 할 일 <span className="tabular-nums">{overdue.length}</span>개</span>
            <span className="flex items-center">정리하기<ChevronRight size={16} /></span>
          </button>
        )}

        {/* ── 일정 ── */}
        {(daySchedules.length > 0 || (isToday && upcoming)) && (
          <section aria-label="일정">
            <h2 className="m-section"><span>일정</span><span className="font-medium tabular-nums">{openSchedules.length}</span></h2>
            {openSchedules.length === 0 && (
              <p className="px-5 pb-2 text-sm text-gray-500 dark:text-gray-400">
                {doneSchedules.length > 0 ? `${dayName} 일정을 모두 끝냈어요` : `${dayName}은 정해진 일정이 없어요`}
                {isToday && upcoming && <span className="block mt-0.5 text-13px">다음 일정: {format(parseISO(upcoming.date), 'M/d (EEE)', { locale: ko })} {upcoming.startTime ?? ''} {upcoming.title}</span>}
              </p>
            )}
            <ul>
              {openSchedules.map(s => <MobileScheduleRow key={s.id} schedule={s} dayKey={day} dim={isPast(s)} onOpen={() => setScheduleModal(s)} onToggle={() => { void toggleSchedule(s.id); }} />)}
            </ul>
            {doneSchedules.length > 0 && (
              <>
                <button type="button" onClick={() => setShowDoneSchedules(v => !v)} aria-expanded={showDoneSchedules}
                  className="flex items-center gap-1 min-h-[44px] px-5 text-13px font-semibold text-gray-500 dark:text-gray-400">
                  완료한 일정 {doneSchedules.length}개
                  <ChevronDown size={15} className={`transition-transform ${showDoneSchedules ? 'rotate-180' : ''}`} />
                </button>
                {showDoneSchedules && (
                  <ul>
                    {doneSchedules.map(s => <MobileScheduleRow key={s.id} schedule={s} dayKey={day} dim onOpen={() => setScheduleModal(s)} onToggle={() => { void toggleSchedule(s.id); }} />)}
                  </ul>
                )}
              </>
            )}
          </section>
        )}

        {/* ── 할 일 ── */}
        <section aria-label="할 일">
          {dayTodos.length > 0 && (
            <h2 className="m-section"><span>할 일</span><span className="font-medium tabular-nums">{progress.done}/{progress.total}</span></h2>
          )}
          {dayTodos.length > 0 && listTodos.length === 0 && (
            <p className="px-5 py-2 text-sm text-gray-500 dark:text-gray-400">끝낸 할 일은 숨겨 두었어요. 설정에서 다시 보이게 할 수 있어요.</p>
          )}
          <MobileTodoList todos={listTodos} listDate={day} onEdit={setTodoModal} onSelectingChange={setSelecting} />
          {dayTodos.length === 0 && (
            <div className="px-5 pt-9 pb-2 flex flex-col items-center text-center">
              <span className="w-14 h-14 rounded-2xl bg-leaf-50 dark:bg-leaf-900/30 text-leaf-600 dark:text-leaf-400 flex items-center justify-center"><Sprout size={26} /></span>
              <p className="mt-3 text-base font-bold text-gray-900 dark:text-white">{dayName} 할 일이 아직 없어요</p>
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">오른쪽 아래 + 를 눌러 바로 적어 보세요</p>
              <div className="mt-5 w-full flex flex-col gap-2">
                {!hiddenFeatures.has('all') && storedCount > 0 && (
                  <EmptyLink title="저장소에서 가져오기" sub={`날짜 없이 보관한 할 일 ${storedCount}개`} onClick={() => setCurrentScreen('all')} />
                )}
                {isToday && overdue.length > 0 && (
                  <EmptyLink title={`밀린 할 일 ${overdue.length}개`} sub="오늘로 옮기거나 정리하기" onClick={() => setShowOverdue(true)} tone="amber" />
                )}
              </div>
            </div>
          )}
        </section>

        {/* ── 곧 마감 (오늘 화면에서만) ── */}
        {isToday && dueSoon.length > 0 && (
          <section aria-label="곧 마감">
            <h2 className="m-section"><span>곧 마감</span><span className="font-medium tabular-nums">{dueSoon.length}</span></h2>
            <ul>
              {dueSoon.slice(0, 5).map(t => {
                const diff = daysUntil(t.dueDate as string, now);
                return (
                  <li key={t.id}>
                    <button type="button" onClick={() => setTodoModal(t)} className="m-row w-full text-left">
                      <span className={`flex-shrink-0 text-xs font-bold tabular-nums px-2 py-1 rounded-lg ${diff === 0 ? 'bg-red-50 text-red-600 dark:bg-red-900/30 dark:text-red-400' : 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400'}`}>{diff === 0 ? '오늘' : `${diff}일 뒤`}</span>
                      <span className="flex-1 min-w-0 truncate text-base text-gray-900 dark:text-gray-100">{t.title}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {/* ── 이번 달 목표 ── */}
        <section aria-label="이번 달 목표">
          <h2 className="m-section pr-2">
            <span>{format(now, 'M월')} 목표</span>
            {goals.length > 0 && <span className="font-medium tabular-nums">{goalsDone}/{goals.length}</span>}
            <button type="button" onClick={() => setAddingGoal(true)} aria-label="이번 달 목표 추가" className="ml-auto -my-3 min-h-[44px] px-3 text-13px font-semibold text-leaf-600 dark:text-leaf-400">추가</button>
          </h2>
          {goals.length === 0 ? (
            <p className="px-5 pb-2 text-sm text-gray-500 dark:text-gray-400">이번 달에 이루고 싶은 것을 적어 보세요</p>
          ) : (
            <ul>
              {goals.map(g => (
                <li key={g.id} className="m-row">
                  {/* 동그라미는 완료 체크, 이름을 누르면 고치거나 지우는 창 (할 일 줄과 같은 방식) */}
                  <button type="button" onClick={() => { void toggleMonthlyGoal(g.id); }} aria-pressed={g.completed}
                    aria-label={`${g.title} ${g.completed ? '완료 취소' : '완료 처리'}`}
                    className="flex-shrink-0 w-11 h-11 -ml-2.5 -mr-2 flex items-center justify-center active:scale-90 transition-transform">
                    <span className={`w-6 h-6 rounded-full border-2 flex items-center justify-center ${g.completed ? 'bg-leaf-600 border-leaf-600 text-white' : 'border-gray-400 dark:border-gray-500'}`}>
                      {g.completed && <Check size={14} strokeWidth={3.2} />}
                    </span>
                  </button>
                  <button type="button" onClick={() => setGoalModal(g)} aria-label={`${g.title} 고치기`}
                    className={`flex-1 min-w-0 min-h-[52px] flex items-center text-left text-base ${g.completed ? 'line-through text-gray-500 dark:text-gray-400' : 'text-gray-900 dark:text-gray-100'}`}>
                    <span className="min-w-0 break-words">{g.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {!selecting && <QuickAddFab date={day} />}

      {todoModal && <TodoModal todo={todoModal} defaultDate={day} onClose={() => setTodoModal(null)} />}
      {scheduleModal && <ScheduleModal schedule={scheduleModal} defaultDate={day} onClose={() => setScheduleModal(null)} />}
      {ddayModal && <DDayModal dday={ddayModal} onClose={() => setDdayModal(null)} />}
      {addingGoal && <GoalModal month={monthKey} onClose={() => setAddingGoal(false)} />}
      {goalModal && <GoalModal month={goalModal.month} goal={goalModal} onClose={() => setGoalModal(null)} />}
      {showOverdue && <OverdueModal onEdit={setTodoModal} onClose={() => setShowOverdue(false)} />}
      {showNotice && <NoticeModal onClose={() => setShowNotice(false)} />}
    </div>
  );
}

function EmptyLink({ title, sub, onClick, tone }: { title: string; sub: string; onClick: () => void; tone?: 'amber' }) {
  return (
    <button type="button" onClick={onClick}
      className={`w-full flex items-center gap-3 min-h-[60px] px-4 rounded-2xl text-left ${tone === 'amber' ? 'bg-amber-50 dark:bg-amber-900/25' : 'bg-gray-100 dark:bg-gray-800'}`}>
      <span className="flex-1 min-w-0">
        <span className={`block text-15px font-bold ${tone === 'amber' ? 'text-amber-800 dark:text-amber-300' : 'text-gray-900 dark:text-white'}`}>{title}</span>
        <span className="block text-13px text-gray-500 dark:text-gray-400">{sub}</span>
      </span>
      <ChevronRight size={18} className="flex-shrink-0 text-gray-500 dark:text-gray-400" />
    </button>
  );
}
