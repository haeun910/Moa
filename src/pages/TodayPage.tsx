import { useEffect, useState } from 'react';
import type React from 'react';
import { Plus, ChevronLeft, ChevronRight, X, Check, Flag, Trash2, BarChart3, Clock10, Megaphone, Undo2, CalendarDays, CalendarClock, Link2, Target, AlertCircle, Repeat, Search, CalendarPlus } from 'lucide-react';
import AchievementModal from '../components/AchievementModal';
import NoticeModal from '../components/NoticeModal';
import GoalModal from '../components/GoalModal';
import DDayModal from '../components/DDayModal';
import DDayListModal from '../components/DDayListModal';
import ScheduleModal from '../components/ScheduleModal';
import ScheduleDeleteButton from '../components/ScheduleDeleteButton';
import OverdueModal from '../components/OverdueModal';
import HelpTip from '../components/HelpTip';
import Sheet from '../components/Sheet';
import ScheduleCheck from '../components/ScheduleCheck';
import CalendarViewTabs from '../components/CalendarViewTabs';
import MobileCalendarHeader from '../components/mobile/MobileCalendarHeader';
import MobileDaySheet from '../components/mobile/MobileDaySheet';
import { QuickAddFab } from '../components/mobile/QuickAdd';
import MonthGrid from '../components/MonthGrid';
import PlanPanel from '../components/PlanPanel';
import { useTodoDateDrag } from '../hooks/useTodoDateDrag';
import { useEscapeKey } from '../hooks/useEscapeKey';
import { clearPlanRequest, peekPlanRequest } from '../lib/placement';
import type { PlanTab } from '../lib/placement';
import { showToast } from '../lib/toast';
import { deleteWithUndo, shortTitle } from '../lib/undoableDelete';
import { DAY_LABELS, weekdayTone, weekRangeTitle } from '../lib/calendarStyle';
import { savedCalendarView } from '../lib/calendarView';
import { openSearch } from '../lib/searchStore';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { GUIDES } from '../data/guides';
import {
  format, startOfMonth, endOfMonth, eachDayOfInterval,
  startOfWeek, endOfWeek, addMonths, subMonths, parseISO,
  differenceInCalendarDays, addWeeks, subWeeks, isToday as dateFnsIsToday,
} from 'date-fns';
import { ko } from 'date-fns/locale';
import { useApp } from '../context/AppContext';
import { applyListDisplaySettings } from '../lib/listDisplay';
import CategoryTodoGroups from '../components/CategoryTodoGroups';
import TodoModal from '../components/TodoModal';
import DayTodoComposer from '../components/DayTodoComposer';
import type { Todo, DDay, ScheduleItem, MonthlyGoal } from '../types';
import { LIMITS } from '../lib/limits';
import { todoDdays } from '../lib/agenda';
import { isMultiDay, scheduleEndDate, scheduleOnDate, scheduleOverlaps } from '../lib/scheduleDates';
import { timeRangeLabel } from '../lib/timeRange';
import { holidayLabel, useHolidays } from '../hooks/useHolidays';
import { overdueTodos as findOverdue, progressOf, rate, splitOverdue } from '../lib/homeStats';

// 특정 날짜로 옮기는 작은 팝오버 버튼 (저장소로 보내기와 짝을 이루는, 홈 화면 전용 액션)
function MoveToDateButton({ todo, onMove }: { todo: Todo; onMove: (date: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative" onClick={e => e.stopPropagation()}>
      <button onClick={() => setOpen(v => !v)} className="row-action" title="다른 날짜로 옮기기">
        <CalendarDays size={11} />
        날짜 변경
      </button>
      {open && (
        <input
          type="date"
          autoFocus
          defaultValue={todo.date ?? ''}
          className="absolute left-0 top-full mt-1 z-20 text-xs px-2 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 shadow-lg focus:outline-none focus:ring-2 focus:ring-leaf-500/25 focus:border-leaf-500"
          onChange={e => { if (e.target.value) onMove(e.target.value); setOpen(false); }}
          onBlur={() => setOpen(false)}
        />
      )}
    </div>
  );
}

// 상단 요약 띠의 한 칸 (목표 / D-Day / 일정)
function OverviewColumn({
  icon, title, help, onTitleClick, titleHint, meta, onAdd, addLabel, emptyText, isEmpty, children, footer, inSheet, onClose, accent = 'leaf',
}: {
  icon: React.ReactNode;
  title: string;
  help?: string;
  onTitleClick?: () => void;
  titleHint?: string;
  meta?: React.ReactNode;
  onAdd: () => void;
  addLabel: string;
  emptyText: string;
  isEmpty: boolean;
  children: React.ReactNode;
  footer?: React.ReactNode;
  inSheet?: boolean; // 팝업 안: 높이 제한 없이, 손가락으로 누르기 쉽게 크게
  onClose?: () => void; // 팝업 안에서 닫기 버튼
  accent?: 'leaf' | 'blue'; // 팝업의 추가 버튼 색 (일정은 파랑)
}) {
  return (
    <div className={`flex flex-col min-w-0 [container:overview/inline-size] ${inSheet ? 'px-5 pt-1 pb-5 [&_.ov-row]:py-2.5' : 'px-4 pt-3.5 pb-3 h-[156px]'}`}>
      <div className="flex items-center justify-between mb-2.5">
        <div className="flex items-center gap-2 min-w-0">
          {icon}
          {onTitleClick ? (
            <button onClick={onTitleClick} title={titleHint}
              className="text-13px font-semibold text-gray-900 dark:text-white hover:text-leaf-700 dark:hover:text-leaf-300 transition-colors">
              {title}
            </button>
          ) : (
            <span className="text-13px font-semibold text-gray-900 dark:text-white">{title}</span>
          )}
          {help && <HelpTip text={help} label={title} />}
          {meta}
        </div>
        {inSheet ? (
          <div className="flex items-center gap-1 -mr-1.5">
            <button onClick={onAdd} className={`btn-primary h-8 px-3 text-13px ${accent === 'blue' ? '!bg-blue-500 hover:!bg-blue-600' : ''}`}>
              <Plus size={14} />
              추가
            </button>
            {onClose && <button onClick={onClose} aria-label="닫기" className="btn-icon"><X size={18} /></button>}
          </div>
        ) : (
          <button onClick={onAdd} aria-label={addLabel} title={addLabel} className="btn-icon w-7 h-7 -mr-1.5">
            <Plus size={15} />
          </button>
        )}
      </div>
      <div className={`flex-1 overflow-y-auto scrollbar-thin -mx-1 px-1 ${inSheet ? 'divide-y divide-gray-100 dark:divide-gray-800' : 'space-y-1'}`}>
        {isEmpty ? (
          <button onClick={onAdd} className={`w-full text-left text-gray-500 dark:text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 py-1 transition-colors ${inSheet ? 'text-sm py-6 text-center' : 'text-13px'}`}>
            {emptyText}
          </button>
        ) : children}
      </div>
      {footer}
    </div>
  );
}

// 월/주 달력 화면 ("달력" 메뉴). 예전엔 홈이었는데, 홈은 오늘 요약(HomePage)으로 바뀜
export default function TodayPage() {
  const {
    todos, activeTodos, categories, subcategories, settings, addTodo, updateTodo, toggleTodo, selectedDate, setSelectedDate,
    monthlyGoals, toggleMonthlyGoal, deleteMonthlyGoal,
    ddays, deleteDDay, schedules, notices, setCurrentScreen,
  } = useApp();

  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const [viewMonth, setViewMonth] = useState(new Date());

  // 달력 월 기준 목표 / 일정
  const currentMonth = format(viewMonth, 'yyyy-MM');
  const monthGoals = monthlyGoals.filter(g => g.month === currentMonth);
  const completedGoals = monthGoals.filter(g => g.completed).length;
  const monthAllSchedules = schedules.filter(s => scheduleOverlaps(s, `${currentMonth}-01`, `${currentMonth}-31`));
  // 완료한 일정은 위쪽 일정 목록에서 빠짐 (달력 칸과 날짜 창에는 흐리게 남아서 다시 풀 수 있음)
  const monthSchedules = monthAllSchedules.filter(s => !s.completed);
  const monthDoneSchedules = monthAllSchedules.length - monthSchedules.length;

  const [showModal, setShowModal] = useState(false);
  const [editTodo, setEditTodo] = useState<Todo | undefined>();
  const [panelOpen, setPanelOpen] = useState(false);
  // 할 일 배치 창 (오른쪽, 날짜 창과 번갈아 열림). 저장소 화면의 "달력에 배치하기"로 열려 들어올 수도 있음
  const [planOpen, setPlanOpen] = useState(() => peekPlanRequest() !== null);
  const [planTab, setPlanTab] = useState<PlanTab>(() => peekPlanRequest() ?? 'storage');
  const [pickedId, setPickedId] = useState<string | null>(null);
  useEffect(() => { clearPlanRequest(); }, []);
  // 날짜 패널 입력창에서 상세 옵션으로 넘어갈 때 고른 카테고리/하위카테고리를 모달 기본값으로 전달
  const [newTodoDefaults, setNewTodoDefaults] = useState<{ categoryId: string | null; subcategoryId: string | null; title: string }>({ categoryId: null, subcategoryId: null, title: '' });

  const [goalModalState, setGoalModalState] = useState<{ goal?: MonthlyGoal } | null>(null);
  const [ddayModalState, setDdayModalState] = useState<{ dday?: DDay } | null>(null);
  const [showDdayListModal, setShowDdayListModal] = useState(false);
  const [scheduleModalState, setScheduleModalState] = useState<{ schedule?: ScheduleItem; defaultDate?: string } | null>(null);
  const [calView, setCalView] = useState<'month' | 'week'>(savedCalendarView);
  // 컴퓨터는 오른쪽 패널, 폰·태블릿은 날짜를 누르면 팝업
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const isPhone = useMediaQuery('(max-width: 767px)');
  // 폰·태블릿: 목표·D-Day·일정을 위에 다 펼치지 않고 눌러서 팝업으로
  const [overviewSheet, setOverviewSheet] = useState<'goal' | 'dday' | 'schedule' | null>(null);
  const [weekRef, setWeekRef] = useState(new Date());
  const [weekAddDate, setWeekAddDate] = useState<string | null>(null);
  const [weekAddTitle, setWeekAddTitle] = useState('');
  const [showAchievement, setShowAchievement] = useState(false);
  const [showNotice, setShowNotice] = useState(false);
  const [showOverdue, setShowOverdue] = useState(false);
  const [lastSeenNotice, setLastSeenNotice] = useState(() => localStorage.getItem('notice-last-seen') ?? '');
  const hasUnreadNotice = notices.length > 0 && notices[0].createdAt !== lastSeenNotice;

  function openNotice() {
    setShowNotice(true);
    if (notices[0]) {
      localStorage.setItem('notice-last-seen', notices[0].createdAt);
      setLastSeenNotice(notices[0].createdAt);
    }
  }

  const days = eachDayOfInterval({
    start: startOfWeek(startOfMonth(viewMonth)),
    end: endOfWeek(endOfMonth(viewMonth)),
  });
  const weekDays = eachDayOfInterval({ start: startOfWeek(weekRef, { weekStartsOn: 0 }), end: endOfWeek(weekRef, { weekStartsOn: 0 }) });
  // 달력 칸·주간 보기도 날짜 창과 같은 기준: 설정에서 숨긴 카테고리의 할 일은 빼고 셈
  // (예전엔 달력 칸만 숨긴 카테고리 할 일까지 세서, 날짜 창에선 다 끝냈는데 칸에는 줄이 안 그어질 수 있었음)
  const calendarTodos = settings.hiddenCategoryIds.length
    ? todos.filter(t => !t.categoryId || !settings.hiddenCategoryIds.includes(t.categoryId))
    : todos;
  // 월 달력·주간 보기·고른 날짜가 걸친 기간의 공휴일 (설정에서 끄면 비어 있음)
  const holidayRange = [
    format(days[0], 'yyyy-MM-dd'), format(days[days.length - 1], 'yyyy-MM-dd'),
    format(startOfWeek(weekRef, { weekStartsOn: 0 }), 'yyyy-MM-dd'), format(endOfWeek(weekRef, { weekStartsOn: 0 }), 'yyyy-MM-dd'),
    selectedDate,
  ].sort();
  const holidays = useHolidays(holidayRange[0], holidayRange[holidayRange.length - 1]);

  // 달력 칸/D-Day 계산은 전체 todos를 그대로 쓰고, 아래 목록(패널)에만 설정의
  // "목록 표시" 옵션(정렬/완료 숨기기/카테고리 표시 여부)을 적용
  const selectedTodos = applyListDisplaySettings(todos.filter(t => t.date === selectedDate), settings);
  // 진행 막대는 '안 하기'로 정리한 할 일을 빼고 셈
  const selectedProgress = progressOf(selectedTodos);

  const selectedSchedules = schedules.filter(s => scheduleOnDate(s, selectedDate));
  // 지난 날짜에 못 끝낸 할 일 (홈과 같은 기준: 반복은 최근 회차만, 2주 넘은 것은 접어 둬서 숫자에 안 셈)
  // 달력에는 보관한 카테고리의 기록도 보이지만, 밀린 할 일에서는 뺌 (끝난 일이 계속 밀렸다고 뜨지 않게)
  const overdueTodos = splitOverdue(findOverdue(activeTodos, todayStr), todayStr).recent;

  // ── 할 일 배치: 컴퓨터·큰 태블릿(가로 1024px 이상)에서만 ──
  const planVisible = planOpen && isDesktop;
  const pickedTodo = planVisible && pickedId ? todos.find(t => t.id === pickedId) : undefined;
  // 끌기를 시작하면 눌러서 골라 둔 할 일은 풂 (그냥 누르기는 고르기/풀기로 그대로)
  const dateDrag = useTodoDateDrag(placeTodo, () => setPickedId(null));
  useEscapeKey(() => setPickedId(null), !!pickedTodo);

  function placeTodo(todo: Todo, date: string) {
    setPickedId(null);
    if (todo.date === date) return;
    const prevDate = todo.date;
    // 되돌리기는 옮기기 저장(연결된 타임박스 블록 이동 포함)이 끝난 뒤에 보냄: 동시에 보내면 늦게 끝난 쪽이 이김
    const placing = updateTodo(todo.id, { date });
    const title = todo.title.length > 18 ? `${todo.title.slice(0, 18)}…` : todo.title;
    showToast(`'${title}'을(를) ${format(parseISO(date), 'M월 d일 (E)', { locale: ko })}로 옮겼어요`, 'info', 5000, {
      label: '되돌리기',
      onClick: () => { void placing.then(() => updateTodo(todo.id, { date: prevDate })); },
    });
  }

  function togglePlan() {
    setPickedId(null);
    if (planVisible) { setPlanOpen(false); return; }
    setPanelOpen(false);
    setPlanOpen(true);
  }

  function handleDayClick(dateStr: string) {
    // 배치할 할 일을 골라 둔 상태면 그 날로 옮김
    if (pickedTodo) { placeTodo(pickedTodo, dateStr); return; }
    setPlanOpen(false);
    if (selectedDate === dateStr && panelOpen) setPanelOpen(false);
    else { setSelectedDate(dateStr); setPanelOpen(true); }
  }

  function openEdit(todo: Todo) { setEditTodo(todo); setShowModal(true); }
  function closeModal() { setShowModal(false); setEditTodo(undefined); }
  function openNewTodoDetail(categoryId: string | null, subcategoryId: string | null, title: string) {
    setNewTodoDefaults({ categoryId, subcategoryId, title });
    setEditTodo(undefined);
    setShowModal(true);
  }

  function ddayLabel(targetDate: string): string {
    const diff = differenceInCalendarDays(parseISO(targetDate), new Date());
    if (diff === 0) return 'D-Day';
    if (diff > 0) return `D-${diff}`;
    return `D+${Math.abs(diff)}`;
  }

  // 할 일에 "D-Day로 표시" 체크를 하면 여기서 가상 D-Day로 합쳐져서 항상 자동으로 동기화됨
  // (마감일이 있으면 마감일, 없으면 작업 날짜를 기준일로 사용)
  const allDdays = [...ddays, ...todoDdays(todos, todayStr)].sort((a, b) => a.targetDate.localeCompare(b.targetDate));
  // 위쪽 위젯에는 지나간 D-Day는 숨기고, "D-Day" 제목을 누르면 지나간 것까지 전체를 보여줌
  const upcomingDdays = allDdays.filter(d => differenceInCalendarDays(parseISO(d.targetDate), new Date()) >= 0);
  // 선택한 날이 기준일인 D-Day (날짜 패널의 할 일 목록 맨 위에 일정과 함께 보여줌)
  const selectedDdays = allDdays.filter(d => d.targetDate === selectedDate);

  // 할 일에서 연동된 D-Day는 원래 할 일 편집 화면으로, 직접 만든 D-Day는 D-Day 수정 화면으로
  function openDday(d: DDay) {
    if (d.fromTodoId) {
      const todo = todos.find(t => t.id === d.fromTodoId);
      if (todo) openEdit(todo);
    } else {
      setDdayModalState({ dday: d });
    }
  }

  // 한 번 눌러 지우는 대신 5초 동안 되돌릴 수 있음 (할 일에서 온 D-Day는 표시만 끔)
  function removeDday(d: DDay) {
    if (d.fromTodoId) {
      const todoId = d.fromTodoId;
      const off = updateTodo(todoId, { isDday: false });
      showToast(`'${shortTitle(d.title)}'의 D-Day 표시를 껐어요`, 'info', 5000, {
        label: '되돌리기', onClick: () => { void off.then(() => updateTodo(todoId, { isDday: true })); },
      });
    } else {
      deleteWithUndo('dday', d.id, d.title, () => deleteDDay(d.id));
    }
  }

  // 홈 화면에서: 저장소로 다시 보내거나 다른 날짜로 옮기기
  function getTodoActions(todo: Todo) {
    return (
      <>
        <button
          onClick={e => { e.stopPropagation(); updateTodo(todo.id, { date: null }); }}
          className="row-action"
          title="저장소로 다시 보내기 (날짜 없이 보관)"
        >
          <Undo2 size={11} />
          저장소로
        </button>
        <MoveToDateButton todo={todo} onMove={date => updateTodo(todo.id, { date })} />
      </>
    );
  }

  // 선택한 날의 할 일을 카테고리별로 나눠서 보여줌 (카테고리 이름이 목록 사이에 끼워짐)
  function renderDayGroups() {
    if (selectedTodos.length === 0 && selectedSchedules.length === 0 && selectedDdays.length === 0) {
      return (
        <div className="flex flex-col items-center text-center pt-14">
          <div className="w-11 h-11 rounded-xl bg-gray-100 dark:bg-gray-800 flex items-center justify-center mb-3">
            <Check size={20} className="text-gray-500 dark:text-gray-400" />
          </div>
          <p className="text-sm font-medium text-gray-600 dark:text-gray-300">이 날은 비어 있어요</p>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">아래 입력창에 할 일을 적거나, 위의 "일정"으로 약속을 추가하세요</p>
        </div>
      );
    }
    return (
      <div className="space-y-5">
        {selectedDdays.length > 0 && (
          <section>
            <div className="flex items-center gap-2 mb-2 px-0.5">
              <Flag size={13} className="text-leaf-600 dark:text-leaf-400 flex-shrink-0" />
              <span className="text-xs font-semibold text-gray-700 dark:text-gray-200">D-Day</span>
              <span className="count-pill">{selectedDdays.length}</span>
            </div>
            <div className="rounded-xl surface divide-y divide-gray-100 dark:divide-gray-800/80">
              {selectedDdays.map(d => (
                <div
                  key={d.id}
                  onClick={() => openDday(d)}
                  className="flex items-center gap-3 px-3 py-2.5 cursor-pointer group first:rounded-t-xl last:rounded-b-xl hover:bg-gray-50 dark:hover:bg-gray-800/40 transition-colors"
                >
                  <span className="w-1 self-stretch rounded-full bg-leaf-500 flex-shrink-0" />
                  <span className="flex-shrink-0 min-w-[44px] text-xs font-bold tabular-nums text-leaf-700 dark:text-leaf-300">{ddayLabel(d.targetDate)}</span>
                  <span className="flex-1 min-w-0 text-sm text-gray-900 dark:text-gray-100 truncate">{d.title}</span>
                  {d.fromTodoId && (
                    <span title="할 일에서 연동됨" className="flex-shrink-0 text-gray-300 dark:text-gray-600">
                      <Link2 size={12} />
                    </span>
                  )}
                  <button
                    onClick={e => { e.stopPropagation(); removeDday(d); }}
                    aria-label="D-Day 삭제"
                    className="tap-wide flex-shrink-0 opacity-60 can-hover:opacity-0 group-hover:opacity-100 text-gray-500 dark:text-gray-400 hover:text-red-600 transition-all"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
        {selectedSchedules.length > 0 && (
          <section>
            <div className="flex items-center gap-2 mb-2 px-0.5">
              <CalendarClock size={13} className="text-blue-500 flex-shrink-0" />
              <span className="text-xs font-semibold text-gray-700 dark:text-gray-200">일정</span>
              <span className="count-pill">{selectedSchedules.length}</span>
            </div>
            <div className="rounded-xl surface divide-y divide-gray-100 dark:divide-gray-800/80">
              {selectedSchedules.map(s => (
                <div
                  key={s.id}
                  onClick={() => setScheduleModalState({ schedule: s })}
                  className={`flex items-center gap-3 px-3 py-2.5 cursor-pointer group first:rounded-t-xl last:rounded-b-xl hover:bg-gray-50 dark:hover:bg-gray-800/40 transition-colors ${s.completed ? 'opacity-60' : ''}`}
                >
                  <ScheduleCheck schedule={s} />
                  <span className="flex-shrink-0 w-11 text-xs font-semibold leading-tight tabular-nums text-blue-600 dark:text-blue-300">
                    {isMultiDay(s) ? '기간' : s.startTime ?? '종일'}
                    {!isMultiDay(s) && s.endTime && timeRangeLabel(s.startTime, s.endTime).includes('~') && (
                      <span className="block text-10.5px font-normal text-blue-400">~{s.endTime}</span>
                    )}
                  </span>
                  <span className={`flex-1 min-w-0 text-sm truncate ${s.completed ? 'line-through text-gray-500 dark:text-gray-400' : 'text-gray-900 dark:text-gray-100'}`}>{s.title}</span>
                  {isMultiDay(s) && <span className="flex-shrink-0 text-11px tabular-nums text-gray-500 dark:text-gray-400">{format(parseISO(s.date), 'M/d')}~{format(parseISO(scheduleEndDate(s)), 'M/d')}</span>}
                  {s.seriesId && <Repeat size={12} className="flex-shrink-0 text-blue-300 dark:text-blue-700" aria-label="반복 일정" />}
                  <ScheduleDeleteButton schedule={s}
                    className="tap-wide flex-shrink-0 opacity-60 can-hover:opacity-0 group-hover:opacity-100 text-gray-500 dark:text-gray-400 hover:text-red-600 transition-all" />
                </div>
              ))}
            </div>
          </section>
        )}
        <CategoryTodoGroups todos={selectedTodos} onEdit={openEdit} getActions={getTodoActions} />
      </div>
    );
  }

  // 선택한 날 패널의 머리글 (데스크톱/모바일 공통)
  function renderPanelHeader(compact: boolean) {
    const pct = rate(selectedProgress) ?? 0;
    const isTodaySelected = selectedDate === todayStr;
    return (
      <div className={compact ? 'px-4 pt-4 pb-3 flex-shrink-0' : 'px-6 pt-6 pb-4 flex-shrink-0'}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-gray-500 dark:text-gray-400">
              {format(parseISO(selectedDate), 'EEEE', { locale: ko })}
              {holidayLabel(holidays, selectedDate) && <span className="ml-1.5 text-red-500 dark:text-red-400 font-semibold">{holidayLabel(holidays, selectedDate)}</span>}
              {isTodaySelected && <span className="ml-1.5 text-leaf-600 dark:text-leaf-400 font-semibold">오늘</span>}
            </p>
            <h2 className={`${compact ? 'text-lg' : 'text-22px'} font-bold tracking-[-0.03em] text-gray-900 dark:text-white tabular-nums mt-0.5`}>
              {format(parseISO(selectedDate), 'M월 d일', { locale: ko })}
            </h2>
          </div>
          <div className="flex items-center gap-0.5 -mr-1.5">
            {compact ? (
              <button onClick={() => setScheduleModalState({ defaultDate: selectedDate })} className="btn-secondary h-8 px-2.5 text-13px mr-1">
                <Plus size={14} />
                일정
              </button>
            ) : (
              <button onClick={() => setScheduleModalState({ defaultDate: selectedDate })} aria-label="일정 추가" title="일정 추가" className="btn-icon">
                <CalendarClock size={16} />
              </button>
            )}
            <button onClick={() => setCurrentScreen('calendar')} aria-label="시간표 보기" title="시간표 보기" className="btn-icon">
              <Clock10 size={16} />
            </button>
            <button onClick={() => setPanelOpen(false)} aria-label="닫기" title="닫기" className="btn-icon">
              <X size={17} />
            </button>
          </div>
        </div>
        {selectedProgress.total > 0 && (
          <div className="flex items-center gap-3 mt-3">
            <div className="flex-1 h-1 rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden">
              <div className="h-full rounded-full bg-leaf-500 transition-[width] duration-500" style={{ width: `${pct}%` }} />
            </div>
            <span className="text-xs tabular-nums text-gray-500 dark:text-gray-400">
              <span className="font-semibold text-gray-800 dark:text-gray-200">{selectedProgress.done}</span> / {selectedProgress.total} 완료
            </span>
          </div>
        )}
      </div>
    );
  }

  function renderQuickAdd() {
    return <DayTodoComposer date={selectedDate} onOpenDetail={openNewTodoDetail} />;
  }

  const goalColumn = (inSheet = false) => (
    <>
    {/* 이번달 목표 */}
    <OverviewColumn
      inSheet={inSheet}
      icon={<Target size={15} className="text-leaf-600 dark:text-leaf-400 flex-shrink-0" />}
      title={`${format(viewMonth, 'M월')} 목표`}
      help={GUIDES.goal}
      onTitleClick={inSheet ? undefined : () => setOverviewSheet('goal')}
      titleHint="창으로 크게 열기"
      onClose={inSheet ? () => setOverviewSheet(null) : undefined}
      meta={monthGoals.length > 0 && <span className="count-pill">{completedGoals}/{monthGoals.length}</span>}
      onAdd={() => setGoalModalState({})}
      addLabel="목표 추가"
      emptyText="이번 달에 이루고 싶은 것을 적어보세요"
      isEmpty={monthGoals.length === 0}
    >
      {monthGoals.map(g => (
        <div key={g.id} className="ov-row flex items-center gap-2.5 group py-0.5">
          <button onClick={() => toggleMonthlyGoal(g.id)}
            aria-label={g.completed ? '완료 취소' : '완료 처리'}
            className={`tap-wide flex-shrink-0 w-4 h-4 rounded-full border-[1.5px] flex items-center justify-center transition-colors ${
              g.completed ? 'bg-leaf-600 border-leaf-600 dark:bg-leaf-500 dark:border-leaf-500' : 'border-gray-400 dark:border-gray-500 hover:border-leaf-500'
            }`}>
            {g.completed && <Check size={10} className="text-white" strokeWidth={3.2} />}
          </button>
          <button
            onClick={() => setGoalModalState({ goal: g })}
            title="눌러서 수정"
            className={`tap-tall flex-1 min-w-0 truncate text-left text-13px hover:text-leaf-700 dark:hover:text-leaf-300 transition-colors ${g.completed ? 'line-through text-gray-500 dark:text-gray-400' : 'text-gray-800 dark:text-gray-200'}`}
          >
            {g.title}
          </button>
          <button onClick={() => deleteWithUndo('goal', g.id, g.title, () => deleteMonthlyGoal(g.id))} aria-label="목표 삭제"
            className="tap-wide p-1.5 -m-1.5 opacity-60 can-hover:opacity-0 group-hover:opacity-100 text-gray-500 dark:text-gray-400 hover:text-red-600 transition-all">
            <X size={13} />
          </button>
        </div>
      ))}
    </OverviewColumn>

    </>
  );
  const ddayColumn = (inSheet = false) => (
    <>
    {/* D-Day */}
    <OverviewColumn
      inSheet={inSheet}
      icon={<Flag size={14} className="text-leaf-600 dark:text-leaf-400 flex-shrink-0" />}
      title="D-Day"
      help={GUIDES.dday}
      onTitleClick={() => setShowDdayListModal(true)}
      titleHint="창으로 크게 열기 (지난 D-Day까지 전체)"
      onClose={inSheet ? () => setOverviewSheet(null) : undefined}
      onAdd={() => setDdayModalState({})}
      addLabel="D-Day 추가"
      emptyText="다가오는 날을 등록해 카운트다운하세요"
      isEmpty={upcomingDdays.length === 0}
    >
      {upcomingDdays.map(d => (
        <div key={d.id} className="ov-row flex items-center gap-2.5 group py-0.5">
          <span className={`flex-shrink-0 text-11px font-bold tabular-nums px-1.5 py-0.5 rounded-md min-w-[46px] text-center ${
            ddayLabel(d.targetDate) === 'D-Day'
              ? 'bg-leaf-600 text-white'
              : 'bg-leaf-50 dark:bg-leaf-900/30 text-leaf-700 dark:text-leaf-300'
          }`}>
            {ddayLabel(d.targetDate)}
          </span>
          <span className="flex-1 min-w-0 text-13px text-gray-800 dark:text-gray-200 truncate">{d.title}</span>
          {d.fromTodoId && (
            <span title="할 일에서 연동됨" className="flex-shrink-0 text-gray-300 dark:text-gray-600">
              <Link2 size={11} />
            </span>
          )}
          <span className="flex-shrink-0 text-11px tabular-nums text-gray-500 dark:text-gray-400 hidden sm:inline">{format(parseISO(d.targetDate), 'M/d')}</span>
          <button onClick={() => removeDday(d)} aria-label="D-Day 삭제"
            className="tap-wide p-1.5 -m-1.5 opacity-60 can-hover:opacity-0 group-hover:opacity-100 text-gray-500 dark:text-gray-400 hover:text-red-600 transition-all">
            <Trash2 size={12} />
          </button>
        </div>
      ))}
    </OverviewColumn>

    </>
  );
  const scheduleColumn = (inSheet = false) => (
    <>
    {/* 일정 (날짜/시간이 정해진 이벤트 - 할 일과 별개로 관리) */}
    <OverviewColumn
      inSheet={inSheet}
      icon={<CalendarClock size={14} className="text-blue-500 flex-shrink-0" />}
      title={`${format(viewMonth, 'M월')} 일정`}
      help={GUIDES.schedule}
      onTitleClick={inSheet ? undefined : () => setOverviewSheet('schedule')}
      titleHint="창으로 크게 열기"
      accent="blue"
      onClose={inSheet ? () => setOverviewSheet(null) : undefined}
      meta={monthSchedules.length > 0 && <span className="count-pill">{monthSchedules.length}</span>}
      onAdd={() => setScheduleModalState({ defaultDate: format(new Date(), 'yyyy-MM-dd') })}
      addLabel="일정 추가"
      emptyText={monthDoneSchedules > 0 ? '남은 일정을 모두 끝냈어요' : '약속이나 회의처럼 시간이 정해진 일을 추가하세요'}
      isEmpty={monthSchedules.length === 0}
      footer={monthDoneSchedules > 0 && (
        <p className={`flex-shrink-0 pt-1.5 text-11px text-gray-500 dark:text-gray-400 ${inSheet ? 'text-12px pt-3' : ''}`}>
          완료한 일정 {monthDoneSchedules}개는 달력 칸에 흐리게 남아 있어요
        </p>
      )}
    >
      {monthSchedules.map(s => (
        <div key={s.id} className="ov-row flex items-center gap-2.5 group cursor-pointer py-0.5" onClick={() => setScheduleModalState({ schedule: s })}>
          <ScheduleCheck schedule={s} size="sm" />
          <span className="flex-shrink-0 text-11px font-semibold tabular-nums px-1.5 py-0.5 rounded-md min-w-[40px] text-center bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300">
            {format(parseISO(s.date), 'M/d')}{isMultiDay(s) && `~${format(parseISO(scheduleEndDate(s)), 'M/d')}`}
          </span>
          <span title={s.title} className="flex-1 min-w-0 text-13px text-gray-800 dark:text-gray-200 truncate group-hover:text-gray-950 dark:group-hover:text-white">{s.title}</span>
          {s.seriesId && <Repeat size={11} className="flex-shrink-0 text-blue-300 dark:text-blue-700" aria-label="반복 일정" />}
          {/* 요약 칸에서는 시작 시각만, 칸이 좁으면(날짜 창을 연 때 등) 시각은 빼고 제목을 살림. 팝업 창에서는 전체 */}
          {s.startTime && (
            <span className={`flex-shrink-0 text-11px tabular-nums text-gray-500 dark:text-gray-400 ${inSheet ? '' : 'hidden ov-wide:inline'}`} title={timeRangeLabel(s.startTime, s.endTime)}>
              {inSheet ? timeRangeLabel(s.startTime, s.endTime) : s.startTime}
            </span>
          )}
          <ScheduleDeleteButton schedule={s} size={12}
            className="tap-wide p-1.5 -m-1.5 opacity-60 can-hover:opacity-0 group-hover:opacity-100 text-gray-500 dark:text-gray-400 hover:text-red-600 transition-all" />
        </div>
      ))}
    </OverviewColumn>
    </>
  );

  const navBtn = 'btn-icon w-8 h-8';

  return (
    <div data-calendar-root className="min-h-screen h-auto md:h-screen md:overflow-hidden pb-[62px] lg:pb-0 flex flex-col lg:flex-row">

      {/* ── 달력 + 요약 영역 (모바일은 화면에 억지로 끼워 맞추지 않고 자연스럽게 스크롤) ── */}
      {/* 노트북처럼 화면 세로 길이가 짧을 때 목표/D-Day 카드 + 달력의 최소 높이 합이 화면을 넘으면
          예전엔 md:overflow-hidden 때문에 달력 아래쪽이 그냥 잘려서 안 보였음.
          내용이 넘칠 때는 이 영역 자체가 스크롤되도록 해서 "잘려 보이는" 대신 스크롤로 다 볼 수 있게 함 */}
      {/* 폰(md 미만)은 화면 전체가 스크롤되므로 여기에 스크롤 상자를 만들지 않음 (만들면 요일 줄 sticky가 이 상자에 붙어 화면 위에 고정되지 않음) */}
      <div data-calendar-scroller className="flex-1 flex flex-col min-w-0 overflow-x-clip md:overflow-y-auto md:overflow-x-hidden">

        {/* 주간 보기는 화면 높이에 맞추고 카드 안에서 스크롤. 월 달력은 할 일이 많으면 칸이 길어지므로
            이 영역이 줄어들지 않게 두고 바깥(data-calendar-scroller)이 스크롤됨 */}
        <div className={`flex-1 flex flex-col px-4 sm:px-6 xl:px-8 pt-5 sm:pt-7 pb-4 ${calView === 'month' ? '' : 'md:min-h-0'}`}>

          {/* ── 머리글: 월 이동 + 보기 전환 + 공지/리포트 (폰·태블릿은 앱처럼 큰 제목 한 줄) ── */}
          {!isDesktop ? (
            <MobileCalendarHeader
              title={calView === 'month'
                ? format(viewMonth, viewMonth.getFullYear() === new Date().getFullYear() ? 'M월' : 'yyyy년 M월', { locale: ko })
                : weekRangeTitle(startOfWeek(weekRef, { weekStartsOn: 0 }), endOfWeek(weekRef, { weekStartsOn: 0 }))}
              view={calView} onView={setCalView}
              prevLabel={calView === 'month' ? '이전 달' : '이전 주'} nextLabel={calView === 'month' ? '다음 달' : '다음 주'}
              onPrev={() => calView === 'month' ? setViewMonth(m => subMonths(m, 1)) : setWeekRef(w => subWeeks(w, 1))}
              onNext={() => calView === 'month' ? setViewMonth(m => addMonths(m, 1)) : setWeekRef(w => addWeeks(w, 1))}
              onToday={() => { setViewMonth(new Date()); setWeekRef(new Date()); setSelectedDate(todayStr); setPanelOpen(true); }}
              hasOverdue={overdueTodos.length > 0} onOverdue={() => setShowOverdue(true)}
              hasUnreadNotice={hasUnreadNotice} onNotice={openNotice}
            />
          ) : (
          <header className="flex-shrink-0 flex flex-wrap items-center justify-between gap-x-4 gap-y-3 mb-5">
            <div className="flex items-center gap-2">
              {calView === 'month' ? (
                <h1 className="page-title tabular-nums min-w-[136px] sm:min-w-[150px]">
                  {format(viewMonth, 'yyyy년 M월', { locale: ko })}
                </h1>
              ) : (
                <h1 className="page-title tabular-nums min-w-[136px] sm:min-w-[150px]">
                  {format(startOfWeek(weekRef, { weekStartsOn: 0 }), 'M.d')} – {format(endOfWeek(weekRef, { weekStartsOn: 0 }), 'M.d')}
                </h1>
              )}
              <div className="flex items-center">
                <button
                  onClick={() => calView === 'month' ? setViewMonth(m => subMonths(m, 1)) : setWeekRef(w => subWeeks(w, 1))}
                  aria-label={calView === 'month' ? '이전 달' : '이전 주'} className={navBtn}>
                  <ChevronLeft size={18} />
                </button>
                <button
                  onClick={() => calView === 'month' ? setViewMonth(m => addMonths(m, 1)) : setWeekRef(w => addWeeks(w, 1))}
                  aria-label={calView === 'month' ? '다음 달' : '다음 주'} className={navBtn}>
                  <ChevronRight size={18} />
                </button>
              </div>
              <button onClick={() => { setViewMonth(new Date()); setWeekRef(new Date()); setSelectedDate(todayStr); setPlanOpen(false); setPickedId(null); setPanelOpen(true); }}
                className="btn-secondary h-8 px-3 text-13px">
                오늘
              </button>
            </div>

            <div className="flex items-center gap-2">
              {/* 월/주(/타임박스) 전환 */}
              <CalendarViewTabs value={calView} onChange={setCalView} />
              {/* 저장소·밀린 할 일을 날짜로 나누기 (컴퓨터·큰 태블릿만: 끌어다 놓을 칸이 넉넉해야 함) */}
              {isDesktop && (
                <button onClick={togglePlan} aria-pressed={planVisible} title="저장소·밀린 할 일을 날짜 칸으로 옮기기"
                  className={`btn-secondary h-8 px-3 text-13px ${planVisible ? '!bg-leaf-50 dark:!bg-leaf-900/30 !text-leaf-800 dark:!text-leaf-200 !ring-leaf-300 dark:!ring-leaf-700' : ''}`}>
                  <CalendarPlus size={15} />
                  할 일 배치
                </button>
              )}
              <button onClick={() => setShowOverdue(true)} aria-label="밀린 할 일" title="지난 날짜에 못 끝낸 할 일 정리하기"
                className={`btn-secondary relative h-8 w-8 sm:w-auto sm:px-3 text-13px ${
                  overdueTodos.length > 0 ? '!text-amber-700 dark:!text-amber-400 !ring-amber-200 dark:!ring-amber-800/70' : ''
                }`}>
                <AlertCircle size={15} />
                <span className="hidden sm:inline">밀린 일</span>
                {overdueTodos.length > 0 && <span className="hidden sm:inline tabular-nums font-semibold">{overdueTodos.length}</span>}
                {/* 모바일은 아이콘만: 개수는 모서리 배지로 */}
                {overdueTodos.length > 0 && (
                  <span className="sm:hidden absolute -top-1.5 -right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-white text-9px leading-4 font-bold text-center tabular-nums ring-2 ring-gray-50 dark:ring-gray-950">
                    {overdueTodos.length > 99 ? '99+' : overdueTodos.length}
                  </span>
                )}
              </button>
              <button onClick={openSearch} aria-label="검색" title="검색" className="lg:hidden btn-secondary w-8 h-8">
                <Search size={15} />
              </button>
              {/* 폰·태블릿은 핵심만: 공지는 새 공지가 있을 때만 보이고, 평소엔 설정 > 도움 · 의견에서 봄 */}
              <button onClick={openNotice} aria-label="공지사항" title="공지사항" className={`btn-secondary relative w-8 h-8 ${hasUnreadNotice ? '' : 'hidden lg:inline-flex'}`}>
                <Megaphone size={15} />
                {hasUnreadNotice && (
                  <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-red-500 ring-2 ring-gray-50 dark:ring-gray-950" />
                )}
              </button>
              {/* 성취 리포트(통계)는 컴퓨터에서만. 폰·태블릿은 설정 > 도움 · 의견 */}
              <button onClick={() => setShowAchievement(true)} className="hidden lg:inline-flex btn-secondary h-8 px-3 text-13px">
                <BarChart3 size={15} className="text-leaf-600 dark:text-leaf-400" />
                <span>성취 리포트</span>
              </button>
            </div>
          </header>
          )}

          {/* ── 이번 달 요약: 목표 / D-Day / 일정 (컴퓨터만. 폰·태블릿은 달력이 바로 보이게 요약을 두지 않음) ── */}
          {isDesktop && (
            /* 컴퓨터: 한 장의 면을 세 칸으로 나눠 펼쳐 둠 */
            <section className="flex-shrink-0 grid grid-cols-3 rounded-xl surface divide-x divide-gray-100 dark:divide-gray-800 mb-4">
              {goalColumn()}
              {ddayColumn()}
              {scheduleColumn()}
            </section>
          )}

          {/* ── 달력 / 주간 카드 ── */}
          {calView === 'month' ? (
            <MonthGrid
              days={days} viewMonth={viewMonth} todayStr={todayStr} selectedDate={selectedDate} panelOpen={panelOpen}
              todos={calendarTodos} ddays={allDdays} schedules={schedules} categories={categories} subcategories={subcategories}
              holidays={holidays} textSize={settings.calendarTextSize} onDayClick={handleDayClick}
              dropDate={dateDrag.drag?.date ?? null} placing={!!pickedTodo || !!dateDrag.drag}
            />
          ) : isPhone ? (
            /* ── 폰 주간 보기: 7칸으로 나누면 제목이 한두 글자씩 잘려서, 날짜별로 위아래로 쌓은 목록으로 ── */
            <div className="rounded-xl surface divide-y divide-gray-100 dark:divide-gray-800" aria-label="이번 주 목록">
              {weekDays.map(day => {
                const dateStr = format(day, 'yyyy-MM-dd');
                const dayTodos = calendarTodos.filter(t => t.date === dateStr);
                const dayCount = progressOf(dayTodos);
                const dayDdayList = allDdays.filter(d => d.targetDate === dateStr);
                const daySchedules = schedules.filter(sc => scheduleOnDate(sc, dateStr))
                  .sort((a, b) => Number(isMultiDay(b)) - Number(isMultiDay(a)) || (a.startTime ?? '').localeCompare(b.startTime ?? ''));
                const dow = day.getDay();
                const isToday = dateStr === todayStr;
                const holiday = holidayLabel(holidays, dateStr);
                const empty = dayTodos.length === 0 && daySchedules.length === 0 && dayDdayList.length === 0;
                return (
                  // 새 폰 홈과 같은 크기: 한 줄 44px 이상, 체크와 추가 버튼도 누르는 곳 44px
                  <div key={dateStr} className={`flex gap-2 pl-3 pr-2 py-1.5 ${isToday ? 'bg-leaf-50/60 dark:bg-leaf-900/15' : ''}`}>
                    <button onClick={() => handleDayClick(dateStr)} aria-label={`${format(day, 'M월 d일 EEEE', { locale: ko })} 열기`}
                      className="w-11 min-h-[44px] flex-shrink-0 self-start flex flex-col items-center pt-1.5 pb-1">
                      <span className={`text-11px font-semibold ${dow === 0 || holiday ? 'text-red-500 dark:text-red-400' : dow === 6 ? 'text-blue-500 dark:text-blue-400' : 'text-gray-500 dark:text-gray-400'}`}>{DAY_LABELS[dow]}</span>
                      <span className={`mt-0.5 w-8 h-8 flex items-center justify-center rounded-full text-base font-bold tabular-nums ${
                        isToday ? 'bg-leaf-600 text-white' : weekdayTone(holiday ? 0 : dow)
                      }`}>{format(day, 'd')}</span>
                      {dayCount.total > 0 && <span className="mt-1 text-11px tabular-nums text-gray-500 dark:text-gray-400">{dayCount.done}/{dayCount.total}</span>}
                    </button>
                    <div className="flex-1 min-w-0">
                      {holiday && <p className="pt-2 text-12px font-medium text-red-500 dark:text-red-400 truncate">{holiday}</p>}
                      {dayDdayList.map(d => (
                        <button key={`dday-${d.id}`} onClick={() => openDday(d)} className="w-full min-h-[44px] flex items-center gap-2 text-left text-15px text-gray-800 dark:text-gray-100">
                          <Flag size={14} className="flex-shrink-0 text-leaf-600 dark:text-leaf-400" />
                          <span className="truncate font-medium">{d.title}</span>
                        </button>
                      ))}
                      {daySchedules.map(sc => (
                        <div key={`sch-${sc.id}`} className="flex items-center gap-2.5 min-h-[44px]">
                          <ScheduleCheck schedule={sc} />
                          <button onClick={() => setScheduleModalState({ schedule: sc })} className="flex-1 min-w-0 min-h-[44px] flex items-center gap-1.5 text-left">
                            <span className="flex-shrink-0 text-13px tabular-nums font-semibold text-blue-500 dark:text-blue-400">
                              {isMultiDay(sc) ? '기간' : sc.startTime ? timeRangeLabel(sc.startTime, sc.endTime) : '종일'}
                            </span>
                            <span className={`truncate text-15px ${sc.completed ? 'line-through text-gray-500 dark:text-gray-400' : 'text-gray-800 dark:text-gray-100'}`}>{sc.title}</span>
                          </button>
                        </div>
                      ))}
                      {dayTodos.map(todo => {
                        const cat = categories.find(c => c.id === todo.categoryId);
                        return (
                          <div key={todo.id} className="flex items-center min-h-[44px]">
                            <button onClick={() => toggleTodo(todo.id)} aria-label={todo.completed ? `${todo.title} 완료 취소` : `${todo.title} 완료`} aria-pressed={todo.completed}
                              className="flex-shrink-0 w-11 h-11 -ml-3 flex items-center justify-center">
                              <span className={`w-5 h-5 rounded-md border-2 flex items-center justify-center transition-colors ${
                                todo.completed ? 'bg-leaf-600 border-leaf-600' : 'border-gray-400 dark:border-gray-500'
                              }`}>
                                {todo.completed && <Check size={12} className="text-white" strokeWidth={3.2} />}
                              </span>
                            </button>
                            <button onClick={() => openEdit(todo)} className="flex-1 min-w-0 min-h-[44px] flex items-center gap-1.5 text-left">
                              <span className={`truncate text-15px ${todo.completed || todo.skipped ? 'line-through text-gray-500 dark:text-gray-400' : 'text-gray-800 dark:text-gray-100'}`}>{todo.title}</span>
                              {cat && <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ backgroundColor: cat.color }} aria-hidden />}
                            </button>
                          </div>
                        );
                      })}
                      {empty && (
                        <button onClick={() => handleDayClick(dateStr)} className="w-full min-h-[44px] text-left text-sm text-gray-500 dark:text-gray-400">비어 있어요</button>
                      )}
                    </div>
                    <button onClick={() => handleDayClick(dateStr)} aria-label={`${format(day, 'M월 d일')}에 추가`}
                      className="m-icon-btn self-start">
                      <Plus size={20} />
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            /* ── 주간 뷰 (인라인) ── */
            <div className="rounded-xl surface overflow-hidden flex flex-col flex-1 md:min-h-0">
              <div className="flex-1 overflow-auto p-2">
                <div className="grid grid-cols-7 gap-1.5 h-full" style={{ minHeight: '260px' }}>
                  {eachDayOfInterval({
                    start: startOfWeek(weekRef, { weekStartsOn: 0 }),
                    end: endOfWeek(weekRef, { weekStartsOn: 0 }),
                  }).map(day => {
                    const dateStr = format(day, 'yyyy-MM-dd');
                    const dayTodos = calendarTodos.filter(t => t.date === dateStr);
                    const dayCount = progressOf(dayTodos);
                    const dow = day.getDay();
                    const isToday = dateFnsIsToday(day);
                    const holiday = holidayLabel(holidays, dateStr);
                    const isDrop = dateDrag.drag?.date === dateStr;
                    return (
                      <div key={dateStr} data-drop-date={dateStr}
                        // 할 일 배치에서 할 일을 골라 둔 상태면 칸 어디를 눌러도 그 날로 옮김 (안의 체크 등은 막음)
                        onClickCapture={pickedTodo ? e => { e.stopPropagation(); e.preventDefault(); placeTodo(pickedTodo, dateStr); } : undefined}
                        className={`flex flex-col rounded-xl p-2 transition-colors ${
                          isDrop
                            ? 'bg-leaf-100 dark:bg-leaf-900/50 ring-2 ring-leaf-600 dark:ring-leaf-400'
                            : isToday
                              ? 'bg-leaf-50 dark:bg-leaf-900/25 ring-1 ring-leaf-500 dark:ring-leaf-400'
                              : 'bg-gray-50 dark:bg-gray-800/40'
                        } ${pickedTodo && !isDrop ? 'cursor-copy hover:ring-2 hover:ring-leaf-400' : ''}`}
                      >
                        <div className="mb-2 flex-shrink-0 px-0.5">
                          <p className={`text-11px font-semibold ${dow === 0 ? 'text-red-500' : dow === 6 ? 'text-blue-500' : 'text-gray-500 dark:text-gray-400'}`}>{DAY_LABELS[dow]}</p>
                          <div className="flex items-baseline justify-between">
                            <p className={`text-lg font-bold tabular-nums leading-tight ${isToday ? 'text-leaf-700 dark:text-leaf-300' : weekdayTone(holiday ? 0 : dow)}`}>{format(day, 'd')}</p>
                            {dayCount.total > 0 && (
                              <p className="text-10px tabular-nums text-gray-500 dark:text-gray-400">{dayCount.done}/{dayCount.total}</p>
                            )}
                          </div>
                          {holiday && <p className="text-10px font-medium text-red-500 dark:text-red-400 truncate" title={holiday}>{holiday}</p>}
                        </div>
                        <div className="flex-1 space-y-1.5 overflow-y-auto scrollbar-thin">
                          {/* 월간 보기처럼 D-Day·일정도 함께 */}
                          {allDdays.filter(d => d.targetDate === dateStr).map(d => (
                            <p key={`dday-${d.id}`} title={d.title} className="flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-leaf-100 dark:bg-leaf-900/60 text-12px font-semibold text-leaf-800 dark:text-leaf-100">
                              <Flag size={10} className="flex-shrink-0" /><span className="truncate">{d.title}</span>
                            </p>
                          ))}
                          {schedules.filter(sc => scheduleOnDate(sc, dateStr)).sort((a, b) => Number(isMultiDay(b)) - Number(isMultiDay(a)) || (a.startTime ?? '').localeCompare(b.startTime ?? '')).map(sc => (
                            // 칸이 좁아도 제목이 먼저 보이게: 제목(좁으면 두 줄까지), 시간은 그 아래 작은 줄 (예전엔 시간이 앞에 붙어 제목이 밀려 사라짐)
                            <div key={`sch-${sc.id}`} title={sc.title}
                              className={`px-1.5 py-0.5 rounded-md ${sc.completed
                                ? 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400'
                                : isMultiDay(sc) ? 'bg-blue-100 text-blue-900 dark:bg-blue-800/70 dark:text-blue-50' : 'bg-blue-50 text-blue-800 dark:bg-blue-900/50 dark:text-blue-100'}`}>
                              <p className={`line-clamp-2 break-words text-12px font-medium leading-snug ${sc.completed ? 'line-through' : ''}`}>{sc.title}</p>
                              {sc.startTime && !isMultiDay(sc) && <p className="text-11px tabular-nums opacity-75">{timeRangeLabel(sc.startTime, sc.endTime)}</p>}
                            </div>
                          ))}
                          {dayTodos.map(todo => (
                            <div key={todo.id}
                              className="flex items-start gap-1.5 cursor-pointer group"
                              onClick={() => toggleTodo(todo.id)}
                            >
                              <div className={`flex-shrink-0 mt-[3px] w-3.5 h-3.5 rounded-[4px] border-[1.5px] flex items-center justify-center transition-colors ${
                                todo.completed ? 'bg-leaf-600 border-leaf-600' : 'border-gray-400 dark:border-gray-500 group-hover:border-leaf-500'
                              }`}>
                                {todo.completed && <Check size={9} className="text-white" strokeWidth={3.5} />}
                              </div>
                              <span className={`text-12.5px leading-snug break-words ${
                                todo.completed || todo.skipped ? 'line-through text-gray-500 dark:text-gray-400' : 'text-gray-800 dark:text-gray-100'
                              }`}>{todo.title}</span>
                            </div>
                          ))}
                        </div>
                        {weekAddDate === dateStr ? (
                          <div className="mt-1 flex items-center gap-1 flex-shrink-0">
                            <input maxLength={LIMITS.title}
                              autoFocus
                              value={weekAddTitle}
                              onChange={e => setWeekAddTitle(e.target.value)}
                              placeholder="추가..."
                              className="flex-1 min-w-0 text-11px bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-md px-1.5 py-1 focus:outline-none focus:ring-1 focus:ring-leaf-500"
                              onKeyDown={async e => {
                                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                                  const t = weekAddTitle.trim();
                                  if (t) await addTodo({ title: t, completed: false, categoryId: null, subcategoryId: null, date: dateStr, startTime: null, notes: '' });
                                  setWeekAddTitle(''); setWeekAddDate(null);
                                }
                                if (e.key === 'Escape') { setWeekAddDate(null); setWeekAddTitle(''); }
                              }}
                              onBlur={() => { if (!weekAddTitle.trim()) setWeekAddDate(null); }}
                            />
                          </div>
                        ) : (
                          <button
                            onClick={() => { setWeekAddDate(dateStr); setWeekAddTitle(''); }}
                            aria-label="이 날에 할 일 추가"
                            className="mt-1 w-full flex items-center justify-center rounded-md text-gray-400 dark:text-gray-500 hover:text-leaf-600 hover:bg-white dark:hover:bg-gray-800 transition-colors flex-shrink-0 py-1"
                          >
                            <Plus size={12} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

        </div>
      </div>

      {/* ── 오른쪽 패널 (데스크톱): 날짜 창 또는 할 일 배치 창 ── */}
      <div className={`hidden lg:flex flex-col flex-shrink-0 bg-white dark:bg-gray-900 border-l border-gray-200/70 dark:border-gray-800 overflow-hidden transition-all duration-300 ease-in-out relative ${
        panelOpen || planVisible ? 'w-[360px] wide:w-[400px] opacity-100' : 'w-0 opacity-0'
      }`}>
        {planVisible && (
          <PlanPanel
            todayStr={todayStr} tab={planTab} onTabChange={setPlanTab}
            pickedId={pickedTodo?.id ?? null} onPick={t => setPickedId(id => id === t.id ? null : t.id)}
            draggingId={dateDrag.drag?.todo.id ?? null}
            onMouseDragStart={dateDrag.startMouse}
            onTouchDragStart={dateDrag.startTouch}
            consumeClick={dateDrag.consumeClick}
            onClose={() => { setPlanOpen(false); setPickedId(null); }}
          />
        )}
        {panelOpen && !planVisible && isDesktop && (
          <>
            {renderPanelHeader(false)}
            <div className="flex-1 overflow-y-auto scrollbar-thin px-6 pt-1 pb-48">
              {renderDayGroups()}
            </div>
            <div className="absolute bottom-0 left-0 right-0 px-6 pb-5 pt-6 bg-gradient-to-t from-white via-white/90 to-transparent dark:from-gray-900 dark:via-gray-900/90">
              {renderQuickAdd()}
            </div>
          </>
        )}
      </div>

      {/* ── 폰·태블릿: 날짜를 누르면 팝업으로 그날 할 일·일정·D-Day를 보고 바로 추가 ── */}
      {!isDesktop && panelOpen && (
        <MobileDaySheet
          date={selectedDate} todos={selectedTodos} schedules={selectedSchedules} ddays={selectedDdays}
          holiday={holidayLabel(holidays, selectedDate)}
          onEditTodo={openEdit}
          onOpenSchedule={schedule => setScheduleModalState({ schedule })}
          onOpenDday={openDday}
          onTimetable={() => setCurrentScreen('calendar')}
          onClose={() => setPanelOpen(false)}
        />
      )}
      {!isDesktop && <QuickAddFab />}
      {/* 폰·태블릿은 요약 버튼, 컴퓨터는 칸 제목을 누르면 열리는 팝업 */}
      {overviewSheet && (
        <Sheet onClose={() => setOverviewSheet(null)}>
          <div className="pt-3">
            {overviewSheet === 'goal' ? goalColumn(true) : overviewSheet === 'dday' ? ddayColumn(true) : scheduleColumn(true)}
          </div>
        </Sheet>
      )}

      {/* 끌고 있는 할 일: 포인터를 따라다니는 이름표 (놓을 날짜가 있으면 같이) */}
      {dateDrag.drag && (
        <div className="fixed z-[70] pointer-events-none max-w-[240px] rounded-lg bg-gray-900 dark:bg-gray-100 text-white dark:text-gray-900 shadow-lg px-3 py-2 text-12px leading-snug"
          style={{ left: dateDrag.drag.x + 14, top: dateDrag.drag.y + 12 }}>
          <p className="font-semibold truncate">{dateDrag.drag.todo.title}</p>
          <p className="mt-0.5 opacity-75 tabular-nums">
            {dateDrag.drag.date ? `→ ${format(parseISO(dateDrag.drag.date), 'M월 d일 (E)', { locale: ko })}` : '날짜 칸에 놓으세요'}
          </p>
        </div>
      )}

      {showOverdue && (
        <OverdueModal onEdit={openEdit} onClose={() => setShowOverdue(false)} />
      )}
      {showModal && (
        <TodoModal
          todo={editTodo}
          defaultDate={selectedDate}
          defaultCategoryId={newTodoDefaults.categoryId}
          defaultSubcategoryId={newTodoDefaults.subcategoryId}
          defaultTitle={newTodoDefaults.title}
          onClose={closeModal}
        />
      )}
      {showAchievement && <AchievementModal onClose={() => setShowAchievement(false)} />}
      {showNotice && <NoticeModal onClose={() => setShowNotice(false)} />}
      {goalModalState && (
        <GoalModal month={currentMonth} goal={goalModalState.goal} onClose={() => setGoalModalState(null)} />
      )}
      {ddayModalState && <DDayModal dday={ddayModalState.dday} onClose={() => setDdayModalState(null)} />}
      {showDdayListModal && (
        <DDayListModal ddays={allDdays} onDelete={removeDday} onClose={() => setShowDdayListModal(false)} />
      )}
      {scheduleModalState && (
        <ScheduleModal
          schedule={scheduleModalState.schedule}
          defaultDate={scheduleModalState.defaultDate}
          onClose={() => setScheduleModalState(null)}
        />
      )}
    </div>
  );
}
