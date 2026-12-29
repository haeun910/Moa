import { useState } from 'react';
import { categoriesOrigin } from '../lib/navBack';
import { Plus, Trash2, Edit2, X, ChevronLeft, ChevronDown, ChevronUp, Check, GripVertical, Layers, PackageCheck, PackageOpen } from 'lucide-react';
import {
  DndContext, closestCenter, PointerSensor, TouchSensor, useSensor, useSensors,
} from '@dnd-kit/core';
import {
  SortableContext, verticalListSortingStrategy, useSortable, arrayMove,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { DragEndEvent } from '@dnd-kit/core';
import { showToast } from '../lib/toast';
import { useApp } from '../context/AppContext';
import type { Category, Subcategory } from '../types';
import { LIMITS } from '../lib/limits';
import { categoryTodoCounts, isArchivedSubcategory, sortArchived, subcategoryTodoCounts } from '../lib/categoryArchive';
import { withObjectParticle, withTopicParticle } from '../lib/josa';

// 하위카테고리 한 줄: 드래그로 순서를 바꿀 수 있음
function SortableSubcategoryRow({
  sc, editing, editName, editNotes, confirmDelete, confirmArchive,
  onStartEdit, onEditName, onEditNotes, onSaveEdit, onCancelEdit, onDelete, onCancelDelete, onArchive, onCancelArchive,
}: {
  sc: Subcategory;
  editing: boolean;
  editName: string;
  editNotes: string;
  confirmDelete: boolean;
  confirmArchive: boolean;
  onStartEdit: () => void;
  onEditName: (v: string) => void;
  onEditNotes: (v: string) => void;
  onSaveEdit: () => void;
  onCancelEdit: () => void;
  onDelete: () => void;
  onCancelDelete: () => void;
  onArchive: () => void;
  onCancelArchive: () => void;
}) {
  const { todos } = useApp();
  const { total: todoCount, unfinished: unfinishedCount } = subcategoryTodoCounts(todos, sc.id);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: sc.id });
  const style = { transform: CSS.Transform.toString(transform), transition };

  if (editing) {
    return (
      <div ref={setNodeRef} style={style} className="py-1.5 space-y-2">
        <input maxLength={LIMITS.subcategoryName}
          autoFocus
          value={editName}
          onChange={e => onEditName(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) onSaveEdit(); if (e.key === 'Escape') onCancelEdit(); }}
          className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 shadow-sm text-sm text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-leaf-400"
        />
        <textarea maxLength={LIMITS.longText}
          value={editNotes}
          onChange={e => onEditNotes(e.target.value)}
          placeholder="메모 (저장소 화면에서만 보여요, 선택) · Enter로 줄바꿈"
          rows={3}
          className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 shadow-sm text-sm text-gray-900 dark:text-white resize-y min-h-[72px] focus:outline-none focus:ring-1 focus:ring-leaf-400 placeholder-gray-400"
        />
        <div className="flex gap-1.5">
          <button onClick={onCancelEdit} className="flex-1 py-1.5 rounded-lg bg-gray-100 dark:bg-gray-800 text-xs text-gray-600 dark:text-gray-400">취소</button>
          <button onClick={onSaveEdit} className="flex-1 py-1.5 rounded-lg bg-leaf-600 text-white text-xs font-semibold">저장</button>
        </div>
      </div>
    );
  }

  return (
    <div ref={setNodeRef} style={style} className={isDragging ? 'opacity-50' : ''}>
    <div className="flex items-center gap-2 py-1">
      <span {...listeners} {...attributes} aria-label="순서 바꾸기" className="relative touch:after:absolute touch:after:-inset-3 touch:after:content-[''] text-gray-400 dark:text-gray-500 cursor-grab active:cursor-grabbing touch-none flex-shrink-0">
        <GripVertical size={13} />
      </span>
      <span className="flex-1 min-w-0">
        <span className="block text-sm text-gray-600 dark:text-gray-300 truncate">{sc.name}</span>
        {sc.notes && <span className="block text-11px text-gray-500 dark:text-gray-400 whitespace-pre-line break-words line-clamp-3">{sc.notes}</span>}
      </span>
      <button onClick={onStartEdit} aria-label={`${sc.name} 편집`}
        className="text-gray-500 dark:text-gray-400 hover:text-leaf-500 transition-colors p-1 touch:p-3 touch:-m-1 flex-shrink-0">
        <Edit2 size={12} />
      </button>
      {confirmArchive ? (
        <div className="flex items-center gap-1 flex-shrink-0">
          <button onClick={onCancelArchive} className="text-10px px-1.5 py-1 touch:text-13px touch:px-3 touch:py-2.5 rounded-md bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300">취소</button>
          <button onClick={onArchive} className="text-10px px-1.5 py-1 touch:text-13px touch:px-3 touch:py-2.5 rounded-md bg-gray-900 dark:bg-gray-100 text-white dark:text-gray-900 font-medium">보관</button>
        </div>
      ) : !confirmDelete && (
        <button onClick={onArchive} aria-label={`${sc.name} 보관`} title="보관하기 (끝난 하위카테고리)"
          className="text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100 transition-colors p-1 touch:p-3 touch:-m-1 flex-shrink-0">
          <PackageCheck size={12} />
        </button>
      )}
      {confirmArchive ? null : confirmDelete ? (
        <div className="flex items-center gap-1 flex-shrink-0">
          <button onClick={onCancelDelete} className="text-10px px-1.5 py-1 touch:text-13px touch:px-3 touch:py-2.5 rounded-md bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300">취소</button>
          <button onClick={onDelete} className="text-10px px-1.5 py-1 touch:text-13px touch:px-3 touch:py-2.5 rounded-md bg-red-500 text-white font-medium">삭제</button>
        </div>
      ) : (
        <button onClick={onDelete} aria-label={`${sc.name} 삭제`}
          className="text-gray-500 dark:text-gray-400 hover:text-red-500 transition-colors p-1 touch:p-3 touch:-m-1 flex-shrink-0">
          <Trash2 size={12} />
        </button>
      )}
    </div>
    {confirmDelete && (
      <p role="alert" className="pb-1.5 text-xs leading-relaxed text-red-600 dark:text-red-400">
        {subcategoryDeleteWarning(todoCount)}
      </p>
    )}
    {confirmArchive && (
      <p role="status" className="pb-1.5 text-xs leading-relaxed text-gray-600 dark:text-gray-300">
        {archiveNote(todoCount, unfinishedCount)}
      </p>
    )}
    </div>
  );
}

function subcategoryDeleteWarning(todoCount: number): string {
  return `${todoCount > 0 ? `할 일 ${todoCount}개는 지워지지 않고 하위 분류만 풀려요. ` : ''}지우면 되돌릴 수 없어요.`;
}

// 보관한 하위카테고리 한 줄: 다시 꺼내기, 완전히 지우기
function ArchivedSubcategoryRow({ sc, confirmDelete, onRestore, onDelete, onCancelDelete }: {
  sc: Subcategory;
  confirmDelete: boolean;
  onRestore: () => void;
  onDelete: () => void;
  onCancelDelete: () => void;
}) {
  const { todos } = useApp();
  const { total } = subcategoryTodoCounts(todos, sc.id);
  const date = sc.archivedAt ? archivedDateLabel(sc.archivedAt) : '';
  return (
    <div>
      <div className="flex items-center gap-2 py-1">
        <span className="flex-1 min-w-0">
          <span className="block text-sm text-gray-500 dark:text-gray-400 truncate">{sc.name}</span>
          <span className="block text-11px text-gray-500 dark:text-gray-400">할 일 {total}개{date && ` · ${date} 보관`}</span>
        </span>
        {confirmDelete ? (
          <div className="flex items-center gap-1 flex-shrink-0">
            <button onClick={onCancelDelete} className="text-10px px-1.5 py-1 touch:text-13px touch:px-3 touch:py-2.5 rounded-md bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300">취소</button>
            <button onClick={onDelete} className="text-10px px-1.5 py-1 touch:text-13px touch:px-3 touch:py-2.5 rounded-md bg-red-500 text-white font-medium">삭제</button>
          </div>
        ) : (
          <>
            <button onClick={onRestore} aria-label={`${sc.name} 다시 꺼내기`}
              className="flex items-center gap-1 text-11px font-medium px-2 py-1 touch:text-13px touch:px-2.5 touch:py-2 rounded-md border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:border-leaf-500 hover:text-leaf-600 dark:hover:text-leaf-400 transition-colors flex-shrink-0">
              <PackageOpen size={12} />
              다시 꺼내기
            </button>
            <button onClick={onDelete} aria-label={`${sc.name} 삭제`}
              className="text-gray-500 dark:text-gray-400 hover:text-red-500 transition-colors p-1 touch:p-3 touch:-m-1 flex-shrink-0">
              <Trash2 size={12} />
            </button>
          </>
        )}
      </div>
      {confirmDelete && (
        <p role="alert" className="pb-1.5 text-xs leading-relaxed text-red-600 dark:text-red-400">{subcategoryDeleteWarning(total)}</p>
      )}
    </div>
  );
}

// 카테고리 하나의 하위카테고리 목록을 이름/메모 변경·삭제·추가·순서 변경(드래그)할 수 있게 관리.
function SubcategoryManager({ categoryId }: { categoryId: string }) {
  const { subcategories, addSubcategory, updateSubcategory, deleteSubcategory, reorderSubcategories, archiveSubcategory, unarchiveSubcategory } = useApp();
  const ofCategory = subcategories.filter(s => s.categoryId === categoryId);
  const list = ofCategory.filter(s => !isArchivedSubcategory(s));
  const archived = sortArchived(ofCategory);
  const [confirmArchiveId, setConfirmArchiveId] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 5 } }),
  );

  function startEdit(sc: Subcategory) { setEditingId(sc.id); setEditName(sc.name); setEditNotes(sc.notes ?? ''); setConfirmDeleteId(null); setConfirmArchiveId(null); }
  // 같은 카테고리 안에 같은 이름이 또 생기면 목록에서 구분할 수 없으므로 막음
  function nameTaken(name: string, exceptId?: string) {
    const same = ofCategory.find(s => s.id !== exceptId && s.name.trim() === name);
    if (same) {
      showToast(same.archivedAt
        ? `${withTopicParticle(`'${name}'`)} 보관한 하위카테고리에 있어요. 아래 보관한 하위카테고리에서 다시 꺼내 쓸 수 있어요`
        : `'${name}' 하위카테고리가 이미 있어요`, 'info', same.archivedAt ? 5000 : undefined);
    }
    return !!same;
  }
  async function handleArchive(sc: Subcategory) {
    if (confirmArchiveId !== sc.id) { setConfirmArchiveId(sc.id); setConfirmDeleteId(null); setEditingId(null); return; }
    setConfirmArchiveId(null);
    try {
      await archiveSubcategory(sc.id);
    } catch {
      return; // 저장 실패 알림은 이미 뜸
    }
    showToast(`${withObjectParticle(sc.name)} 보관했어요`, 'success', 5000, {
      label: '되돌리기',
      onClick: () => { unarchiveSubcategory(sc.id, { keepOrder: true }).catch(() => {}); },
    });
  }
  async function handleRestore(sc: Subcategory) {
    try {
      await unarchiveSubcategory(sc.id);
    } catch {
      return;
    }
    showToast(`${withObjectParticle(sc.name)} 다시 꺼냈어요`, 'success');
  }
  function handleDeleteClick(id: string) {
    if (confirmDeleteId === id) { deleteSubcategory(id); setConfirmDeleteId(null); }
    else { setConfirmDeleteId(id); setConfirmArchiveId(null); }
  }
  async function saveEdit() {
    const name = editName.trim();
    if (editingId && name) {
      if (nameTaken(name, editingId)) return;
      await updateSubcategory(editingId, { name, notes: editNotes.trim() || null });
    }
    setEditingId(null);
  }
  async function handleAdd() {
    const name = newName.trim();
    if (!name) { setAdding(false); return; }
    if (nameTaken(name)) return;
    await addSubcategory(categoryId, name);
    setNewName(''); setAdding(false);
  }
  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = list.findIndex(s => s.id === active.id);
    const newIndex = list.findIndex(s => s.id === over.id);
    reorderSubcategories(arrayMove(list, oldIndex, newIndex).map(s => s.id));
  }

  return (
    <div className="pl-9 pr-2 pb-3 space-y-1.5">
      {list.length === 0 && !adding && (
        <p className="text-xs text-gray-500 dark:text-gray-400 py-1">하위카테고리가 없어요</p>
      )}
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={list.map(s => s.id)} strategy={verticalListSortingStrategy}>
          {list.map(sc => (
            <SortableSubcategoryRow
              key={sc.id}
              sc={sc}
              editing={editingId === sc.id}
              editName={editName}
              editNotes={editNotes}
              confirmDelete={confirmDeleteId === sc.id}
              confirmArchive={confirmArchiveId === sc.id}
              onStartEdit={() => startEdit(sc)}
              onEditName={setEditName}
              onEditNotes={setEditNotes}
              onSaveEdit={saveEdit}
              onCancelEdit={() => setEditingId(null)}
              onDelete={() => handleDeleteClick(sc.id)}
              onCancelDelete={() => setConfirmDeleteId(null)}
              onArchive={() => handleArchive(sc)}
              onCancelArchive={() => setConfirmArchiveId(null)}
            />
          ))}
        </SortableContext>
      </DndContext>
      {adding ? (
        <div className="flex items-center gap-2 py-1">
          <input maxLength={LIMITS.subcategoryName}
            autoFocus
            value={newName}
            onChange={e => setNewName(e.target.value)}
            placeholder="하위카테고리 이름"
            onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) handleAdd(); if (e.key === 'Escape') setAdding(false); }}
            onBlur={() => { if (!newName.trim()) setAdding(false); }}
            className="flex-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 shadow-sm text-sm text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-leaf-400"
          />
          <button onClick={handleAdd} className="w-7 h-7 rounded-lg bg-leaf-600 text-white flex items-center justify-center flex-shrink-0">
            <Check size={13} />
          </button>
        </div>
      ) : (
        <button onClick={() => setAdding(true)}
          className="flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400 hover:text-leaf-500 dark:hover:text-leaf-400 transition-colors pt-0.5">
          <Plus size={12} />
          하위카테고리 추가
        </button>
      )}
      {archived.length > 0 && (
        <div className="pt-2">
          <button onClick={() => setShowArchived(v => !v)} aria-expanded={showArchived} aria-controls={`archived-subcats-${categoryId}`}
            className="flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100 transition-colors py-0.5 touch:py-2">
            <PackageCheck size={12} />
            보관한 하위카테고리 {archived.length}개
            {showArchived ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
          </button>
          {showArchived && (
            <div id={`archived-subcats-${categoryId}`} className="mt-1 space-y-1">
              {archived.map(sc => (
                <ArchivedSubcategoryRow key={sc.id} sc={sc}
                  confirmDelete={confirmDeleteId === sc.id}
                  onRestore={() => handleRestore(sc)}
                  onDelete={() => handleDeleteClick(sc.id)}
                  onCancelDelete={() => setConfirmDeleteId(null)}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// 색상 종류를 10개 → 20개로 확장 (요청: "카테고리 색상 더 다양하게, 총 20가지 정도")
const PRESET_COLORS = [
  '#7B7FE0', '#9B7FDB', '#DB7FAE', '#DE7373', '#E0985A',
  '#C99A3A', '#5FB98A', '#5FB4C2', '#6B98E0', '#8891A0',
  '#D65D5D', '#D6C247', '#8FBF4D', '#4FAE6C', '#4FB8D6',
  '#5C6BC0', '#A0729B', '#C766A8', '#B5793D', '#7D8F4F',
];

interface ItemProps {
  cat: Category;
  editingId: string | null;
  editName: string;
  editColor: string;
  editDescription: string;
  confirmDeleteId: string | null;
  confirmArchiveId: string | null;
  onStartEdit: (id: string) => void;
  onSaveEdit: () => void;
  onCancelEdit: () => void;
  onEditName: (v: string) => void;
  onEditColor: (v: string) => void;
  onEditDescription: (v: string) => void;
  onDelete: (id: string) => void;
  onCancelDelete: () => void;
  onArchive: (id: string) => void;
  onCancelArchive: () => void;
}

// 카테고리를 지우면 실제로 무슨 일이 생기는지 (하위카테고리는 함께 지워지고 할 일은 분류만 풀림)
function deleteCategoryWarning(subcatCount: number, todoCount: number): string {
  const parts: string[] = [];
  if (subcatCount > 0) parts.push(`하위카테고리 ${subcatCount}개가 함께 지워져요`);
  if (todoCount > 0) parts.push(`할 일 ${todoCount}개는 지워지지 않고 분류 없음으로 바뀌어요`);
  if (parts.length === 0) return '지우면 되돌릴 수 없어요.';
  return `${parts.join('. ')}. 되돌릴 수 없어요.`;
}

// 보관하면 무슨 일이 생기는지 (할 일은 그대로, 끝내지 않은 할 일은 홈과 밀린 할 일에서 빠짐). 카테고리·하위카테고리 공통
function archiveNote(total: number, unfinished: number): string {
  const keep = total > 0
    ? `할 일 ${total}개는 지워지지 않고, 다시 꺼내면 그대로 돌아와요.`
    : '다시 꺼내면 그대로 돌아와요.';
  const away = unfinished > 0 ? ` 끝내지 않은 할 일 ${unfinished}개는 홈과 밀린 할 일에서 빠져요.` : '';
  return `보관하면 할 일을 추가할 때 고르는 칸과 홈, 저장소에서 빠지고 달력에는 기록으로 남아요. ${keep}${away}`;
}

function SortableCategoryItem({
  cat, editingId, editName, editColor, editDescription, confirmDeleteId, confirmArchiveId,
  onStartEdit, onSaveEdit, onCancelEdit, onEditName, onEditColor, onEditDescription, onDelete, onCancelDelete, onArchive, onCancelArchive,
}: ItemProps) {
  const { subcategories, todos } = useApp();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: cat.id });
  const { total: todoCount, unfinished: unfinishedCount } = categoryTodoCounts(todos, cat.id);
  const style = { transform: CSS.Transform.toString(transform), transition };
  const [showSubcats, setShowSubcats] = useState(false);
  const subcatCount = subcategories.filter(s => s.categoryId === cat.id).length; // 지울 때 함께 지워지는 수 (보관한 것 포함)
  const activeSubcatCount = subcategories.filter(s => s.categoryId === cat.id && !isArchivedSubcategory(s)).length;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`border-b border-gray-100 dark:border-gray-800 last:border-b-0 bg-white dark:bg-gray-900 ${isDragging ? 'opacity-50 shadow-lg z-50' : ''}`}
    >
    <div className="px-4 py-3">
      {editingId === cat.id ? (
        <div className="space-y-3">
          <input maxLength={LIMITS.categoryName} value={editName} onChange={e => onEditName(e.target.value)}
            className="w-full px-3 py-2 rounded-lg bg-white dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 shadow-sm text-gray-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-leaf-500/25 focus:border-leaf-500"
            onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) onSaveEdit(); }}
          />
          <textarea maxLength={LIMITS.longText} value={editDescription} onChange={e => onEditDescription(e.target.value)}
            placeholder="설명 (저장소 화면에서만 보여요, 선택) · Enter로 줄바꿈"
            rows={3}
            className="w-full px-3 py-2 rounded-lg bg-white dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 shadow-sm text-gray-900 dark:text-white text-sm resize-y min-h-[72px] focus:outline-none focus:ring-2 focus:ring-leaf-500/25 focus:border-leaf-500 placeholder-gray-400"
          />
          <div className="flex flex-wrap gap-2">
            {PRESET_COLORS.map(color => (
              <button key={color} onClick={() => onEditColor(color)} aria-label={`색상 ${color}`}
                className="w-7 h-7 rounded-full transition-transform hover:scale-110 flex items-center justify-center"
                style={{ backgroundColor: color }}>
                {editColor === color && <Check size={12} className="text-gray-800" strokeWidth={3} />}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <button onClick={onCancelEdit}
              className="flex-1 py-2 rounded-xl bg-gray-100 dark:bg-gray-800 text-sm text-gray-600 dark:text-gray-400">취소</button>
            <button onClick={onSaveEdit}
              className="flex-1 py-2 rounded-lg bg-leaf-600 hover:bg-leaf-700 text-white text-sm font-semibold">저장</button>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-3">
          {/* 드래그 핸들 */}
          <span
            {...listeners} {...attributes} aria-label={`${cat.name} 순서 바꾸기`}
            className="relative touch:after:absolute touch:after:-inset-3 touch:after:content-[''] text-gray-400 dark:text-gray-500 cursor-grab active:cursor-grabbing touch-none flex-shrink-0"
          >
            <GripVertical size={15} />
          </span>
          <span className="w-4 h-4 rounded-full flex-shrink-0" style={{ backgroundColor: cat.color }} />
          <span className="flex-1 min-w-0">
            <span className="block text-sm font-medium text-gray-700 dark:text-gray-300 truncate">{cat.name}</span>
            {cat.description && (
              <span className="block text-11px text-gray-500 dark:text-gray-400 whitespace-pre-line break-words line-clamp-3">{cat.description}</span>
            )}
          </span>
          {cat.isDefault && (
            <span className="text-10px text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-800 px-1.5 py-0.5 rounded-md">기본</span>
          )}
          <button onClick={() => setShowSubcats(v => !v)} aria-label="하위카테고리 관리" aria-expanded={showSubcats}
            title="하위카테고리 관리"
            className="flex items-center gap-0.5 text-gray-500 dark:text-gray-400 hover:text-leaf-500 transition-colors p-1 touch:py-3 touch:px-2 touch:-m-1">
            <Layers size={13} />
            {activeSubcatCount > 0 && <span className="text-10px font-semibold">{activeSubcatCount}</span>}
            {showSubcats ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
          </button>
          <button onClick={() => { onStartEdit(cat.id); onCancelDelete(); onCancelArchive(); }} aria-label={`${cat.name} 편집`}
            className="text-gray-500 dark:text-gray-400 hover:text-leaf-500 transition-colors p-1 touch:p-3 touch:-m-1">
            <Edit2 size={14} />
          </button>
          {confirmArchiveId === cat.id ? (
            <div className="flex items-center gap-1">
              <button onClick={onCancelArchive}
                className="text-11px px-2 py-1 touch:text-13px touch:px-3 touch:py-2.5 rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300">취소</button>
              <button onClick={() => onArchive(cat.id)}
                className="text-11px px-2 py-1 touch:text-13px touch:px-3 touch:py-2.5 rounded-lg bg-gray-900 dark:bg-gray-100 text-white dark:text-gray-900 font-medium">보관</button>
            </div>
          ) : confirmDeleteId !== cat.id && (
            <button onClick={() => { onArchive(cat.id); onCancelDelete(); }} aria-label={`${cat.name} 보관`} title="보관하기 (끝난 카테고리)"
              className="text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100 transition-colors p-1 touch:p-3 touch:-m-1">
              <PackageCheck size={14} />
            </button>
          )}
          {confirmArchiveId === cat.id ? null : confirmDeleteId === cat.id ? (
            <div className="flex items-center gap-1">
              <button onClick={onCancelDelete}
                className="text-11px px-2 py-1 touch:text-13px touch:px-3 touch:py-2.5 rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300">취소</button>
              <button onClick={() => onDelete(cat.id)}
                className="text-11px px-2 py-1 touch:text-13px touch:px-3 touch:py-2.5 rounded-lg bg-red-500 text-white font-medium">삭제</button>
            </div>
          ) : (
            <button onClick={() => onDelete(cat.id)} aria-label={`${cat.name} 삭제`}
              className="text-gray-500 dark:text-gray-400 hover:text-red-500 transition-colors p-1 touch:p-3 touch:-m-1">
              <Trash2 size={14} />
            </button>
          )}
        </div>
      )}
    </div>
    {confirmDeleteId === cat.id && editingId !== cat.id && (
      <p role="alert" className="px-4 pb-3 -mt-1 text-xs leading-relaxed text-red-600 dark:text-red-400">
        {deleteCategoryWarning(subcatCount, todoCount)}
      </p>
    )}
    {confirmArchiveId === cat.id && editingId !== cat.id && (
      <p role="status" className="px-4 pb-3 -mt-1 text-xs leading-relaxed text-gray-600 dark:text-gray-300">
        {archiveNote(todoCount, unfinishedCount)}
      </p>
    )}
    {showSubcats && editingId !== cat.id && <SubcategoryManager categoryId={cat.id} />}
    </div>
  );
}

// 보관한 날짜를 '12월 24일' (올해가 아니면 '2025년 12월 24일')로
function archivedDateLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const md = `${d.getMonth() + 1}월 ${d.getDate()}일`;
  return d.getFullYear() === new Date().getFullYear() ? md : `${d.getFullYear()}년 ${md}`;
}

// 보관한 카테고리 한 줄: 다시 꺼내기, 완전히 지우기
function ArchivedCategoryRow({ cat, confirmDelete, onRestore, onDelete, onCancelDelete }: {
  cat: Category;
  confirmDelete: boolean;
  onRestore: () => void;
  onDelete: () => void;
  onCancelDelete: () => void;
}) {
  const { todos, subcategories } = useApp();
  const { total } = categoryTodoCounts(todos, cat.id);
  const subcatCount = subcategories.filter(s => s.categoryId === cat.id).length;
  const date = cat.archivedAt ? archivedDateLabel(cat.archivedAt) : '';
  return (
    <div className="border-b border-gray-100 dark:border-gray-800 last:border-b-0">
      <div className="flex items-center gap-3 px-4 py-3">
        <span className="w-4 h-4 rounded-full flex-shrink-0 opacity-50" style={{ backgroundColor: cat.color }} />
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-medium text-gray-600 dark:text-gray-300 truncate">{cat.name}</span>
          <span className="block text-11px text-gray-500 dark:text-gray-400">
            할 일 {total}개{date && ` · ${date} 보관`}
          </span>
        </span>
        {confirmDelete ? (
          <div className="flex items-center gap-1">
            <button onClick={onCancelDelete}
              className="text-11px px-2 py-1 touch:text-13px touch:px-3 touch:py-2.5 rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300">취소</button>
            <button onClick={onDelete}
              className="text-11px px-2 py-1 touch:text-13px touch:px-3 touch:py-2.5 rounded-lg bg-red-500 text-white font-medium">삭제</button>
          </div>
        ) : (
          <>
            <button onClick={onRestore} aria-label={`${cat.name} 다시 꺼내기`}
              className="flex items-center gap-1 text-xs font-medium px-2.5 py-1.5 touch:py-2.5 rounded-lg border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:border-leaf-500 hover:text-leaf-600 dark:hover:text-leaf-400 transition-colors">
              <PackageOpen size={13} />
              다시 꺼내기
            </button>
            <button onClick={onDelete} aria-label={`${cat.name} 삭제`}
              className="text-gray-500 dark:text-gray-400 hover:text-red-500 transition-colors p-1 touch:p-3 touch:-m-1">
              <Trash2 size={14} />
            </button>
          </>
        )}
      </div>
      {confirmDelete && (
        <p role="alert" className="px-4 pb-3 -mt-1 text-xs leading-relaxed text-red-600 dark:text-red-400">
          {deleteCategoryWarning(subcatCount, total)}
        </p>
      )}
    </div>
  );
}

export default function CategoryPage() {
  const { categories, activeCategories, addCategory, updateCategory, deleteCategory, archiveCategory, unarchiveCategory, reorderCategories, setCurrentScreen } = useApp();
  const archived = sortArchived(categories);
  // 저장소의 바로가기로 들어왔으면 뒤로 가기도 저장소로
  const [backTo] = useState(categoriesOrigin);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState(PRESET_COLORS[0]);
  const [editDescription, setEditDescription] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState(PRESET_COLORS[0]);
  const [newDescription, setNewDescription] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmArchiveId, setConfirmArchiveId] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 5 } }),
  );

  function startEdit(id: string) {
    const cat = categories.find(c => c.id === id);
    if (!cat) return;
    setEditingId(id); setEditName(cat.name); setEditColor(cat.color); setEditDescription(cat.description ?? '');
    setShowAdd(false);
  }

  // 같은 이름의 카테고리가 또 생기면 목록과 선택 칩에서 구분할 수 없으므로 막음
  function nameTaken(name: string, exceptId?: string) {
    const same = categories.find(c => c.id !== exceptId && c.name.trim() === name);
    if (same) {
      showToast(same.archivedAt
        ? `${withTopicParticle(`'${name}'`)} 보관한 카테고리에 있어요. 아래 보관한 카테고리에서 다시 꺼내 쓸 수 있어요`
        : `'${name}' 카테고리가 이미 있어요`, 'info', same.archivedAt ? 5000 : undefined);
    }
    return !!same;
  }

  function saveEdit() {
    const name = editName.trim();
    if (editingId && name) {
      if (nameTaken(name, editingId)) return;
      updateCategory(editingId, { name, color: editColor, description: editDescription.trim() || null });
    }
    setEditingId(null);
  }

  async function handleAdd() {
    const name = newName.trim();
    if (!name || nameTaken(name)) return;
    await addCategory(name, newColor, newDescription.trim() || undefined);
    setNewName(''); setNewColor(PRESET_COLORS[0]); setNewDescription(''); setShowAdd(false);
  }

  async function handleDelete(id: string) {
    if (confirmDeleteId !== id) { setConfirmDeleteId(id); return; }
    await deleteCategory(id);
    setConfirmDeleteId(null);
  }

  async function handleArchive(id: string) {
    if (confirmArchiveId !== id) { setConfirmArchiveId(id); setConfirmDeleteId(null); return; }
    setConfirmArchiveId(null);
    const cat = categories.find(c => c.id === id);
    try {
      await archiveCategory(id);
    } catch {
      return; // 저장 실패 알림은 이미 뜸
    }
    // 되돌리면 원래 자리 그대로 (다시 꺼내기는 맨 아래로 가지만, 방금 한 보관을 취소하는 것이라 자리를 지킴)
    showToast(`${withObjectParticle(cat?.name ?? '카테고리')} 보관했어요`, 'success', 5000, {
      label: '되돌리기',
      onClick: () => { unarchiveCategory(id, { keepOrder: true }).catch(() => {}); },
    });
  }

  async function handleRestore(id: string) {
    const cat = categories.find(c => c.id === id);
    try {
      await unarchiveCategory(id);
    } catch {
      return;
    }
    showToast(`${withObjectParticle(cat?.name ?? '카테고리')} 다시 꺼냈어요`, 'success');
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = activeCategories.findIndex(c => c.id === active.id);
    const newIndex = activeCategories.findIndex(c => c.id === over.id);
    const reordered = arrayMove(activeCategories, oldIndex, newIndex);
    reorderCategories(reordered.map(c => c.id));
  }

  return (
    <div className="min-h-screen pb-24 lg:pb-12">
      <div className="max-w-2xl mx-auto flex items-center gap-2 px-4 lg:px-8 pt-8 sm:pt-10 pb-5">
        <button onClick={() => setCurrentScreen(backTo)} aria-label={backTo === 'all' ? '저장소로 돌아가기' : '설정으로 돌아가기'}
          className="btn-icon w-9 h-9 -ml-2">
          <ChevronLeft size={20} />
        </button>
        <h1 className="page-title text-22px flex-1">카테고리 관리</h1>
        <button onClick={() => { setShowAdd(v => !v); setEditingId(null); }} aria-label={showAdd ? '취소' : '카테고리 추가'}
          className="btn-primary w-9 h-9">
          {showAdd ? <X size={16} /> : <Plus size={16} />}
        </button>
      </div>

      <div className="max-w-2xl mx-auto px-4 lg:px-8 space-y-2">
        {showAdd && (
          <div className="rounded-xl surface p-4 space-y-3 mb-4">
            <p className="text-sm font-semibold text-gray-900 dark:text-white">새 카테고리</p>
            <input maxLength={LIMITS.categoryName} value={newName} onChange={e => setNewName(e.target.value)}
              placeholder="카테고리 이름"
              className="w-full px-3 py-2.5 rounded-lg bg-white dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 shadow-sm text-gray-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-leaf-500/25 focus:border-leaf-500 placeholder-gray-400"
              onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) handleAdd(); }}
            />
            <textarea maxLength={LIMITS.longText} value={newDescription} onChange={e => setNewDescription(e.target.value)}
              placeholder="설명 (저장소 화면에서만 보여요, 선택) · Enter로 줄바꿈"
              rows={3}
              className="w-full px-3 py-2.5 rounded-lg bg-white dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 shadow-sm text-gray-900 dark:text-white text-sm resize-y min-h-[72px] focus:outline-none focus:ring-2 focus:ring-leaf-500/25 focus:border-leaf-500 placeholder-gray-400"
            />
            <div className="flex flex-wrap gap-2">
              {PRESET_COLORS.map(color => (
                <button key={color} onClick={() => setNewColor(color)} aria-label={`색상 ${color}`}
                  className="w-8 h-8 rounded-full transition-transform hover:scale-110 flex items-center justify-center"
                  style={{ backgroundColor: color }}>
                  {newColor === color && <Check size={14} className="text-gray-800" strokeWidth={3} />}
                </button>
              ))}
            </div>
            <button onClick={handleAdd} disabled={!newName.trim()}
              className="w-full py-2.5 rounded-lg bg-leaf-600 hover:bg-leaf-700 text-white text-sm font-semibold disabled:opacity-40 transition-opacity">
              추가
            </button>
          </div>
        )}

        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={activeCategories.map(c => c.id)} strategy={verticalListSortingStrategy}>
            <div className="rounded-xl surface overflow-hidden">
              {activeCategories.length === 0 && (
                <div className="px-4 py-8 text-center text-sm text-gray-500 dark:text-gray-400">
                  {archived.length > 0 ? '쓰는 중인 카테고리가 없어요' : '카테고리가 없어요'}
                </div>
              )}
              {activeCategories.map(cat => (
                <SortableCategoryItem
                  key={cat.id}
                  cat={cat}
                  editingId={editingId}
                  editName={editName}
                  editColor={editColor}
                  editDescription={editDescription}
                  confirmDeleteId={confirmDeleteId}
                  confirmArchiveId={confirmArchiveId}
                  onStartEdit={startEdit}
                  onSaveEdit={saveEdit}
                  onCancelEdit={() => setEditingId(null)}
                  onEditName={setEditName}
                  onEditColor={setEditColor}
                  onEditDescription={setEditDescription}
                  onDelete={handleDelete}
                  onCancelDelete={() => setConfirmDeleteId(null)}
                  onArchive={handleArchive}
                  onCancelArchive={() => setConfirmArchiveId(null)}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>

        {activeCategories.length > 1 && (
          <p className="text-xs text-gray-500 dark:text-gray-400 text-center pt-2">
            순서를 바꾸려면 핸들을 드래그하세요
          </p>
        )}

        {archived.length > 0 && (
          <section className="pt-6">
            <button onClick={() => setShowArchived(v => !v)} aria-expanded={showArchived} aria-controls="archived-categories"
              className="w-full flex items-center gap-2 px-1 py-2 touch:py-3 text-sm font-semibold text-gray-700 dark:text-gray-200">
              <PackageCheck size={15} className="text-gray-500 dark:text-gray-400" />
              <span className="flex-1 text-left">보관한 카테고리 {archived.length}개</span>
              {showArchived ? <ChevronUp size={16} className="text-gray-500" /> : <ChevronDown size={16} className="text-gray-500" />}
            </button>
            {showArchived && (
              <div id="archived-categories" className="space-y-2">
                <p className="px-1 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
                  끝난 카테고리는 할 일을 추가할 때 고르는 칸과 홈, 저장소, 밀린 할 일에서 빠지고 달력과 검색에는 기록으로 남아요.
                </p>
                <div className="rounded-xl surface overflow-hidden">
                  {archived.map(cat => (
                    <ArchivedCategoryRow key={cat.id} cat={cat}
                      confirmDelete={confirmDeleteId === cat.id}
                      onRestore={() => handleRestore(cat.id)}
                      onDelete={() => handleDelete(cat.id)}
                      onCancelDelete={() => setConfirmDeleteId(null)}
                    />
                  ))}
                </div>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
