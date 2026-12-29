import { useEffect, useMemo, useState } from 'react';
import { X, Trash2, Link2, Unlink, ListChecks, BellOff, Timer, Check } from 'lucide-react';
import { addDays, addYears, format, parseISO } from 'date-fns';
import { useApp } from '../context/AppContext';
import { usePushNotifications } from '../hooks/usePushNotifications';
import TodoPicker from './TodoPicker';
import RepeatPicker from './RepeatPicker';
import SeriesScopePicker from './SeriesScopePicker';
import type { SeriesScope } from './SeriesScopePicker';
import { buildRecurringDates } from '../lib/recurrence';
import type { RepeatRule } from '../lib/recurrence';
import {
  BLOCK_COLORS, DEFAULT_BLOCK_COLOR, DAY_MINUTES, REMIND_OPTIONS,
  durationLabel, endAfterStart, endLabel, formatMinutes, getBlockSpan, parseMinutes, spanEndClock, spanMinutes, spanToRange,
} from '../lib/timebox';
import type { TimeBlock, Todo } from '../types';
import { LIMITS } from '../lib/limits';
import { fetchTimeBlockSeriesStarts } from '../lib/db';
import { useEscapeKey } from '../hooks/useEscapeKey';

export interface TimeBlockDraft {
  dateKey: string;
  startMin: number;
  endMin: number;
  todoId?: string | null;
}

interface Props {
  block?: TimeBlock;
  draft?: TimeBlockDraft;
  onClose: () => void;
}

const QUICK_DURATIONS = [15, 30, 60, 90, 120];

// 기상·운동처럼 늘 같은 시간에 하는 일은 오래 이어지므로 종료일 기본값을 1년 뒤로
function oneYearLater(startDate: string): string {
  return format(addYears(parseISO(startDate), 1), 'yyyy-MM-dd');
}
const ADD_TO_LIST_PREF_KEY = 'timebox-add-to-list';

// "할 일 목록에도 추가"를 마지막에 고른 대로 기억 (처음엔 켜둠)
function readAddToListPref(): boolean {
  try { return localStorage.getItem(ADD_TO_LIST_PREF_KEY) !== '0'; } catch { return true; }
}
function saveAddToListPref(on: boolean) {
  try { localStorage.setItem(ADD_TO_LIST_PREF_KEY, on ? '1' : '0'); } catch { /* 저장 못 해도 동작에는 문제 없음 */ }
}

const inputCls = 'w-full px-3 py-2.5 rounded-lg bg-white dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 shadow-sm text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-leaf-500 text-sm transition-all';

// 타임박스 블록 만들기/고치기: 무엇을(제목 또는 할 일) · 언제(날짜, 시작~끝) · 알림
export default function TimeBlockModal({ block, draft, onClose }: Props) {
  useEscapeKey(onClose);
  const {
    todos, categories, activeCategories, activeSubcategories, timeblocks, addTodo, addTimeBlock, updateTimeBlock, deleteTimeBlock, setCurrentScreen,
    addTimeBlockSeries, updateTimeBlockSeries, deleteTimeBlockSeries,
  } = useApp();
  const push = usePushNotifications();
  const isEdit = !!block;
  const initial = block ? getBlockSpan(block) : draft!;

  const [title, setTitle] = useState(block?.title ?? '');
  const [todoId, setTodoId] = useState<string | null>(block?.todoId ?? draft?.todoId ?? null);
  const [dateKey, setDateKey] = useState(initial.dateKey);
  const [start, setStart] = useState(formatMinutes(initial.startMin));
  // 끝 시간 칸에는 시계 시각만 (자정은 00:00, 자정을 넘긴 블록은 다음 날의 시각)
  const [end, setEnd] = useState(formatMinutes(spanEndClock(initial) % DAY_MINUTES));
  const [color, setColor] = useState(block?.color ?? DEFAULT_BLOCK_COLOR);
  const [remind, setRemind] = useState<number | null>(block ? block.remindMinutes : 0);
  const [picking, setPicking] = useState(false);
  // 직접 적은 제목을 홈 화면 할 일 목록에도 새 할 일로 만들어 연결할지 (할 일과 연결 안 된 블록일 때만)
  // 이미 있는 블록을 고칠 때는 꺼진 채로 시작 (시간만 옮기려다 할 일이 생기지 않게)
  const [addToList, setAddToList] = useState(() => !isEdit && readAddToListPref());
  const [listCategoryId, setListCategoryId] = useState<string | null>(null);
  const [listSubcategoryId, setListSubcategoryId] = useState<string | null>(null);
  const listSubcats = listCategoryId ? activeSubcategories.filter(sc => sc.categoryId === listCategoryId) : []; // 보관한 하위카테고리는 고르는 칸에서 뺌
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const todo = useMemo(() => todos.find(t => t.id === todoId), [todos, todoId]);

  // 반복으로 만든 블록이면 저장/삭제 범위(이 블록만 · 이후 모두 · 전체)를 고름
  const seriesId = block?.seriesId ?? null;
  const inSeries = !!seriesId;
  // 화면에는 최근 2주 이후 블록만 불러와 있어서, 회차 수는 서버에서 따로 셈 (받기 전에는 불러온 것으로 표시)
  const loadedStarts = useMemo(
    () => (seriesId ? timeblocks.filter(b => b.seriesId === seriesId).map(b => b.startAt) : []),
    [timeblocks, seriesId],
  );
  const [serverStarts, setServerStarts] = useState<string[] | null>(null);
  useEffect(() => {
    if (!seriesId) return;
    let cancelled = false;
    fetchTimeBlockSeriesStarts(seriesId).then(starts => { if (!cancelled) setServerStarts(starts); }).catch(() => {});
    return () => { cancelled = true; };
  }, [seriesId]);
  const seriesStarts = serverStarts ?? loadedStarts;
  const seriesCount = seriesStarts.length;
  const [scope, setScope] = useState<SeriesScope>('one');
  // 시각 비교는 문자열이 아니라 시간 값으로 (서버와 앱의 시각 표기 형식이 다를 수 있음)
  const followingCount = block ? seriesStarts.filter(t => Date.parse(t) >= Date.parse(block.startAt)).length : 0;
  const scopeFrom = scope === 'following' && block ? block.startAt : null;

  // 반복 (매일 기상, 매주 월·수·금 운동 등). 반복 블록은 할 일과 연결하지 않음 (회차마다 할 일이 생기지 않게)
  const canRepeat = !inSeries && !todo;
  const [repeat, setRepeat] = useState<RepeatRule>({ freq: 'none', weekdays: [], until: '' });
  const repeating = canRepeat && repeat.freq !== 'none';
  const repeatDates = repeating ? buildRecurringDates(dateKey, repeat) : [];
  // 기존 블록을 반복으로 바꿀 때 새로 만들어지는 개수 (이 블록 날짜는 제외)
  const newRepeatCount = isEdit ? repeatDates.filter(d => d !== dateKey).length : repeatDates.length;
  // 반복 블록에는 할 일 연결/할 일 목록 추가를 쓰지 않음
  const noTodoLink = repeating || inSeries;
  const willAddToList = addToList && !noTodoLink;
  const todoCat = todo?.categoryId ? categories.find(c => c.id === todo.categoryId) : undefined;

  const startMin = parseMinutes(start);
  // 끝 시간이 시작보다 이르면 다음 날로 이어짐 (23:30 ~ 00:30). endMin 은 시작한 날 0시부터 센 분이라 1440을 넘을 수 있음
  const endMin = endAfterStart(startMin, parseMinutes(end));
  const validTime = startMin !== null && endMin !== null;
  const effectiveTitle = todo ? todo.title : title.trim();
  const canSave = validTime && Boolean(effectiveTitle) && Boolean(dateKey) && !saving && (!repeating || repeatDates.length > 0);

  function pickTodo(t: Todo) {
    setTodoId(t.id);
    setTitle(t.title);
    setPicking(false);
  }

  function applyDuration(minutes: number) {
    if (startMin === null) return;
    setEnd(formatMinutes((startMin + minutes) % DAY_MINUTES));
  }

  // 시작 시간을 바꾸면 길이는 그대로 두고 끝 시간도 같이 밀어줌
  function changeStart(value: string) {
    const prevStart = startMin;
    setStart(value);
    const next = parseMinutes(value);
    if (next === null || prevStart === null || endMin === null) return;
    setEnd(formatMinutes((next + (endMin - prevStart)) % DAY_MINUTES));
  }

  function toggleAddToList() {
    setAddToList(v => { if (!isEdit) saveAddToListPref(!v); return !v; });
  }

  async function handleSave() {
    if (!canSave || startMin === null || endMin === null) return;
    setSaving(true);
    try {
      const range = spanToRange(dateKey, startMin, endMin);
      const seriesFields = { title: effectiveTitle, color, remindMinutes: remind };
      // 기존 블록인데 새로 생길 회차가 없으면(종료일이 이 날짜 등) 반복으로 바꾸지 않고 그냥 저장
      if (repeating && (!isEdit || newRepeatCount > 0)) {
        if (isEdit) {
          // 기존 블록을 반복으로 바꾸기: 이 블록은 내용·시간만 저장하고 반복 묶음의 첫 회차로 사용
          await updateTimeBlock(block.id, { ...seriesFields, todoId: null, startAt: range.startAt, endAt: range.endAt });
          await addTimeBlockSeries(seriesFields, repeatDates.filter(d => d !== dateKey), startMin, endMin, block.id);
        } else {
          await addTimeBlockSeries(seriesFields, repeatDates, startMin, endMin);
        }
        onClose();
        return;
      }
      if (isEdit && inSeries && scope !== 'one' && seriesId) {
        // 시간을 바꿨을 때만 회차들의 시각을 바꿈 (따로 옮겨 둔 회차가 제목만 고쳐도 원래 시간으로 돌아가지 않게)
        const initialSpan = getBlockSpan(block);
        const timeChanged = startMin !== initialSpan.startMin || endMin - startMin !== spanMinutes(initialSpan);
        await updateTimeBlockSeries(seriesId, scopeFrom, { ...seriesFields, ...(timeChanged ? { startMin, endMin } : {}) });
        // 날짜 변경은 이 블록에만 적용
        if (dateKey !== initialSpan.dateKey) await updateTimeBlock(block.id, { startAt: range.startAt, endAt: range.endAt });
        onClose();
        return;
      }
      // 할 일 목록에도 추가: 블록 날짜의 할 일을 새로 만들고 이 블록을 그 할 일에 연결
      // (연결되면 제목·완료 체크가 홈 화면 할 일과 같이 움직임)
      let linkedId = todo ? todo.id : null;
      if (!linkedId && willAddToList) {
        const created = await addTodo({
          title: effectiveTitle, completed: block?.completed ?? false,
          categoryId: listCategoryId,
          subcategoryId: listSubcats.some(sc => sc.id === listSubcategoryId) ? listSubcategoryId : null,
          date: dateKey, startTime: formatMinutes(startMin), endTime: endMin < DAY_MINUTES ? formatMinutes(endMin) : null, notes: '',
        });
        linkedId = created?.id ?? null;
      }
      const fields = {
        title: effectiveTitle,
        todoId: linkedId,
        color: linkedId ? null : color,
        startAt: range.startAt,
        endAt: range.endAt,
        remindMinutes: remind,
      };
      if (isEdit) await updateTimeBlock(block.id, fields);
      else await addTimeBlock(fields);
      onClose();
    } finally {
      setSaving(false);
    }
  }

  function handleDelete() {
    if (!block) return;
    if (inSeries && scope !== 'one' && seriesId) deleteTimeBlockSeries(seriesId, scopeFrom);
    else deleteTimeBlock(block.id);
    onClose();
  }

  const deleteCount = inSeries ? (scope === 'all' ? seriesCount : scope === 'following' ? followingCount : 1) : 1;

  const pushOff = remind !== null && push.state !== 'on';

  return (
    <div className="modal-overlay" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={isEdit ? '타임박스 수정' : '타임박스 추가'} className="modal-panel max-w-md" onClick={e => e.stopPropagation()}>
        <div className="px-6 pt-5 pb-4 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Timer size={16} className="text-leaf-600 dark:text-leaf-400" />
            <h2 className="text-base font-bold text-gray-900 dark:text-white">{isEdit ? '타임박스 수정' : '타임박스 추가'}</h2>
          </div>
          <button onClick={onClose} aria-label="닫기"
            className="w-8 h-8 touch:w-11 touch:h-11 touch:-mr-2 rounded-full flex items-center justify-center text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800">
            <X size={17} />
          </button>
        </div>

        <div className="px-6 py-5 space-y-4 overflow-y-auto">
          {/* 무엇을 */}
          <div>
            {todo ? (
              <div className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg bg-leaf-50/70 dark:bg-leaf-900/20 ring-1 ring-inset ring-leaf-200 dark:ring-leaf-800/60">
                <Link2 size={14} className="text-leaf-600 dark:text-leaf-400 flex-shrink-0" />
                {todoCat && <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: todoCat.color }} />}
                <span className="flex-1 min-w-0 text-sm font-medium text-gray-900 dark:text-gray-100 truncate">{todo.title}</span>
                <button onClick={() => setPicking(v => !v)} className="row-action">바꾸기</button>
                <button onClick={() => { setTodoId(null); setTitle(todo.title); }} aria-label="할 일 연결 해제" title="연결 해제"
                  className="btn-icon w-7 h-7 -mr-1">
                  <Unlink size={13} />
                </button>
              </div>
            ) : (
              <div className="flex gap-2">
                <input maxLength={LIMITS.title}
                  autoFocus={!isEdit}
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) handleSave(); }}
                  placeholder="무엇을 할까요?"
                  className={inputCls}
                />
                {!noTodoLink && <button onClick={() => setPicking(v => !v)} title="할 일에서 고르기" aria-label="할 일에서 고르기" aria-expanded={picking}
                  className={`btn-secondary flex-shrink-0 px-3 ${picking ? 'ring-leaf-500 text-leaf-700 dark:text-leaf-300' : ''}`}>
                  <ListChecks size={15} />
                  <span className="hidden sm:inline text-13px">할 일</span>
                </button>}
              </div>
            )}
            {picking && !noTodoLink && (
              <div className="mt-2 p-2.5 rounded-xl bg-gray-50 dark:bg-gray-800/40 ring-1 ring-inset ring-gray-200/70 dark:ring-gray-800">
                <TodoPicker rangeFrom={dateKey} rangeTo={dateKey} rangeLabel="이 날" onPick={pickTodo} compact />
              </div>
            )}

            {/* 직접 적은 블록: 홈 화면 할 일 목록에도 새 할 일로 추가 */}
            {!todo && !picking && !noTodoLink && (
              <div className="mt-2.5">
                <button type="button" role="checkbox" aria-checked={addToList} onClick={toggleAddToList}
                  className="flex items-center gap-2 touch:min-h-[40px] text-13px text-gray-700 dark:text-gray-200">
                  <span className={`w-4 h-4 rounded-[5px] border-[1.5px] flex items-center justify-center transition-colors ${
                    addToList ? 'bg-leaf-600 border-leaf-600 dark:bg-leaf-500 dark:border-leaf-500' : 'border-gray-400 dark:border-gray-500'
                  }`}>
                    {addToList && <Check size={10} className="text-white" strokeWidth={3.2} />}
                  </span>
                  할 일 목록에도 추가
                  <span className="text-xs text-gray-500 dark:text-gray-400">
                    {dateKey ? `${format(parseISO(dateKey), 'M월 d일')} 할 일로` : ''}
                  </span>
                </button>
                {addToList && activeCategories.length > 0 && (
                  <div className="mt-2 ml-6 flex flex-wrap gap-1.5" role="radiogroup" aria-label="할 일 카테고리">
                    {[{ id: null as string | null, name: '분류 없음', color: '#9DA397' }, ...activeCategories].map(cat => {
                      const active = listCategoryId === cat.id;
                      return (
                        <button key={cat.id ?? '__none__'} type="button" role="radio" aria-checked={active} onClick={() => { setListCategoryId(cat.id); setListSubcategoryId(null); }}
                          className={`flex items-center gap-1.5 h-7 touch:h-9 px-2.5 touch:px-3 rounded-full text-xs font-medium ring-1 ring-inset transition-colors ${
                            active
                              ? 'ring-leaf-500 bg-leaf-50 dark:bg-leaf-900/30 text-gray-900 dark:text-white'
                              : 'ring-gray-200 dark:ring-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800'
                          }`}>
                          <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ backgroundColor: cat.color }} />
                          {cat.name}
                        </button>
                      );
                    })}
                  </div>
                )}
                {/* 고른 카테고리에 하위 카테고리가 있으면 그것도 고르기 (안 고르면 "미정") */}
                {addToList && listSubcats.length > 0 && (
                  <div className="mt-1.5 ml-6 pl-2.5 border-l-2 border-gray-200/80 dark:border-gray-800 flex flex-wrap gap-1.5" role="radiogroup" aria-label="할 일 하위 카테고리">
                    {[{ id: null as string | null, name: '미정' }, ...listSubcats].map(sc => {
                      const active = listSubcategoryId === sc.id;
                      return (
                        <button key={sc.id ?? '__none__'} type="button" role="radio" aria-checked={active} onClick={() => setListSubcategoryId(sc.id)}
                          className={`h-7 touch:h-9 px-2.5 touch:px-3 rounded-full text-xs font-medium ring-1 ring-inset transition-colors ${
                            active
                              ? 'ring-leaf-500 bg-leaf-50 dark:bg-leaf-900/30 text-gray-900 dark:text-white'
                              : 'ring-gray-200 dark:ring-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800'
                          }`}>
                          {sc.name}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 언제 */}
          <div className="space-y-2">
            <input type="date" value={dateKey} onChange={e => setDateKey(e.target.value)} aria-label="날짜" className={inputCls} />
            <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
              <input type="time" step={300} value={start} onChange={e => changeStart(e.target.value)} aria-label="시작 시간" className={`${inputCls} min-w-0`} />
              <span className="text-gray-500 dark:text-gray-400 text-sm" aria-hidden>–</span>
              <input type="time" step={300} value={end} onChange={e => setEnd(e.target.value)} aria-label="끝 시간" className={`${inputCls} min-w-0`} />
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              {QUICK_DURATIONS.map(d => {
                const active = validTime && endMin! - startMin! === d;
                return (
                  <button key={d} onClick={() => applyDuration(d)}
                    className={`h-7 touch:h-9 px-2.5 touch:px-3 rounded-full text-xs font-medium ring-1 ring-inset transition-colors ${
                      active
                        ? 'bg-leaf-600 ring-leaf-600 text-white'
                        : 'ring-gray-200 dark:ring-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800'
                    }`}>
                    {durationLabel(d)}
                  </button>
                );
              })}
              <span className={`ml-auto text-xs tabular-nums ${validTime ? 'text-gray-500 dark:text-gray-400' : 'text-red-500'}`}>
                {!validTime ? '끝 시간을 시작 시간과 다르게 정해 주세요'
                  : endMin! > DAY_MINUTES ? `${endLabel(endMin!)}까지 · ${durationLabel(endMin! - startMin!)}`
                  : durationLabel(endMin! - startMin!)}
              </span>
            </div>
            {isEdit && (
              <div className="flex gap-1.5">
                <button onClick={() => setDateKey(format(addDays(parseISO(dateKey), 1), 'yyyy-MM-dd'))} className="row-action">다음 날로</button>
                <button onClick={() => setDateKey(format(new Date(), 'yyyy-MM-dd'))} className="row-action">오늘로</button>
              </div>
            )}
          </div>

          {/* 색 (할 일과 연결된 블록, 할 일 목록에 같이 추가하는 블록은 카테고리 색을 따라감) */}
          {!todo && !willAddToList && (
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-gray-500 dark:text-gray-400 w-10">색</span>
              <div className="flex gap-1.5 touch:gap-3 flex-wrap">
                {BLOCK_COLORS.map(c => (
                  <button key={c} onClick={() => setColor(c)} aria-label={`색 ${c}`} aria-pressed={color === c}
                    className={`relative touch:after:absolute touch:after:-inset-1.5 touch:after:content-[''] w-6 h-6 rounded-full transition-transform ${color === c ? 'ring-2 ring-offset-2 ring-gray-400 dark:ring-offset-gray-900 scale-110' : 'hover:scale-110'}`}
                    style={{ backgroundColor: c }} />
                ))}
              </div>
            </div>
          )}

          {canRepeat && (
            <RepeatPicker
              startDate={dateKey}
              rule={repeat}
              onChange={setRepeat}
              occurrenceCount={repeatDates.length}
              itemLabel="블록"
              convertingExisting={isEdit}
              defaultUntil={oneYearLater}
            />
          )}

          {isEdit && inSeries && (
            <SeriesScopePicker scope={scope} onChange={setScope} seriesCount={seriesCount} followingCount={followingCount} />
          )}

          {/* 알림 */}
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-gray-500 dark:text-gray-400 w-10">알림</span>
              <div className="flex-1 grid grid-cols-4 gap-0.5 p-0.5 rounded-lg bg-gray-100 dark:bg-gray-800" role="radiogroup" aria-label="알림">
                {REMIND_OPTIONS.map(opt => (
                  <button key={String(opt.value)} role="radio" aria-checked={remind === opt.value} onClick={() => setRemind(opt.value)}
                    className={`h-7 touch:h-9 rounded-md text-12.5px transition-all ${
                      remind === opt.value
                        ? 'bg-white dark:bg-gray-700 text-gray-900 dark:text-white font-semibold shadow-sm'
                        : 'text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200 font-medium'
                    }`}>
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            {pushOff && (
              <p className="mt-2 ml-12 flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400">
                <BellOff size={12} className="flex-shrink-0 mt-px" />
                <span>
                  이 기기는 알림이 꺼져 있어요.{' '}
                  <button onClick={() => { onClose(); setCurrentScreen('settings'); }} className="underline underline-offset-2 font-medium">
                    설정에서 켜기
                  </button>
                </span>
              </p>
            )}
          </div>

          <div className="flex gap-2 pt-1">
            {isEdit && (
              confirmDelete ? (
                <button onClick={handleDelete}
                  className="flex items-center gap-1.5 px-3 py-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-semibold">
                  <Trash2 size={14} />
                  {deleteCount > 1 ? `${deleteCount}개 삭제` : '정말 삭제'}
                </button>
              ) : (
                <button onClick={() => setConfirmDelete(true)} aria-label="삭제"
                  className="flex items-center justify-center w-10 py-2.5 rounded-lg text-red-500 border border-red-200 dark:border-red-900/40 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors">
                  <Trash2 size={15} />
                </button>
              )
            )}
            <button onClick={onClose}
              className="flex-1 py-2.5 rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 text-sm font-medium transition-colors">
              취소
            </button>
            <button onClick={handleSave} disabled={!canSave} className="btn-primary flex-1 py-2.5">
              {saving ? '저장 중...'
                : repeating && newRepeatCount > 0 ? (isEdit ? `저장 + ${newRepeatCount}개 추가` : `${newRepeatCount}개 추가`)
                : isEdit ? '저장' : '추가'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
