import { useEffect, useRef, useState } from 'react';
import type React from 'react';
import { createPortal } from 'react-dom';
import { addDays, format, parseISO } from 'date-fns';
import { Archive, CalendarDays, Check, GripVertical, Minus, Sun, Sunrise, Trash2, X } from 'lucide-react';
import { DndContext, PointerSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core';
import type { DragEndEvent } from '@dnd-kit/core';
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { restrictToVerticalAxis } from '@dnd-kit/modifiers';
import { CSS } from '@dnd-kit/utilities';
import { useApp } from '../../context/AppContext';
import { useEscapeKey } from '../../hooks/useEscapeKey';
import { cancelDelete, scheduleDelete, usePendingDeleteIds } from '../../lib/pendingDelete';
import { shortDateLabel, todayKey, tomorrowKey } from '../../lib/timeLabel';
import { timeRangeLabel } from '../../lib/timeRange';
import { dismissToast, showToast } from '../../lib/toast';
import type { Category, Todo } from '../../types';
import MiniMonthPicker from './MiniMonthPicker';
import MobileSheet from './MobileSheet';

const ACTIONS_WIDTH = 168; // 왼쪽으로 밀면 드러나는 버튼 두 개 (84px × 2)
const COMPLETE_AT = 72; // 오른쪽으로 이만큼 밀고 떼면 완료
const REVEAL_AT = 64; // 왼쪽으로 이만큼 밀고 떼면 버튼이 열림
const LONG_PRESS_MS = 450;

function short(title: string) {
  return title.length > 14 ? `${title.slice(0, 14)}…` : title;
}

interface Props {
  todos: Todo[];
  listDate: string | null; // 이 목록의 날짜 (null = 날짜 없는 목록)
  onEdit: (todo: Todo) => void;
  onSelectingChange?: (selecting: boolean) => void; // 여러 개 고르기 모드에 들어가고 나올 때 (화면의 + 버튼 숨기기 등)
}

// 폰 화면의 할 일 목록 (카드 없이 납작한 줄).
// 오른쪽으로 밀면 완료, 왼쪽으로 밀면 내일로·삭제, 길게 누르면 여러 개 고르기
export default function MobileTodoList({ todos: input, listDate, onEdit, onSelectingChange }: Props) {
  const { todos: allTodos, categories, settings, toggleTodo, updateTodo, deleteTodo, deleteTodos, deleteTodoSeries, moveTodoDates, reorderTodos } = useApp();
  const hiddenIds = usePendingDeleteIds();
  const todos = input.filter(t => !hiddenIds.has(t.id));
  const categoryById = new Map(categories.map(c => [c.id, c]));
  const today = todayKey();
  const tomorrow = tomorrowKey();

  const [openId, setOpenId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string> | null>(null); // null = 고르기 모드 아님
  const [seriesDelete, setSeriesDelete] = useState<Todo | null>(null);
  const [pickingDate, setPickingDate] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const selecting = selected !== null;
  const canSort = settings.listSortBy === 'manual';
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  function exitSelect() {
    setSelected(null);
    setConfirmDelete(false);
  }
  useEscapeKey(exitSelect, selecting && !pickingDate);

  const notifySelecting = useRef(onSelectingChange);
  notifySelecting.current = onSelectingChange;
  useEffect(() => {
    notifySelecting.current?.(selecting);
    return () => { if (selecting) notifySelecting.current?.(false); };
  }, [selecting]);

  // 길게 눌러 고르기 모드에 들어간 손가락을 뗄 때 생기는 누름이 방금 고른 줄을 다시 풀지 않게,
  // 손을 뗄 때까지(그리고 잠깐 더)는 줄 누름을 무시함
  const holding = useRef(false);
  function enterSelect(id: string) {
    setOpenId(null);
    setSelected(new Set([id]));
    holding.current = true;
    const release = () => {
      window.removeEventListener('pointerup', release, true);
      window.removeEventListener('pointercancel', release, true);
      setTimeout(() => { holding.current = false; }, 350);
    };
    window.addEventListener('pointerup', release, true);
    window.addEventListener('pointercancel', release, true);
  }

  // 목록에서 사라진 항목은 선택에서도 빼고, 다 사라지면 고르기 모드를 끝냄
  const idsKey = todos.map(t => t.id).join(',');
  useEffect(() => {
    setSelected(prev => {
      if (!prev) return prev;
      const alive = new Set(idsKey ? idsKey.split(',') : []);
      const next = new Set([...prev].filter(id => alive.has(id)));
      return alive.size === 0 ? null : next.size === prev.size ? prev : next;
    });
  }, [idsKey]);

  // 이 목록에서 "다음 날로 미루기"가 뜻하는 날: 지난 날짜 목록이면 오늘, 오늘이면 내일, 그 뒤면 다음 날
  const postpone = !listDate || listDate < today ? { label: '오늘로', date: today }
    : listDate === today ? { label: '내일로', date: tomorrow }
    : { label: '다음 날', date: format(addDays(parseISO(listDate), 1), 'yyyy-MM-dd') };

  function check(todo: Todo) {
    // '안 하기'로 정리한 할 일은 다시 할 일로 되돌림 (예전 목록과 같은 규칙)
    if (todo.skipped) void updateTodo(todo.id, { skipped: false });
    else void toggleTodo(todo.id);
  }

  function moveOne(todo: Todo, date: string) {
    const from = todo.date;
    // 되돌리기는 옮기기 저장이 끝난 뒤에 보냄: 동시에 보내면 늦게 끝난 쪽이 이김
    const moving = updateTodo(todo.id, { date });
    showToast(`'${short(todo.title)}'을(를) ${shortDateLabel(date)}로 옮겼어요`, 'info', 5000, {
      label: '되돌리기', onClick: () => { void moving.then(() => updateTodo(todo.id, { date: from })); },
    });
  }

  function softDelete(todo: Todo) {
    // 다른 앱으로 넘어가면 5초를 기다리지 않고 바로 지우므로, 그때는 되돌리기 알림도 같이 닫음
    // (남겨 두면 눌러도 아무 일이 없는 되돌리기 버튼이 됨)
    let toastId: number | null = null;
    scheduleDelete(todo.id, () => {
      if (toastId !== null) dismissToast(toastId);
      void deleteTodo(todo.id);
    });
    toastId = showToast(`'${short(todo.title)}'을(를) 삭제했어요`, 'info', 5000, {
      label: '되돌리기',
      onClick: () => { if (!cancelDelete(todo.id)) showToast('이미 삭제되어 되돌릴 수 없어요', 'info'); },
    });
  }

  function seriesOf(todo: Todo) {
    return todo.seriesId ? allTodos.filter(t => t.seriesId === todo.seriesId) : [];
  }

  function removeOne(todo: Todo) {
    // 반복으로 만든 할 일은 이것만 / 이후 모두 / 전체 중에 고름
    if (seriesOf(todo).length > 1) setSeriesDelete(todo);
    else softDelete(todo);
  }

  function selectedTodos() {
    return todos.filter(t => selected?.has(t.id));
  }

  async function moveSelected(date: string | null) {
    // 반복으로 만든 할 일은 저장소로 보내지 않음 (밀린 할 일 정리와 같은 규칙)
    const picked = selectedTodos();
    const targets = picked.filter(t => t.date !== date && !(date === null && t.seriesId));
    const skipped = date === null ? picked.filter(t => t.seriesId).length : 0;
    exitSelect();
    setPickingDate(false);
    if (targets.length === 0) {
      if (skipped) showToast('반복 할 일은 저장소로 옮길 수 없어요', 'info');
      return;
    }
    const before = targets.map(t => ({ id: t.id, date: t.date }));
    await moveTodoDates(targets.map(t => ({ id: t.id, date })));
    const where = date ? `${shortDateLabel(date)}로` : '저장소로';
    showToast(`${targets.length}개를 ${where} 옮겼어요${skipped ? ` (반복 할 일 ${skipped}개는 그대로)` : ''}`, 'info', 5000, {
      label: '되돌리기', onClick: () => { void moveTodoDates(before); },
    });
  }

  async function deleteSelected() {
    const ids = selectedTodos().map(t => t.id);
    exitSelect();
    if (ids.length === 0) return;
    await deleteTodos(ids);
    showToast(`${ids.length}개를 삭제했어요`, 'info');
  }

  function toggleSelect(id: string) {
    if (holding.current) return;
    setSelected(prev => {
      const next = new Set(prev ?? []);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setConfirmDelete(false);
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const ids = todos.map(t => t.id);
    void reorderTodos(arrayMove(ids, ids.indexOf(active.id as string), ids.indexOf(over.id as string)));
  }

  const count = selected?.size ?? 0;
  const allSelected = count === todos.length && count > 0;
  const bulkActions: { label: string; icon: React.ReactNode; onClick: () => void; danger?: boolean }[] = [
    { label: '오늘로', icon: <Sun size={20} />, onClick: () => { void moveSelected(today); } },
    { label: '내일로', icon: <Sunrise size={20} />, onClick: () => { void moveSelected(tomorrow); } },
    { label: '날짜', icon: <CalendarDays size={20} />, onClick: () => setPickingDate(true) },
    { label: '저장소', icon: <Archive size={20} />, onClick: () => { void moveSelected(null); } },
    { label: '삭제', icon: <Trash2 size={20} />, onClick: () => setConfirmDelete(true), danger: true },
  ];

  return (
    <>
      {selecting ? (
        <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[restrictToVerticalAxis]} onDragEnd={handleDragEnd}>
          <SortableContext items={todos.map(t => t.id)} strategy={verticalListSortingStrategy}>
            <ul>
              {todos.map(todo => (
                <SelectRow key={todo.id} todo={todo} category={categoryById.get(todo.categoryId ?? '')}
                  selected={selected.has(todo.id)} canSort={canSort} onToggle={() => toggleSelect(todo.id)} />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
      ) : (
        <ul>
          {todos.map(todo => (
            <SwipeRow key={todo.id} todo={todo} category={categoryById.get(todo.categoryId ?? '')}
              open={openId === todo.id} onOpenChange={open => setOpenId(open ? todo.id : null)}
              postponeLabel={postpone.label}
              onCheck={() => check(todo)}
              onTap={() => onEdit(todo)}
              onLongPress={() => enterSelect(todo.id)}
              onPostpone={() => { setOpenId(null); moveOne(todo, postpone.date); }}
              onDelete={() => { setOpenId(null); removeOne(todo); }} />
          ))}
        </ul>
      )}

      {selecting && createPortal(
        <>
          <div className="fixed top-0 inset-x-0 z-[62] bg-white dark:bg-gray-950 border-b border-gray-100 dark:border-gray-800 pt-[env(safe-area-inset-top)]">
            <div className="max-w-lg mx-auto">
              <div className="flex items-center justify-between h-14 px-3">
                <div className="flex items-center">
                  <button type="button" onClick={exitSelect} aria-label="고르기 끝내기" className="m-icon-btn text-gray-900 dark:text-white"><X size={22} /></button>
                  <h2 className="text-xl font-extrabold tracking-tight text-gray-900 dark:text-white tabular-nums" aria-live="polite">{count}개 선택</h2>
                </div>
                <button type="button" onClick={() => setSelected(allSelected ? new Set() : new Set(todos.map(t => t.id)))}
                  className="min-h-[44px] px-3 text-sm font-semibold text-leaf-600 dark:text-leaf-400">{allSelected ? '선택 풀기' : '모두 선택'}</button>
              </div>
              {canSort && <p className="px-5 pb-2 text-13px text-gray-500 dark:text-gray-400">오른쪽 손잡이를 끌면 순서를 바꿀 수 있어요</p>}
            </div>
          </div>
          <div className="fixed bottom-0 inset-x-0 z-[62] bg-gray-900 dark:bg-gray-800 text-gray-50 pb-[env(safe-area-inset-bottom)]">
            {confirmDelete ? (
              <div className="max-w-lg mx-auto flex items-center gap-2 min-h-[76px] px-4" role="alertdialog" aria-label="삭제 확인">
                <p className="flex-1 text-sm font-semibold">{count}개를 삭제할까요? 되돌릴 수 없어요.</p>
                <button type="button" onClick={() => setConfirmDelete(false)} className="min-h-[44px] px-4 rounded-xl text-sm font-semibold bg-white/10">취소</button>
                <button type="button" onClick={() => { void deleteSelected(); }} className="min-h-[44px] px-4 rounded-xl text-sm font-bold bg-[#C23A3A] text-white">삭제</button>
              </div>
            ) : (
              <div className="max-w-lg mx-auto flex px-2 py-2" role="toolbar" aria-label="고른 할 일에 할 동작">
                {bulkActions.map(a => (
                  <button key={a.label} type="button" disabled={count === 0} onClick={a.onClick}
                    className={`flex-1 min-h-[60px] flex flex-col items-center justify-center gap-1 text-xs font-semibold disabled:opacity-35 ${a.danger ? 'text-red-300' : ''}`}>
                    {a.icon}{a.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </>,
        document.body,
      )}

      {pickingDate && createPortal(
        <MobileSheet label="옮길 날짜 고르기" onClose={() => setPickingDate(false)}>
          <p className="px-5 pt-1 pb-3 text-17px font-extrabold text-gray-900 dark:text-white">{count}개를 어느 날로 옮길까요?</p>
          <MiniMonthPicker value={listDate ?? ''} onChange={date => { void moveSelected(date); }} />
        </MobileSheet>,
        document.body,
      )}

      {seriesDelete && createPortal(
        <SeriesDeleteSheet todo={seriesDelete} series={seriesOf(seriesDelete)} onClose={() => setSeriesDelete(null)}
          onOne={() => { softDelete(seriesDelete); setSeriesDelete(null); }}
          onScope={fromDate => { void deleteTodoSeries(seriesDelete.seriesId as string, fromDate); setSeriesDelete(null); }} />,
        document.body,
      )}
    </>
  );
}

// 반복 할 일을 밀어서 지울 때: 이것만 / 이후 모두 / 전체
function SeriesDeleteSheet({ todo, series, onClose, onOne, onScope }: {
  todo: Todo;
  series: Todo[];
  onClose: () => void;
  onOne: () => void;
  onScope: (fromDate: string | null) => void;
}) {
  const following = todo.date ? series.filter(t => t.date && t.date >= (todo.date as string)).length : series.length;
  const row = 'w-full min-h-[52px] px-5 flex items-center text-base font-semibold border-b border-gray-100 dark:border-gray-800 text-left';
  return (
    <MobileSheet label="반복 할 일 삭제" onClose={onClose}>
      <p className="px-5 pt-1 text-17px font-extrabold text-gray-900 dark:text-white">반복 할 일이에요</p>
      <p className="px-5 pt-1 pb-3 text-13px text-gray-500 dark:text-gray-400 truncate">'{todo.title}' 어디까지 지울까요?</p>
      <button type="button" onClick={onOne} className={`${row} text-gray-900 dark:text-gray-100`}>이 할 일만</button>
      {following > 1 && following < series.length && (
        <button type="button" onClick={() => onScope(todo.date)} className={`${row} text-red-600 dark:text-red-400`}>이후 {following}개 모두</button>
      )}
      <button type="button" onClick={() => onScope(null)} className={`${row} text-red-600 dark:text-red-400`}>반복 전체 {series.length}개</button>
      <button type="button" onClick={onClose} className={`${row} border-b-0 text-gray-500 dark:text-gray-400`}>취소</button>
    </MobileSheet>
  );
}

function CheckCircle({ todo, selected }: { todo: Todo; selected?: boolean }) {
  const filled = selected ?? (todo.completed && !todo.skipped);
  return (
    // 완료 체크는 둥근 네모, 고르기 표시는 동그라미
    <span className={`w-6 h-6 ${selected === undefined ? 'rounded-lg' : 'rounded-full'} border-2 flex items-center justify-center transition-colors ${
      filled ? 'bg-leaf-600 border-leaf-600 text-white'
        : selected === undefined && todo.skipped ? 'bg-gray-100 border-gray-300 dark:bg-gray-800 dark:border-gray-600 text-gray-400'
        : 'border-gray-300 dark:border-gray-600'}`}>
      {filled ? <Check size={14} strokeWidth={3.2} /> : selected === undefined && todo.skipped ? <Minus size={14} strokeWidth={3} /> : null}
    </span>
  );
}

// 제목 + 꼬리표(반복·마감·메모) + 오른쪽 시간·카테고리
function RowText({ todo, category }: { todo: Todo; category?: Category }) {
  const done = todo.completed || todo.skipped;
  const overdue = !!todo.dueDate && !todo.completed && todo.dueDate < todayKey();
  const tags = [todo.seriesId ? '반복' : '', todo.dueDate ? `${format(parseISO(todo.dueDate), 'M/d')} 마감` : '', todo.notes ? '메모' : ''].filter(Boolean);
  return (
    <>
      <span className="flex-1 min-w-0 py-2">
        <span className={`block text-base leading-snug line-clamp-2 break-words ${done ? 'line-through decoration-gray-300 dark:decoration-gray-600 text-gray-400 dark:text-gray-500' : 'text-gray-900 dark:text-gray-100'}`}>
          {todo.title}
          {todo.skipped && <span className="ml-1.5 align-middle inline-flex items-center h-5 px-1.5 rounded text-11px font-semibold no-underline text-gray-500 bg-gray-100 dark:bg-gray-800 dark:text-gray-400">안 함</span>}
        </span>
        {tags.length > 0 && (
          <span className={`block mt-0.5 text-12px ${overdue ? 'text-red-600 dark:text-red-400' : 'text-gray-500 dark:text-gray-400'}`}>{tags.join(' · ')}</span>
        )}
      </span>
      {todo.startTime && (
        <span className={`flex-shrink-0 text-13px font-semibold tabular-nums ${done ? 'text-gray-400 dark:text-gray-500' : 'text-leaf-600 dark:text-leaf-400'}`}>{timeRangeLabel(todo.startTime, todo.endTime)}</span>
      )}
      {category && (
        <span className="flex-shrink-0 max-w-[30%] flex items-center gap-1.5 text-12px text-gray-500 dark:text-gray-400">
          <span className="flex-shrink-0 w-1.5 h-1.5 rounded-full" style={{ backgroundColor: category.color }} aria-hidden />
          <span className="truncate">{category.name}</span>
        </span>
      )}
    </>
  );
}

function SwipeRow({ todo, category, open, onOpenChange, postponeLabel, onCheck, onTap, onLongPress, onPostpone, onDelete }: {
  todo: Todo;
  category?: Category;
  open: boolean; // 왼쪽으로 밀어 버튼이 드러난 상태
  onOpenChange: (open: boolean) => void;
  postponeLabel: string;
  onCheck: () => void;
  onTap: () => void;
  onLongPress: () => void;
  onPostpone: () => void;
  onDelete: () => void;
}) {
  const fg = useRef<HTMLDivElement>(null);
  const gesture = useRef({ id: -1, x0: 0, y0: 0, x: 0, locked: false, swallowClick: false, timer: 0 as ReturnType<typeof setTimeout> | 0 });
  const [side, setSide] = useState<0 | 1 | -1>(0); // 지금 미는 방향 (1 = 오른쪽: 완료, -1 = 왼쪽: 버튼)

  function place(x: number, animate: boolean) {
    const el = fg.current;
    if (!el) return;
    el.style.transition = animate ? 'transform 0.2s cubic-bezier(0.2, 0.8, 0.2, 1)' : 'none';
    el.style.transform = x ? `translateX(${x}px)` : '';
    gesture.current.x = x;
  }

  useEffect(() => {
    place(open ? -ACTIONS_WIDTH : 0, true);
    if (!open) {
      // 닫히는 동안에는 버튼이 보이게 두었다가 다 닫히면 숨김
      const t = setTimeout(() => setSide(0), 200);
      return () => clearTimeout(t);
    }
    setSide(-1);
  }, [open]);

  useEffect(() => () => { if (gesture.current.timer) clearTimeout(gesture.current.timer); }, []);

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const g = gesture.current;
    g.id = e.pointerId;
    g.x0 = e.clientX;
    g.y0 = e.clientY;
    g.locked = false;
    g.swallowClick = false;
    if (g.timer) clearTimeout(g.timer);
    g.timer = setTimeout(() => {
      g.timer = 0;
      g.swallowClick = true; // 길게 누른 뒤 손을 뗄 때 생기는 누름은 무시
      g.id = -1;
      try { navigator.vibrate?.(10); } catch { /* 진동을 못 쓰는 기기 */ }
      onLongPress();
    }, LONG_PRESS_MS);
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const g = gesture.current;
    if (g.id !== e.pointerId) return;
    const dx = e.clientX - g.x0;
    const dy = e.clientY - g.y0;
    if (!g.locked) {
      if (g.timer && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) { clearTimeout(g.timer); g.timer = 0; }
      if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
      g.locked = true;
      g.x0 = e.clientX - (open ? -ACTIONS_WIDTH : 0); // 열려 있던 줄은 그 자리에서 이어서
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* 이미 끝난 손가락 */ }
    }
    const raw = e.clientX - g.x0;
    // 끝까지 가면 뻑뻑하게 (완료 쪽은 140px, 버튼 쪽은 버튼 너비보다 조금 더)
    const x = raw > 140 ? 140 + (raw - 140) * 0.2 : raw < -ACTIONS_WIDTH ? -ACTIONS_WIDTH + (raw + ACTIONS_WIDTH) * 0.2 : raw;
    place(x, false);
    setSide(x > 0 ? 1 : -1);
  }

  function endGesture(e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) {
    const g = gesture.current;
    if (g.timer) { clearTimeout(g.timer); g.timer = 0; }
    if (g.id !== e.pointerId) return;
    g.id = -1;
    if (!g.locked) return;
    g.locked = false;
    g.swallowClick = true; // 민 뒤에 따라오는 누름은 무시
    const x = g.x;
    if (!cancelled && x > COMPLETE_AT) {
      place(0, true);
      onOpenChange(false);
      onCheck();
    } else if (!cancelled && x < -REVEAL_AT) {
      place(-ACTIONS_WIDTH, true);
      onOpenChange(true);
    } else {
      place(0, true);
      onOpenChange(false);
      setTimeout(() => setSide(0), 200);
    }
  }

  function onClickCapture(e: React.MouseEvent) {
    const g = gesture.current;
    if (g.swallowClick) {
      g.swallowClick = false;
      e.preventDefault();
      e.stopPropagation();
    } else if (open) {
      // 버튼이 열려 있을 때 줄을 누르면 닫기만 함
      e.preventDefault();
      e.stopPropagation();
      onOpenChange(false);
    }
  }

  const checkLabel = todo.skipped ? '안 하기 취소' : todo.completed ? '완료 취소' : '완료 처리';
  return (
    <li className={`relative overflow-hidden ${side === 1 ? 'bg-leaf-600' : side === -1 ? 'bg-[#C23A3A]' : ''}`}>
      {side === 1 && (
        <span aria-hidden className="absolute inset-y-0 left-0 w-[104px] flex items-center justify-center gap-1.5 text-sm font-bold text-white">
          <Check size={18} strokeWidth={3} />{todo.completed || todo.skipped ? '되돌리기' : '완료'}
        </span>
      )}
      {side === -1 && (
        <div className="absolute inset-y-0 right-0 flex" aria-hidden={!open}>
          <button type="button" tabIndex={open ? 0 : -1} onClick={onPostpone} className="w-[84px] flex items-center justify-center text-sm font-bold text-white bg-[#A86A12]">{postponeLabel}</button>
          <button type="button" tabIndex={open ? 0 : -1} onClick={onDelete} className="w-[84px] flex items-center justify-center text-sm font-bold text-white bg-[#C23A3A]">삭제</button>
        </div>
      )}
      <div ref={fg} className="m-row relative select-none touch-pan-y" style={{ WebkitTouchCallout: 'none' }}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove}
        onPointerUp={e => endGesture(e, false)} onPointerCancel={e => endGesture(e, true)}
        onClickCapture={onClickCapture} onContextMenu={e => e.preventDefault()}>
        <button type="button" onClick={onCheck} aria-label={checkLabel} className="flex-shrink-0 w-11 h-11 -ml-2.5 -mr-2 flex items-center justify-center active:scale-90 transition-transform">
          <CheckCircle todo={todo} />
        </button>
        <button type="button" onClick={onTap} aria-label={`${todo.title} 자세히 보기`} className="flex-1 min-w-0 min-h-[52px] flex items-center gap-3 text-left">
          <RowText todo={todo} category={category} />
        </button>
      </div>
    </li>
  );
}

function SelectRow({ todo, category, selected, canSort, onToggle }: {
  todo: Todo;
  category?: Category;
  selected: boolean;
  canSort: boolean;
  onToggle: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: todo.id, disabled: !canSort });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition, zIndex: isDragging ? 10 : undefined }}
      className={`m-row relative ${selected ? '!bg-leaf-50 dark:!bg-leaf-900/25' : ''} ${isDragging ? 'shadow-lg' : ''}`}>
      <button type="button" role="checkbox" aria-checked={selected} onClick={onToggle} className="flex-1 min-w-0 min-h-[52px] flex items-center gap-3 text-left">
        <span className="flex-shrink-0"><CheckCircle todo={todo} selected={selected} /></span>
        <RowText todo={todo} category={category} />
      </button>
      {canSort && (
        <span {...attributes} {...listeners} aria-label={`${todo.title} 순서 바꾸기`}
          className="flex-shrink-0 w-8 h-11 -mr-2 flex items-center justify-center text-gray-400 touch-none cursor-grab active:cursor-grabbing">
          <GripVertical size={18} />
        </span>
      )}
    </li>
  );
}
