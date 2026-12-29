import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type React from 'react';
import { format, parseISO } from 'date-fns';
import { ko } from 'date-fns/locale';
import { ArrowUp, Bell, Check, Clock, Repeat, StickyNote } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useEscapeKey } from '../../hooks/useEscapeKey';
import { useDragToClose } from '../../hooks/useDragToClose';
import { useKeyboardInset } from '../../hooks/useKeyboardInset';
import { readLastCategory, readLastSubcategory, writeLastCategory, writeLastSubcategory } from '../../lib/lastCategory';
import { LIMITS } from '../../lib/limits';
import { setPlanTarget } from '../../lib/planNav';
import { isPushConfigured } from '../../lib/push';
import { readQuickAddDraft, resumesQuickAddForm, saveQuickAddDraft } from '../../lib/quickAddStore';
import type { QuickAddKind, QuickAddRequest } from '../../lib/quickAddStore';
import { REPEAT_FREQ_OPTIONS, buildRecurringDates } from '../../lib/recurrence';
import type { RepeatRule } from '../../lib/recurrence';
import { ALL_DAY_REMIND_OPTIONS, TIMED_REMIND_OPTIONS, normalizeRemind } from '../../lib/reminder';
import { ddayLabel, koTime, shortDateLabel, todayKey, tomorrowKey } from '../../lib/timeLabel';
import { isValidTimeRange, shiftTimeRange } from '../../lib/timeRange';
import { DatePanel, MemoPanel, RemindPanel, RepeatPanel, SubPanel, TimePanel, TimeTile } from './QuickAddPanels';
import MiniMonthPicker from './MiniMonthPicker';

const KINDS: [QuickAddKind, string][] = [['todo', '할 일'], ['schedule', '일정'], ['dday', 'D-Day']];
const PLACEHOLDER: Record<QuickAddKind, string> = { todo: '무엇을 할까요?', schedule: '어떤 일정인가요?', dday: '어떤 날인가요?' };
const NO_REPEAT: RepeatRule = { freq: 'none', weekdays: [], until: '' };

type Panel = 'main' | 'date' | 'endDate' | 'time' | 'repeat' | 'remind' | 'memo';
interface Added { key: number; kind: QuickAddKind; title: string; meta: string }

// 빠른 추가: 폰·태블릿 어느 화면에서나 + 버튼으로 여는 시트.
// 할 일·일정·D-Day를 한곳에서 추가하고, 추가한 뒤에도 닫히지 않아 연달아 쓸 수 있음
export default function QuickAddSheet({ request, onClose }: { request: QuickAddRequest; onClose: () => void }) {
  const {
    activeCategories: categories, activeSubcategories: subcategories, currentScreen, setCurrentScreen, // 보관한 카테고리·하위카테고리는 고르는 칸에서 뺌
    addTodo, addTodoSeries, addSchedule, addScheduleSeries, addDDay,
  } = useApp();
  const today = todayKey();
  const tomorrow = tomorrowKey();

  // 쓰다가 닫았던 것이 있으면 이어서 씀. 글은 언제나, 고르던 종류·날짜 등은 같은 길로 다시 열었을 때만 (quickAddStore)
  const [draft] = useState(readQuickAddDraft);
  const resumed = resumesQuickAddForm(draft, request) ? draft.form : null;
  const [origin] = useState(() => (resumed && draft ? draft.origin : { kind: request.kind, date: request.date }));
  const [kind, setKind] = useState<QuickAddKind>(resumed?.kind ?? request.kind);
  const [panel, setPanel] = useState<Panel>('main');
  const [title, setTitle] = useState(draft?.title ?? '');
  const [date, setDate] = useState<string | null>(resumed ? resumed.date : request.date ?? today); // 할 일만 null(날짜 없이 = 저장소)일 수 있음
  const [endDate, setEndDate] = useState(resumed?.endDate ?? ''); // 여러 날 일정의 마지막 날
  const [multiDay, setMultiDay] = useState(resumed?.multiDay ?? false);
  const [categoryId, setCategoryId] = useState<string | null>(() => {
    const last = resumed ? resumed.categoryId : readLastCategory();
    return categories.some(c => c.id === last) ? last : null;
  });
  const [subcategoryId, setSubcategoryId] = useState<string | null>(() => {
    const last = resumed ? resumed.subcategoryId : categoryId ? readLastSubcategory(categoryId) : null;
    return subcategories.some(s => s.id === last && s.categoryId === categoryId) ? last : null;
  });
  const [startTime, setStartTime] = useState(resumed?.startTime ?? '');
  const [endTime, setEndTime] = useState(resumed?.endTime ?? '');
  const [repeat, setRepeat] = useState<RepeatRule>(resumed?.repeat ?? NO_REPEAT);
  const [remind, setRemind] = useState<number | null>(resumed?.remind ?? null);
  const [notes, setNotes] = useState(draft?.notes ?? '');
  const [ddayDate, setDdayDate] = useState(resumed?.ddayDate ?? request.date ?? today);
  const [withPlan, setWithPlan] = useState(resumed?.withPlan ?? false);
  const [saving, setSaving] = useState(false);
  const [added, setAdded] = useState<Added[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const keyboard = useKeyboardInset();
  useEscapeKey(onClose);

  // 닫힐 때 쓰던 글과 고르던 것을 기억해 둠 (추가를 마친 뒤라면 빈 글이라 지워짐)
  const draftRef = useRef<Parameters<typeof saveQuickAddDraft>[0]>(null!);
  draftRef.current = {
    title, notes, origin,
    form: { kind, date, endDate, multiDay, categoryId, subcategoryId, startTime, endTime, repeat, remind, ddayDate, withPlan },
  };
  // 추가를 마치고 닫는 경우(D-Day 준비 계획으로 넘어갈 때)는 기억하지 않음: 남겨 두면 다음에 열 때 같은 것이 또 채워져 중복으로 추가됨
  const submittedRef = useRef(false);
  useEffect(() => () => saveQuickAddDraft(submittedRef.current ? null : draftRef.current), []);

  // 처음 열 때와 안쪽 화면에서 돌아올 때 이름 칸으로 (키보드가 바로 올라오게)
  useLayoutEffect(() => {
    if (panel === 'main') inputRef.current?.focus({ preventScroll: true });
  }, [panel, kind]);

  // 시트가 떠 있는 동안 뒤 화면이 같이 밀리지 않게
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);

  const itemDate = kind === 'schedule' ? (date ?? today) : date; // 일정은 날짜가 꼭 있어야 함
  const rangeEnd = kind === 'schedule' && multiDay && endDate > (itemDate ?? '') ? endDate : null;
  const canRepeat = !!itemDate && !rangeEnd;
  const repeating = canRepeat && repeat.freq !== 'none';
  const repeatDates = repeating && itemDate ? buildRecurringDates(itemDate, repeat) : [];
  const category = categories.find(c => c.id === categoryId) ?? null;
  const categorySubcats = category ? subcategories.filter(s => s.categoryId === category.id) : [];
  const subcategory = categorySubcats.find(s => s.id === subcategoryId) ?? null;
  const timeOk = isValidTimeRange(startTime, endTime);
  const canSave = !!title.trim() && !saving && (
    kind === 'dday' ? !!ddayDate : timeOk && (!repeating || repeatDates.length > 0) && !(kind === 'schedule' && multiDay && !rangeEnd)
  );

  function openPanel(next: Panel) {
    // 고르는 화면에서는 키보드를 내려 자리를 넓힘 (메모는 글을 쓰므로 그대로)
    if (next !== 'memo') (document.activeElement as HTMLElement | null)?.blur?.();
    setPanel(next);
  }

  function selectCategory(id: string) {
    if (id === categoryId) { setCategoryId(null); setSubcategoryId(null); return; }
    setCategoryId(id);
    const last = readLastSubcategory(id);
    setSubcategoryId(subcategories.some(s => s.id === last && s.categoryId === id) ? last : null);
  }

  function pickDate(next: string | null) {
    setDate(next);
    if (!next) { setRepeat(NO_REPEAT); setRemind(null); }
    else if (endDate && endDate <= next) setEndDate('');
  }

  function toggleMultiDay() {
    if (multiDay) { setMultiDay(false); setEndDate(''); return; }
    setMultiDay(true);
    setRepeat(NO_REPEAT); // 여러 날 일정은 반복할 수 없음
    openPanel('endDate');
  }

  function resetDetails() {
    setTitle('');
    setStartTime('');
    setEndTime('');
    setRepeat(NO_REPEAT);
    setRemind(null);
    setNotes('');
    setMultiDay(false);
    setEndDate('');
  }

  async function handleSave() {
    if (!canSave) return;
    const name = title.trim();
    setSaving(true);
    try {
      if (kind === 'dday') {
        const created = await addDDay(name, ddayDate);
        if (!created) return;
        if (withPlan) {
          // 준비 계획 화면으로 바로 (D-Day 창의 "준비 계획 세우기"와 같은 길)
          submittedRef.current = true;
          setPlanTarget(currentScreen, created.id);
          setCurrentScreen('project');
          onClose();
          return;
        }
        setAdded(prev => [...prev, { key: Date.now(), kind, title: name, meta: `${shortDateLabel(ddayDate)} · ${ddayLabel(ddayDate)}` }]);
      } else if (kind === 'schedule') {
        const day = itemDate ?? today;
        const fields = {
          title: name, startTime: startTime || null, endTime: (startTime && endTime) || null, notes: notes.trim() || null,
          remindMinutes: isPushConfigured ? normalizeRemind(remind, !!startTime) : null,
        };
        if (repeating) await addScheduleSeries(fields, repeatDates);
        else await addSchedule({ ...fields, date: day, endDate: rangeEnd });
        const when = rangeEnd ? `${shortDateLabel(day)} ~ ${shortDateLabel(rangeEnd)}` : shortDateLabel(day);
        setAdded(prev => [...prev, { key: Date.now(), kind, title: name, meta: [when, startTime ? koTime(startTime) : '', repeating ? `${repeatDates.length}번 반복` : ''].filter(Boolean).join(' · ') }]);
      } else {
        const payload = {
          title: name, completed: false, categoryId, subcategoryId, date, dueDate: null, isDday: false,
          startTime: startTime || null, endTime: (startTime && endTime) || null, notes,
          // 날짜가 없으면(저장소) 알림도 없음
          remindMinutes: date && isPushConfigured ? normalizeRemind(remind, !!startTime) : null,
        };
        if (repeating) await addTodoSeries(payload, repeatDates);
        else await addTodo(payload);
        if (categoryId) {
          writeLastCategory(categoryId);
          writeLastSubcategory(categoryId, subcategoryId);
        }
        setAdded(prev => [...prev, { key: Date.now(), kind, title: name, meta: [date ? shortDateLabel(date) : '저장소', category?.name ?? '', repeating ? `${repeatDates.length}번 반복` : ''].filter(Boolean).join(' · ') }]);
      }
      resetDetails();
      inputRef.current?.focus({ preventScroll: true });
    } catch {
      // 저장 실패 알림은 공통 처리(guard)가 띄움. 쓰던 내용은 그대로 둠
    } finally {
      setSaving(false);
    }
  }

  const { handle, style: dragStyle } = useDragToClose(onClose);

  const tags = [
    kind === 'dday' ? shortDateLabel(ddayDate) : itemDate ? shortDateLabel(itemDate) : '날짜 없이',
    kind === 'todo' && category ? (subcategory ? `${category.name} › ${subcategory.name}` : category.name) : '',
    kind !== 'dday' && startTime ? koTime(startTime) : '',
  ].filter(Boolean);
  const backToMain = () => setPanel('main');
  const customDate = !!itemDate && itemDate !== today && itemDate !== tomorrow;
  const remindOptions = startTime ? TIMED_REMIND_OPTIONS : ALL_DAY_REMIND_OPTIONS;
  const remindValue = normalizeRemind(remind, !!startTime);
  const addedKinds = new Set(added.map(a => a.kind));
  const addedLabel = addedKinds.size === 1 ? `방금 추가한 ${KINDS.find(([k]) => k === added[0].kind)![1]} ${added.length}개` : `방금 추가한 ${added.length}개`;

  const tools: { key: Panel; label: string; icon: React.ReactNode; active: boolean; disabled?: boolean; show: boolean }[] = [
    { key: 'time', label: startTime ? koTime(startTime) : '시간', icon: <Clock size={16} />, active: !!startTime, show: kind === 'todo' },
    { key: 'repeat', label: repeating ? REPEAT_FREQ_OPTIONS.find(([f]) => f === repeat.freq)![1] : '반복', icon: <Repeat size={16} />, active: repeating, disabled: !canRepeat, show: true },
    { key: 'remind', label: remindValue !== null ? (remindOptions.find(o => o.value === remindValue)?.label ?? '알림') : '알림', icon: <Bell size={16} />, active: remindValue !== null && !!itemDate, disabled: !itemDate, show: isPushConfigured },
    { key: 'memo', label: '메모', icon: <StickyNote size={16} />, active: !!notes.trim(), show: true },
  ];

  return (
    <div className="fixed inset-0 z-[60] bg-gray-950/45 animate-fade-in" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label="빠른 추가"
        className="absolute left-0 right-0 mx-auto w-full max-w-lg flex flex-col bg-white dark:bg-gray-900 rounded-t-3xl shadow-2xl animate-slide-in-bottom motion-reduce:animate-none"
        style={{
          bottom: keyboard,
          maxHeight: `calc(100dvh - ${keyboard}px - 12px)`,
          ...dragStyle,
        }}
        // 칩이나 버튼을 눌러도 이름 칸의 커서(키보드)가 그대로 있게
        onMouseDown={e => { if (!(e.target as HTMLElement).closest('input, textarea')) e.preventDefault(); }}>
        <div className="flex-shrink-0 flex justify-center pt-2 pb-2 touch-none cursor-grab" aria-hidden {...handle}>
          <span className="w-10 h-[5px] rounded-full bg-gray-300 dark:bg-gray-700" />
        </div>
        {/* 손잡이를 끌 수 없는 사람(화면 읽기 프로그램·키보드)을 위한 닫기 */}
        <button type="button" onClick={onClose} className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:right-3 focus:z-10 focus:px-3 focus:py-1.5 focus:rounded-lg focus:bg-gray-900 focus:text-white focus:text-sm">닫기</button>

        <div className={`flex-1 min-h-0 overflow-y-auto overscroll-contain ${keyboard ? 'pb-3' : 'pb-[max(12px,env(safe-area-inset-bottom))]'}`}>
          {panel === 'main' ? (
            <div className="flex flex-col gap-3">
              <div className="flex mx-4 p-1 rounded-xl bg-gray-100 dark:bg-gray-800" role="tablist" aria-label="추가할 것">
                {KINDS.map(([k, label]) => (
                  <button key={k} type="button" role="tab" aria-selected={kind === k} onClick={() => setKind(k)}
                    className={`flex-1 min-h-[36px] rounded-[9px] text-sm ${kind === k ? 'bg-white dark:bg-gray-950 font-bold text-gray-900 dark:text-white shadow' : 'font-semibold text-gray-500 dark:text-gray-400'}`}>
                    {label}
                  </button>
                ))}
              </div>

              {added.length > 0 && (
                <div aria-live="polite">
                  <p className="mx-5 text-xs font-bold text-gray-500 dark:text-gray-400">{addedLabel}</p>
                  <ul className="mx-4 mt-2 flex flex-col gap-1.5 max-h-[84px] overflow-y-auto">
                    {added.slice(-3).map(item => (
                      <li key={item.key} className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-200">
                        <Check size={15} strokeWidth={2.6} className="flex-shrink-0 text-leaf-600 dark:text-leaf-400" />
                        <span className="flex-1 min-w-0 truncate">{item.title}</span>
                        <span className="flex-shrink-0 text-xs text-gray-500 dark:text-gray-400">{item.meta}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex items-center gap-2.5 mx-4">
                <input ref={inputRef} value={title} onChange={e => setTitle(e.target.value)} maxLength={LIMITS.title}
                  onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); handleSave(); } }}
                  aria-label={`${KINDS.find(([k]) => k === kind)![1]} 이름`} placeholder={PLACEHOLDER[kind]} enterKeyHint="done" autoComplete="off"
                  className="flex-1 min-w-0 px-1 py-2 bg-transparent text-lg font-semibold text-gray-900 dark:text-white placeholder:font-medium placeholder:text-gray-400 dark:placeholder:text-gray-500 outline-none" />
                <button type="button" onClick={handleSave} disabled={!canSave} aria-label="추가"
                  className="flex-shrink-0 w-11 h-11 rounded-[14px] bg-leaf-600 active:bg-leaf-700 text-white flex items-center justify-center disabled:bg-leaf-300 dark:disabled:bg-leaf-900 dark:disabled:text-leaf-700">
                  <ArrowUp size={22} strokeWidth={2.6} />
                </button>
              </div>

              {kind === 'dday' ? (
                <>
                  <div className="mx-4 px-3.5 py-3 rounded-2xl bg-red-50 dark:bg-red-900/20 flex items-center justify-between">
                    <span className="text-sm font-semibold text-gray-900 dark:text-gray-100">{format(parseISO(ddayDate), 'yyyy년 M월 d일 EEEE', { locale: ko })}</span>
                    <span className="text-xl font-extrabold text-red-600 dark:text-red-400 tabular-nums">{ddayLabel(ddayDate)}</span>
                  </div>
                  <MiniMonthPicker value={ddayDate} onChange={setDdayDate} />
                  <label className="mx-4 flex items-center gap-3 min-h-[56px] px-3.5 rounded-2xl bg-gray-100 dark:bg-gray-800">
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-bold text-gray-900 dark:text-white">준비 계획도 같이 세우기</span>
                      <span className="block text-xs text-gray-500 dark:text-gray-400">이날까지 할 일을 날짜별로 나눠 드려요</span>
                    </span>
                    <input type="checkbox" checked={withPlan} onChange={e => setWithPlan(e.target.checked)} className="sr-only peer" />
                    <span aria-hidden className="flex-shrink-0 w-[46px] h-7 rounded-full bg-gray-300 dark:bg-gray-600 peer-checked:bg-leaf-600 peer-focus-visible:ring-2 peer-focus-visible:ring-leaf-400 relative transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-6 after:h-6 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-[18px]" />
                  </label>
                </>
              ) : (
                <>
                  <div className="flex gap-2 px-4 overflow-x-auto scrollbar-hide" role="group" aria-label="날짜">
                    <button type="button" aria-pressed={itemDate === today} onClick={() => pickDate(today)} className={`m-chip ${itemDate === today ? 'm-chip-on' : ''}`}>오늘</button>
                    <button type="button" aria-pressed={itemDate === tomorrow} onClick={() => pickDate(tomorrow)} className={`m-chip ${itemDate === tomorrow ? 'm-chip-on' : ''}`}>
                      내일{kind === 'todo' ? ` (${format(parseISO(tomorrow), 'EEE', { locale: ko })})` : ''}
                    </button>
                    <button type="button" aria-pressed={customDate} onClick={() => openPanel('date')} className={`m-chip ${customDate ? 'm-chip-on' : ''}`}>
                      {customDate && itemDate ? shortDateLabel(itemDate) : '날짜 고르기'}
                    </button>
                    {kind === 'todo' ? (
                      <button type="button" aria-pressed={date === null} onClick={() => pickDate(null)} className={`m-chip ${date === null ? 'm-chip-on' : ''}`}>날짜 없이</button>
                    ) : (
                      <button type="button" aria-pressed={multiDay} onClick={toggleMultiDay} className={`m-chip ${multiDay ? 'm-chip-on' : ''}`}>
                        {rangeEnd ? `~ ${shortDateLabel(rangeEnd)}` : '여러 날'}
                      </button>
                    )}
                  </div>

                  {kind === 'todo' ? (
                    categories.length > 0 && (
                      <>
                        <div className="flex gap-2 px-4 overflow-x-auto scrollbar-hide" role="group" aria-label="카테고리">
                          {categories.map(c => (
                            <button key={c.id} type="button" aria-pressed={c.id === categoryId} onClick={() => selectCategory(c.id)}
                              className={`m-chip ${c.id === categoryId ? 'm-chip-on' : ''}`}>
                              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: c.color }} aria-hidden />
                              {c.name}
                            </button>
                          ))}
                        </div>
                        {categorySubcats.length > 0 && (
                          <div className="flex gap-1.5 px-4 overflow-x-auto scrollbar-hide" role="group" aria-label="하위 카테고리">
                            {[{ id: null as string | null, name: '하위 없음' }, ...categorySubcats].map(s => (
                              <button key={s.id ?? 'none'} type="button" aria-pressed={s.id === subcategoryId} onClick={() => setSubcategoryId(s.id)}
                                className={`flex-shrink-0 h-9 px-3 rounded-full text-13px font-semibold whitespace-nowrap ${
                                  s.id === subcategoryId ? 'bg-gray-900 dark:bg-white text-white dark:text-gray-900' : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300'}`}>
                                {s.name}
                              </button>
                            ))}
                          </div>
                        )}
                      </>
                    )
                  ) : (
                    <>
                      <div className="flex items-stretch gap-2 px-4">
                        <TimeTile label="시작" value={startTime} tone="blue" emptyLabel="시간 없음"
                          onChange={v => { const [s, e] = shiftTimeRange(startTime, endTime, v); setStartTime(s); setEndTime(e); }} />
                        <TimeTile label="끝" value={endTime} disabled={!startTime} emptyLabel="없음" onChange={setEndTime} />
                        <button type="button" aria-pressed={!startTime} onClick={() => { setStartTime(''); setEndTime(''); }}
                          className={`m-chip h-auto min-h-[52px] ${!startTime ? 'm-chip-on' : ''}`}>종일</button>
                      </div>
                      {!timeOk && <p className="px-5 text-13px text-red-600 dark:text-red-400">끝 시간은 시작 시간보다 늦어야 해요</p>}
                      {multiDay && !rangeEnd && <p className="px-5 text-13px text-amber-700 dark:text-amber-400">끝나는 날을 골라 주세요. '여러 날'을 다시 누르면 하루 일정으로 돌아가요.</p>}
                    </>
                  )}

                  <div className="flex gap-1 px-2.5 pt-1.5 border-t border-gray-100 dark:border-gray-800">
                    {tools.filter(t => t.show).map(t => (
                      <button key={t.key} type="button" disabled={t.disabled} onClick={() => openPanel(t.key)}
                        className={`flex-1 min-w-0 min-h-[44px] flex items-center justify-center gap-1.5 text-13px font-semibold disabled:opacity-35 ${
                          t.active ? 'text-leaf-700 dark:text-leaf-300' : 'text-gray-600 dark:text-gray-300'}`}>
                        <span className="flex-shrink-0">{t.icon}</span>
                        <span className="truncate">{t.label}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          ) : panel === 'date' ? (
            <SubPanel title="날짜" summary={title.trim()} onBack={backToMain}>
              <DatePanel value={itemDate ?? ''} onChange={d => { pickDate(d); backToMain(); }} />
            </SubPanel>
          ) : panel === 'endDate' ? (
            <SubPanel title="끝나는 날" summary={title.trim()} tags={[`${shortDateLabel(itemDate ?? today)}부터`]} onBack={backToMain}>
              <DatePanel value={endDate} min={itemDate ?? today} onChange={d => { setEndDate(d); backToMain(); }} />
            </SubPanel>
          ) : panel === 'time' ? (
            <SubPanel title="시간" summary={title.trim()} tags={tags.slice(0, 2)} onBack={backToMain}>
              <TimePanel start={startTime} end={endTime} onChange={(s, e) => { setStartTime(s); setEndTime(e); }} />
            </SubPanel>
          ) : panel === 'repeat' ? (
            <SubPanel title="반복" summary={title.trim()} tags={[`${shortDateLabel(itemDate ?? today)}부터`, ...tags.slice(1, 2)]} onBack={backToMain}>
              <RepeatPanel startDate={itemDate ?? today} rule={repeat} onChange={setRepeat} count={repeatDates.length} itemLabel={kind === 'schedule' ? '일정' : '할 일'} />
            </SubPanel>
          ) : panel === 'remind' ? (
            <SubPanel title="알림" summary={title.trim()} tags={tags} onBack={backToMain}>
              <RemindPanel value={remind} onChange={setRemind} startTime={startTime} onLeave={onClose} />
            </SubPanel>
          ) : (
            <SubPanel title="메모" summary={title.trim()} tags={tags} onBack={backToMain}>
              <MemoPanel value={notes} onChange={setNotes} />
            </SubPanel>
          )}
        </div>
      </div>
    </div>
  );
}
