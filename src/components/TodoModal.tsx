import { archivedSubcategoryNamed, categoryChoices, isArchivedCategory, isArchivedSubcategory, subcategoryChoices } from '../lib/categoryArchive';
import { showToast } from '../lib/toast';
import { withTopicParticle } from '../lib/josa';
import { useState } from 'react';
import { X, Plus, Trash2, Clock, Flag, Check } from 'lucide-react';
import type { Todo } from '../types';
import { useApp } from '../context/AppContext';
import { buildRecurringDates } from '../lib/recurrence';
import type { RepeatRule } from '../lib/recurrence';
import RepeatPicker from './RepeatPicker';
import SeriesScopePicker from './SeriesScopePicker';
import type { SeriesScope } from './SeriesScopePicker';
import TimeRangeInput from './TimeRangeInput';
import { isValidTimeRange } from '../lib/timeRange';
import { LIMITS } from '../lib/limits';
import { useEscapeKey } from '../hooks/useEscapeKey';
import ReminderPicker from './ReminderPicker';
import { normalizeRemind } from '../lib/reminder';

interface Props {
  todo?: Todo;
  defaultDate?: string;
  defaultTime?: string;
  defaultCategoryId?: string | null;
  defaultSubcategoryId?: string | null;
  defaultTitle?: string; // 빠른 입력창에 쓰던 제목을 상세 추가로 이어서 쓸 때
  onClose: () => void;
}

export default function TodoModal({ todo, defaultDate, defaultTime, defaultCategoryId, defaultSubcategoryId, defaultTitle, onClose }: Props) {
  useEscapeKey(onClose);
  const {
    todos, addTodo, updateTodo, deleteTodo, categories, subcategories, addSubcategory,
    addTodoSeries, updateTodoSeries, deleteTodoSeries,
  } = useApp();

  const [title, setTitle] = useState(todo?.title ?? defaultTitle ?? '');
  const [date, setDate] = useState(todo?.date ?? defaultDate ?? '');
  const [dueDate, setDueDate] = useState(todo?.dueDate ?? '');
  const [isDday, setIsDday] = useState(todo?.isDday ?? false);
  const [startTime, setStartTime] = useState(todo?.startTime ?? defaultTime ?? '');
  const [endTime, setEndTime] = useState(todo?.endTime ?? '');
  const [categoryId, setCategoryId] = useState<string | null>(todo?.categoryId ?? defaultCategoryId ?? null);
  const [subcategoryId, setSubcategoryId] = useState<string | null>(todo?.subcategoryId ?? defaultSubcategoryId ?? null);
  const [addingSubcat, setAddingSubcat] = useState(false);
  const [newSubcatName, setNewSubcatName] = useState('');
  const [notes, setNotes] = useState(todo?.notes ?? '');
  const [remind, setRemind] = useState<number | null>(todo?.remindMinutes ?? null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, setSaving] = useState(false);
  const isEdit = !!todo;

  // 반복으로 만든 할 일을 수정/삭제할 때 적용 범위
  const seriesId = todo?.seriesId ?? null;
  const seriesItems = seriesId ? todos.filter(t => t.seriesId === seriesId) : [];
  const inSeriesMode = seriesItems.length > 1;

  // 반복: 각 회차는 독립된 할 일로 만들어지고 seriesId로 묶여서, 나중에 이 회차만/이후 모두/전체를 골라 수정·삭제할 수 있음.
  // 새 할 일뿐 아니라 아직 반복이 아닌 기존 할 일도 반복으로 바꿀 수 있음 (이 할 일이 첫 회차가 되고 이후 날짜가 추가됨)
  const canRepeat = !inSeriesMode;
  const [repeat, setRepeat] = useState<RepeatRule>({ freq: 'none', weekdays: [], until: '' });
  const repeating = canRepeat && repeat.freq !== 'none';
  const repeatDates = repeating ? buildRecurringDates(date, repeat) : [];
  const newRepeatCount = isEdit ? repeatDates.filter(d => d !== date).length : repeatDates.length;
  const [scope, setScope] = useState<SeriesScope>('one');
  // "이후 모두"의 기준 날짜: 이 할 일의 원래 날짜 (저장소로 옮겨 날짜가 없으면 전체와 같게 취급)
  const scopeFromDate = scope === 'following' ? (todo?.date ?? null) : null;
  const followingCount = todo?.date ? seriesItems.filter(t => t.date && t.date >= todo.date!).length : seriesItems.length;
  const canSave = !!title.trim() && !saving && (!repeating || repeatDates.length > 0) && isValidTimeRange(startTime, endTime);
  // 보관한 하위카테고리는 빼되, 이 할 일이 이미 거기 있으면 보여줌 (모르는 사이에 분류가 풀리지 않게)
  const categorySubcats = subcategoryChoices(subcategories, categoryId, todo?.subcategoryId);

  function selectCategory(id: string | null) {
    setCategoryId(id);
    setSubcategoryId(null); // 카테고리를 바꾸면 이전 카테고리의 하위카테고리 선택은 무효화
    setAddingSubcat(false);
  }

  async function handleCreateSubcategory() {
    const name = newSubcatName.trim();
    if (!name || !categoryId) return;
    if (archivedSubcategoryNamed(subcategories, categoryId, name)) { showToast(`${withTopicParticle(`'${name}'`)} 보관한 하위카테고리에 있어요. 카테고리 관리에서 다시 꺼내 쓸 수 있어요`, 'info', 5000); return; }
    await addSubcategory(categoryId, name);
    // 방금 만든 하위카테고리를 곧바로 선택 (subcategories 갱신 후 이름으로 찾음)
    setNewSubcatName('');
    setAddingSubcat(false);
  }

  async function handleSave() {
    if (!canSave) return;
    const payload = {
      title: title.trim(),
      completed: todo?.completed ?? false,
      categoryId,
      subcategoryId,
      date: date || null,
      dueDate: dueDate || null,
      isDday: Boolean((date || dueDate) && isDday),
      startTime: startTime || null,
      endTime: (startTime && endTime) || null,
      notes,
      // 날짜가 없으면(저장소) 알림도 없음
      remindMinutes: date ? normalizeRemind(remind, !!startTime) : null,
    };
    setSaving(true);
    try {
      if (isEdit && repeating && newRepeatCount > 0) {
        // 기존 할 일을 반복으로 바꾸기: 이 할 일은 그대로 저장하고, 나머지 날짜에 새로(미완료로) 만들어 같은 반복으로 묶음
        await updateTodo(todo.id, payload);
        await addTodoSeries({ ...payload, completed: false }, repeatDates.filter(d => d !== date), todo.id);
      } else if (isEdit) {
        if (inSeriesMode && scope !== 'one' && seriesId) {
          // 제목/카테고리/시간/메모는 선택한 범위 전체에, 날짜·마감일·D-Day는 이 할 일에만 적용
          await updateTodoSeries(seriesId, scopeFromDate, {
            title: payload.title, categoryId, subcategoryId, startTime: payload.startTime, endTime: payload.endTime, notes,
            remindMinutes: payload.remindMinutes,
          });
          await updateTodo(todo.id, { date: payload.date, dueDate: payload.dueDate, isDday: payload.isDday });
        } else {
          await updateTodo(todo.id, payload);
        }
      } else if (repeating) {
        await addTodoSeries(payload, repeatDates);
      } else {
        await addTodo(payload);
      }
      onClose();
    } finally {
      setSaving(false);
    }
  }

  function handleDelete() {
    if (!todo) return;
    if (inSeriesMode && scope !== 'one' && seriesId) deleteTodoSeries(seriesId, scopeFromDate);
    else deleteTodo(todo.id);
    onClose();
  }
  const deleteCount = inSeriesMode ? (scope === 'all' ? seriesItems.length : scope === 'following' ? followingCount : 1) : 1;

  function handleBackdrop(e: React.MouseEvent<HTMLDivElement>) {
    if (e.target === e.currentTarget) onClose();
  }

  return (
    <div
      className="modal-overlay"
      onClick={handleBackdrop}
    >
      <div role="dialog" aria-modal="true" aria-label={isEdit ? '할 일 편집' : '새 할 일'} className="modal-panel max-w-lg">
        {/* Header */}
        <div className="flex items-center justify-between px-6 pt-5 pb-3 border-b border-gray-100 dark:border-gray-800">
          <h2 className="text-base font-semibold text-gray-900 dark:text-white">
            {isEdit ? '할 일 편집' : '새 할 일'}
          </h2>
          <button
            onClick={onClose}
            aria-label="닫기"
            className="w-8 h-8 touch:w-10 touch:h-10 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center text-gray-500 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {/* Title */}
          <div>
            <label className="block text-13px font-medium text-gray-700 dark:text-gray-300 mb-1.5">제목</label>
            <input maxLength={LIMITS.title}
              // 손가락으로 쓰는 기기에서 있던 할 일을 열 때는 커서를 넣지 않음 (열자마자 키보드가 화면 절반을 가리지 않게)
              autoFocus={!isEdit || !window.matchMedia('(pointer: coarse)').matches}
              type="text"
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder="할 일을 입력하세요"
              className="w-full px-3.5 py-2.5 rounded-lg bg-white dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 shadow-sm text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-leaf-500/25 focus:border-leaf-500 transition text-sm"
              onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) handleSave(); }}
            />
          </div>

          {/* Date + Time */}
          <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3">
            <div>
              <label className="block text-13px font-medium text-gray-700 dark:text-gray-300 mb-1.5">날짜</label>
              <input
                type="date"
                value={date}
                onChange={e => setDate(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg bg-white dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 shadow-sm text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-leaf-500/25 focus:border-leaf-500 transition text-sm"
              />
            </div>
            <div>
              <label className="flex items-center gap-1 text-13px font-medium text-gray-700 dark:text-gray-300 mb-1.5">
                <Clock size={11} />
                시간
                <span className="font-normal text-gray-500 dark:text-gray-400">(끝 시간은 선택)</span>
              </label>
              <TimeRangeInput start={startTime} end={endTime} onChange={(s, e) => { setStartTime(s); setEndTime(e); }}
                inputClassName="w-full min-w-0 px-3 py-2.5 rounded-lg bg-white dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 shadow-sm text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-leaf-500/25 focus:border-leaf-500 transition text-sm" />
            </div>
          </div>

          <ReminderPicker value={remind} onChange={setRemind} hasDate={!!date} hasTime={!!startTime} onLeave={onClose} />

          {/* Due date (작업할 날짜와는 별개인 마감일) */}
          <div>
            <label className="flex items-center gap-1 text-13px font-medium text-gray-700 dark:text-gray-300 mb-1.5">
              <Flag size={11} />
              마감일
            </label>
            <input
              type="date"
              value={dueDate}
              onChange={e => setDueDate(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg bg-white dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 shadow-sm text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-leaf-500/25 focus:border-leaf-500 transition text-sm"
            />
            <label className={`flex items-center gap-2 mt-2 touch:min-h-[40px] text-xs touch:text-13px ${(date || dueDate) ? 'text-gray-500 dark:text-gray-400 cursor-pointer' : 'text-gray-300 dark:text-gray-600 cursor-not-allowed'}`}>
              <input
                type="checkbox"
                checked={isDday}
                disabled={!date && !dueDate}
                onChange={e => setIsDday(e.target.checked)}
                className="flex-shrink-0 w-3.5 h-3.5 touch:w-5 touch:h-5 rounded accent-leaf-500"
              />
              홈 화면 D-Day 목록에도 표시 (마감일이 있으면 마감일, 없으면 날짜 기준)
            </label>
          </div>

          {/* Repeat (새 할 일, 또는 아직 반복이 아닌 기존 할 일) */}
          {canRepeat && (
            <RepeatPicker startDate={date} rule={repeat} onChange={setRepeat} occurrenceCount={repeatDates.length} itemLabel="할 일" convertingExisting={isEdit} />
          )}

          {/* 반복 할 일 수정 시 적용 범위 */}
          {isEdit && inSeriesMode && (
            <SeriesScopePicker scope={scope} onChange={setScope} seriesCount={seriesItems.length} followingCount={followingCount} />
          )}

          {/* Category */}
          <div>
            <label className="block text-13px font-medium text-gray-700 dark:text-gray-300 mb-1.5">카테고리</label>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => selectCategory(null)}
                className={`px-3 py-1.5 touch:min-h-[40px] touch:text-13px rounded-lg text-xs font-medium border transition-all ${
                  categoryId === null
                    ? 'bg-leaf-600 border-leaf-600 text-white'
                    : 'bg-transparent border-gray-200 dark:border-gray-700 text-gray-500 dark:text-gray-400 hover:border-gray-400'
                }`}
              >
                없음
              </button>
              {categoryChoices(categories, todo?.categoryId ?? defaultCategoryId).map(cat => (
                <button
                  key={cat.id}
                  onClick={() => selectCategory(cat.id)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 touch:min-h-[40px] touch:text-13px rounded-lg text-xs font-medium border transition-all ${
                    categoryId === cat.id
                      ? 'border-transparent text-gray-800'
                      : 'bg-transparent border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:border-gray-400'
                  }`}
                  style={categoryId === cat.id ? { backgroundColor: cat.color } : {}}
                >
                  <span
                    className="w-2 h-2 rounded-full flex-shrink-0"
                    style={{ backgroundColor: categoryId === cat.id ? 'rgba(0,0,0,0.35)' : cat.color }}
                  />
                  {cat.name}
                  {isArchivedCategory(cat) && <span className="text-10px font-normal opacity-75">보관됨</span>}
                </button>
              ))}
            </div>
          </div>

          {/* Subcategory (선택한 카테고리 하위의 그룹) */}
          {categoryId && (
            <div>
              <label className="block text-13px font-medium text-gray-700 dark:text-gray-300 mb-1.5">하위카테고리 (선택)</label>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => setSubcategoryId(null)}
                  className={`px-3 py-1.5 touch:min-h-[40px] touch:text-13px rounded-lg text-xs font-medium border transition-all ${
                    subcategoryId === null
                      ? 'bg-leaf-600 border-leaf-600 text-white'
                      : 'bg-transparent border-gray-200 dark:border-gray-700 text-gray-500 dark:text-gray-400 hover:border-gray-400'
                  }`}
                >
                  없음
                </button>
                {categorySubcats.map(sc => (
                  <button
                    key={sc.id}
                    onClick={() => setSubcategoryId(sc.id)}
                    className={`px-3 py-1.5 touch:min-h-[40px] touch:text-13px rounded-lg text-xs font-medium border transition-all ${
                      subcategoryId === sc.id
                        ? 'bg-leaf-600 border-leaf-600 text-white'
                        : 'bg-transparent border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:border-gray-400'
                    }`}
                  >
                    {sc.name}
                    {isArchivedSubcategory(sc) && <span className="ml-1 text-10px font-normal opacity-75">보관됨</span>}
                  </button>
                ))}
                {addingSubcat ? (
                  <div className="flex items-center gap-1">
                    <input maxLength={LIMITS.subcategoryName}
                      autoFocus
                      type="text"
                      value={newSubcatName}
                      onChange={e => setNewSubcatName(e.target.value)}
                      placeholder="이름"
                      onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) handleCreateSubcategory(); if (e.key === 'Escape') { e.preventDefault(); setAddingSubcat(false); } }}
                      onBlur={() => { if (!newSubcatName.trim()) setAddingSubcat(false); }}
                      className="w-24 px-2.5 py-1.5 rounded-lg text-xs bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-leaf-400"
                    />
                    <button onClick={handleCreateSubcategory} className="w-7 h-7 touch:w-10 touch:h-10 rounded-lg bg-leaf-600 text-white flex items-center justify-center flex-shrink-0">
                      <Check size={13} />
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => setAddingSubcat(true)}
                    className="flex items-center gap-1 px-3 py-1.5 touch:min-h-[40px] touch:text-13px rounded-lg text-xs font-medium border border-dashed border-gray-300 dark:border-gray-600 text-gray-500 dark:text-gray-400 hover:text-leaf-500 hover:border-leaf-400 transition-all"
                  >
                    <Plus size={12} />
                    새로 만들기
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Notes */}
          <div>
            <label className="block text-13px font-medium text-gray-700 dark:text-gray-300 mb-1.5">메모</label>
            <textarea maxLength={LIMITS.longText}
              value={notes}
              onChange={e => setNotes(e.target.value)}
              placeholder="메모를 입력하세요 (선택)"
              rows={3}
              className="w-full px-3.5 py-2.5 rounded-lg bg-white dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 shadow-sm text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-leaf-500/25 focus:border-leaf-500 transition text-sm resize-none"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-gray-100 dark:border-gray-800 flex gap-3">
          {isEdit && (
            confirmDelete ? (
              <div className="flex items-center gap-1.5">
                <button onClick={() => setConfirmDelete(false)}
                  className="px-3 py-2.5 rounded-lg text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-800 text-sm font-medium">취소</button>
                <button onClick={handleDelete}
                  className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-semibold">
                  <Trash2 size={15} />
                  {deleteCount > 1 ? `${deleteCount}개 삭제` : '정말 삭제'}
                </button>
              </div>
            ) : (
              <button
                onClick={() => setConfirmDelete(true)}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-red-500 border border-red-200 dark:border-red-900/40 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors text-sm font-medium"
              >
                <Trash2 size={15} />
                삭제
              </button>
            )
          )}
          <button
            onClick={onClose}
            className="flex-1 py-2.5 rounded-lg text-gray-600 dark:text-gray-300 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors text-sm font-medium"
          >
            취소
          </button>
          <button
            onClick={handleSave}
            disabled={!canSave}
            className="flex-1 py-2.5 rounded-lg bg-leaf-600 hover:bg-leaf-700 disabled:opacity-40 text-white transition-colors text-sm font-semibold"
          >
            {saving ? '저장 중...'
              : repeating && newRepeatCount > 0 ? (isEdit ? `저장 + ${newRepeatCount}개 추가` : `${newRepeatCount}개 추가`)
              : '저장'}
          </button>
        </div>
      </div>
    </div>
  );
}
