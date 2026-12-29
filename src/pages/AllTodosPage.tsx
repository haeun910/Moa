import { useState, useRef } from 'react';
import { Plus, ArrowUp, SlidersHorizontal, CalendarCheck, CalendarDays, Package, Copy, ChevronDown, ChevronRight, Tag, Search, CalendarPlus } from 'lucide-react';
import { setCategoriesOrigin } from '../lib/navBack';
import { openSearch } from '../lib/searchStore';
import { format } from 'date-fns';
import {
  DndContext, closestCenter, pointerWithin, PointerSensor, TouchSensor, useSensor, useSensors, useDroppable,
} from '@dnd-kit/core';
import type { CollisionDetection, DragEndEvent, UniqueIdentifier } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy, arrayMove } from '@dnd-kit/sortable';
import { restrictToVerticalAxis } from '@dnd-kit/modifiers';
import { useApp } from '../context/AppContext';
import { requestPlanPanel } from '../lib/placement';
import { applyListDisplaySettings } from '../lib/listDisplay';
import SortableTodoItem, { TodoRows } from '../components/SortableTodoItem';
import TodoModal from '../components/TodoModal';
import CategoryFilter from '../components/CategoryFilter';
import type { Todo, Category, Subcategory, Settings } from '../types';
import { LIMITS } from '../lib/limits';

const NO_CATEGORY_GROUP_ID = '__none__';
// 카테고리 머리줄·빈 분류 칩의 드롭 영역 id 꼬리표 (목록 영역 id와 겹치면 안 돼서 따로 붙이고, 놓을 때 떼어 냄)
const DROP_SUFFIX = ':drop';

// 머리줄·칩처럼 작은 표적은 손가락/마우스가 그 위에 있을 때만 잡고(끄는 줄 전체의 가운데로 재면 엉뚱한 곳이 잡힘),
// 그 밖에는 가장 가까운 할 일 줄 기준: 같은 묶음이면 순서 바꾸기, 다른 묶음의 줄이면 그 묶음으로 옮기기.
// (예전엔 목록 묶음 전체도 표적이라, 줄 여러 개인 묶음 안에서 묶음 가운데가 더 가까우면 순서가 안 바뀌었음)
const collisionDetection: CollisionDetection = args => {
  const isTarget = (id: UniqueIdentifier) => String(id).endsWith(DROP_SUFFIX);
  const onTarget = pointerWithin({ ...args, droppableContainers: args.droppableContainers.filter(c => isTarget(c.id)) });
  if (onTarget.length) return onTarget;
  return closestCenter({ ...args, droppableContainers: args.droppableContainers.filter(c => !isTarget(c.id)) });
};

interface TodoGroup {
  id: string;
  categoryId: string | null;
  subcategoryId: string | null;
  todos: Todo[];
}

// 드롭 대상 영역: 카테고리 머리줄 · 빈 분류 칩.
// (할 일이 하나도 없는 묶음에도 다른 곳의 할 일을 끌어다 놓을 수 있어야 하므로 필요)
function Droppable({ id, className = '', overClassName, children }: { id: string; className?: string; overClassName?: string; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div ref={setNodeRef} className={`${className} ${isOver ? (overClassName ?? 'rounded-xl ring-2 ring-leaf-500/60 ring-offset-2 ring-offset-gray-50 dark:ring-offset-gray-950') : ''}`}>
      {children}
    </div>
  );
}

function TodoGroupList({ group, onEdit, actions }: { group: TodoGroup; onEdit: (todo: Todo) => void; actions: (todo: Todo) => React.ReactNode }) {
  if (group.todos.length === 0) return null;
  return (
    <SortableContext id={group.id} items={group.todos.map(t => t.id)} strategy={verticalListSortingStrategy}>
      <TodoRows>
        {group.todos.map(todo => (
          <SortableTodoItem key={todo.id} todo={todo} onEdit={onEdit} actions={actions(todo)} completeMovesToToday />
        ))}
      </TodoRows>
    </SortableContext>
  );
}

// 묶음 머리줄 오른쪽의 작은 "+" (누르면 그 자리에 입력칸이 열림)
function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={e => { e.stopPropagation(); onClick(); }} aria-label={label} title={label}
      className="btn-icon w-7 h-7 flex-shrink-0">
      <Plus size={15} />
    </button>
  );
}

// 하위카테고리 하나: 이름 줄(접기/펴기 + 추가 버튼) 아래에 할 일 목록.
// 예전처럼 왼쪽 세로줄·들여쓰기·항상 떠 있는 입력칸을 두지 않고, 이름 줄만으로 구분해 덜 복잡하게 보이게 함
function SubcategorySection({
  subcat, group, onEdit, actions, adding, draft, setDraft, onStartAdd, onStopAdd, onAdd,
}: {
  subcat: Subcategory;
  group: TodoGroup;
  onEdit: (todo: Todo) => void;
  actions: (todo: Todo) => React.ReactNode;
  adding: boolean;
  draft: string;
  setDraft: (title: string) => void;
  onStartAdd: () => void;
  onStopAdd: () => void;
  onAdd: (title: string, catId: string | null, subcatId: string | null) => Promise<void>;
}) {
  const [collapsed, setCollapsed] = useState(false);
  return (
    <div>
      <div className="flex items-center gap-1 mb-1.5 min-h-7">
        <button onClick={() => setCollapsed(v => !v)} aria-expanded={!collapsed}
          className="flex items-center gap-1.5 min-w-0 -ml-1 px-1 py-0.5 rounded-md hover:bg-gray-100 dark:hover:bg-gray-800/60 transition-colors">
          {collapsed ? <ChevronRight size={14} className="text-gray-500 flex-shrink-0 dark:text-gray-400" /> : <ChevronDown size={14} className="text-gray-500 flex-shrink-0 dark:text-gray-400" />}
          <span className="text-13px font-semibold text-gray-600 dark:text-gray-300 truncate">{subcat.name}</span>
          <span className="text-xs tabular-nums text-gray-500 dark:text-gray-400">{group.todos.length}</span>
        </button>
        <span className="flex-1" />
        {!collapsed && <AddButton label={`${subcat.name}에 추가`} onClick={onStartAdd} />}
      </div>
      {subcat.notes && !collapsed && (
        <p className="text-xs text-gray-500 dark:text-gray-400 -mt-0.5 mb-2 px-0.5 leading-relaxed whitespace-pre-line break-words">{subcat.notes}</p>
      )}
      {!collapsed && (
        <>
          <TodoGroupList group={group} onEdit={onEdit} actions={actions} />
          {adding && <InlineAdd categoryId={group.categoryId} subcategoryId={group.subcategoryId} title={draft} setTitle={setDraft} onAdd={onAdd} onClose={onStopAdd} placeholder={`${subcat.name}에 추가`} />}
        </>
      )}
    </div>
  );
}

// 비어 있는 하위카테고리·카테고리를 한 줄 칩으로 모아 보여줌 (펼쳐 두면 빈 칸이 실제 할 일을 화면 아래로 밀어냄).
// 칩을 누르면 바로 그곳에 추가할 수 있고, 할 일을 끌어다 칩 위에 놓으면 그 분류로 옮겨짐
function EmptyChips({ label, items }: { label: string; items: { id: string; name: string; color?: string; title: string; onClick: () => void }[] }) {
  if (items.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5 mt-4">
      <span className="text-xs text-gray-500 dark:text-gray-400 mr-0.5">{label}</span>
      {items.map(item => (
        <Droppable key={item.id} id={item.id} overClassName="rounded-full ring-2 ring-leaf-500/60">
          <button type="button" onClick={item.onClick} title={item.title}
            className="inline-flex items-center gap-1 h-7 pl-2.5 pr-2 rounded-full text-xs font-medium text-gray-500 dark:text-gray-400 border border-dashed border-gray-300 dark:border-gray-700 hover:text-gray-900 dark:hover:text-white hover:border-gray-400 dark:hover:border-gray-500 transition-colors">
            {item.color && <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ backgroundColor: item.color }} />}
            {item.name}
            <Plus size={12} className="text-gray-500 dark:text-gray-400" />
          </button>
        </Droppable>
      ))}
    </div>
  );
}

// 지난 날짜를 포함해 원하는 날짜로 바로 보낼 수 있는 버튼.
// ("오늘로"는 오늘 날짜 전용이라 지나간 날짜에 등록하려면 상세 편집을 열어야 했음)
function SendToDateButton({ todo }: { todo: Todo }) {
  const { updateTodo } = useApp();
  const [open, setOpen] = useState(false);

  return (
    <div className="relative" onClick={e => e.stopPropagation()}>
      <button
        onClick={() => setOpen(v => !v)}
        className="row-action"
        title="날짜 지정해서 보내기 (지난 날짜도 가능)"
      >
        <CalendarDays size={11} />
        날짜
      </button>
      {open && (
        <input
          type="date"
          autoFocus
          defaultValue={todo.date ?? ''}
          className="absolute left-0 top-full mt-1 z-20 text-xs px-2 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 shadow-lg focus:outline-none focus:ring-2 focus:ring-leaf-500/25 focus:border-leaf-500"
          onChange={e => {
            if (e.target.value) updateTodo(todo.id, { date: e.target.value });
            setOpen(false);
          }}
          onBlur={() => setOpen(false)}
        />
      )}
    </div>
  );
}

// 누른 묶음 아래에 열리는 입력칸. 연달아 입력할 수 있게 추가 후에도 열려 있고,
// 비운 채로 다른 곳을 누르거나 Esc를 누르면 닫힘
// 쓰던 글자(title)는 카테고리 쪽에서 들고 있어서, 다른 + 나 칩을 눌러 입력칸이 옮겨 가도 그대로 따라감
function InlineAdd({ categoryId, subcategoryId, title, setTitle, onAdd, onClose, placeholder }: { categoryId: string | null; subcategoryId: string | null; title: string; setTitle: (title: string) => void; onAdd: (title: string, catId: string | null, subcatId: string | null) => Promise<void>; onClose: () => void; placeholder: string }) {
  const [loading, setLoading] = useState(false);
  const ref = useRef<HTMLInputElement>(null);

  async function submit() {
    const t = title.trim();
    if (!t || loading) return;
    setLoading(true);
    try { await onAdd(t, categoryId, subcategoryId); setTitle(''); ref.current?.focus(); }
    finally { setLoading(false); }
  }

  return (
    <div className="flex items-center gap-2 pl-3 pr-1.5 h-11 rounded-xl mt-2 bg-white dark:bg-gray-900 ring-1 ring-gray-200 dark:ring-gray-700 focus-within:ring-2 focus-within:ring-leaf-500 shadow-sm transition-shadow">
      <Plus size={15} className="flex-shrink-0 text-leaf-600" />
      <input maxLength={LIMITS.title}
        ref={ref}
        autoFocus
        type="text"
        value={title}
        onChange={e => setTitle(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="flex-1 min-w-0 text-base sm:text-sm bg-transparent text-gray-800 dark:text-gray-200 placeholder-gray-400 dark:placeholder-gray-500 focus:outline-none"
        onKeyDown={e => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'Enter') submit();
          if (e.key === 'Escape') { e.preventDefault(); onClose(); }
        }}
        onBlur={() => { if (!title.trim() && !loading) onClose(); }}
      />
      {title.trim() && (
        <button onMouseDown={e => e.preventDefault()} onClick={submit} disabled={loading} aria-label="추가" className="btn-primary w-8 h-8 rounded-lg">
          <ArrowUp size={15} strokeWidth={2.6} />
        </button>
      )}
    </div>
  );
}

interface CategoryBlockProps {
  cat: Category;
  subGroups: { subcat: Subcategory; group: TodoGroup }[];
  bare: TodoGroup;
  onEdit: (todo: Todo) => void;
  actions: (todo: Todo) => React.ReactNode;
  onAdd: (title: string, catId: string | null, subcatId: string | null) => Promise<void>;
  emptyHint?: string;
}

// 카테고리 하나: 머리줄(접기/펴기 · 추가) → 분류 없는 할 일 → 할 일이 있는 하위카테고리 → 빈 하위카테고리 칩 한 줄.
// 입력칸은 "+"를 누른 곳에만 하나 열려서, 카테고리·하위카테고리마다 입력칸이 늘어서 있던 예전보다 훨씬 조용함
function CategoryBlock({ cat, subGroups, bare, onEdit, actions, onAdd, emptyHint }: CategoryBlockProps) {
  const [collapsed, setCollapsed] = useState(false);
  // 지금 입력칸이 열린 묶음 (bare.id 또는 하위카테고리 묶음 id)
  const [addingTo, setAddingTo] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  function closeAdd() { setAddingTo(null); setDraft(''); }
  const totalCount = bare.todos.length + subGroups.reduce((n, { group }) => n + group.todos.length, 0);
  const filled = subGroups.filter(({ group }) => group.todos.length > 0 || addingTo === group.id);
  const empty = subGroups.filter(({ group }) => group.todos.length === 0 && addingTo !== group.id);

  return (
    <section className="mb-10">
      <Droppable id={`${bare.id}${DROP_SUFFIX}`} overClassName="rounded-lg ring-2 ring-leaf-500/60 ring-offset-4 ring-offset-gray-50 dark:ring-offset-gray-950">
        <div className="flex items-center gap-1">
          <button onClick={() => setCollapsed(v => !v)} aria-expanded={!collapsed} className="group flex-1 min-w-0 flex items-center gap-2.5 py-1 text-left">
            <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: cat.color }} />
            <span className="text-15px font-bold tracking-[-0.02em] text-gray-900 dark:text-white truncate">{cat.name}</span>
            <span className="count-pill">{totalCount}</span>
            {collapsed
              ? <ChevronRight size={15} className="text-gray-500 group-hover:text-gray-700 dark:group-hover:text-gray-200 flex-shrink-0 transition-colors dark:text-gray-400" />
              : <ChevronDown size={15} className="text-gray-500 group-hover:text-gray-700 dark:group-hover:text-gray-200 flex-shrink-0 transition-colors dark:text-gray-400" />}
          </button>
          {!collapsed && <AddButton label={`${cat.name}에 추가`} onClick={() => setAddingTo(bare.id)} />}
        </div>
      </Droppable>
      {/* 카테고리 설명은 저장소 화면에서만 노출 */}
      {cat.description && !collapsed && (
        <p className="text-xs text-gray-500 dark:text-gray-400 pl-5 mt-0.5 leading-relaxed whitespace-pre-line break-words">{cat.description}</p>
      )}

      {!collapsed && (
        <div className="mt-3 [&>*:first-child]:mt-0">
          {totalCount === 0 && emptyHint && addingTo === null && (
            <p className="text-13px text-gray-500 dark:text-gray-400 px-0.5 py-2">{emptyHint}</p>
          )}
          <TodoGroupList group={bare} onEdit={onEdit} actions={actions} />
          {addingTo === bare.id && (
            <InlineAdd categoryId={cat.id} subcategoryId={null} title={draft} setTitle={setDraft} onAdd={onAdd} onClose={closeAdd}
              placeholder={subGroups.length ? `${cat.name}에 추가 (하위 분류 없이)` : `${cat.name}에 추가`} />
          )}
          {filled.map(({ subcat, group }) => (
            <div key={subcat.id} className="mt-5">
              <SubcategorySection subcat={subcat} group={group} onEdit={onEdit} actions={actions} onAdd={onAdd}
                adding={addingTo === group.id} draft={draft} setDraft={setDraft} onStartAdd={() => setAddingTo(group.id)} onStopAdd={closeAdd} />
            </div>
          ))}
          <EmptyChips label="비어 있음" items={empty.map(({ subcat, group }) => ({
            id: `${group.id}${DROP_SUFFIX}`, name: subcat.name, title: `${subcat.name}에 추가`, onClick: () => setAddingTo(group.id),
          }))} />
        </div>
      )}
    </section>
  );
}

// 설정 > 목록 표시에서 고른 정렬/완료 숨기기가 지금 켜져 있으면 저장소 화면에 바로 보여줌.
// (설정 화면에서만 알 수 있으면 실제로 적용됐는지 체감이 안 돼서, 저장소에서도 눈에 보이게 함)
function ListDisplayBadges({ settings }: { settings: Pick<Settings, 'listSortBy' | 'hideCompleted'> }) {
  if (settings.listSortBy === 'manual' && !settings.hideCompleted) return null;
  return (
    <div className="flex items-center gap-1.5 mt-2">
      {settings.listSortBy !== 'manual' && (
        <span className="count-pill">
          {settings.listSortBy === 'name' ? '이름순 정렬' : '등록순 정렬'}
        </span>
      )}
      {settings.hideCompleted && (
        <span className="count-pill">
          완료 항목 숨김
        </span>
      )}
    </div>
  );
}

export default function AllTodosPage() {
  const { activeTodos: allTodos, categories, activeCategories, subcategories, activeSubcategories, settings, addTodo, updateTodo, reorderTodos, setCurrentScreen } = useApp(); // 저장소에는 끝난(보관한) 카테고리를 보이지 않음
  const todayStr = format(new Date(), 'yyyy-MM-dd');

  // 저장소 = 날짜 없이 보관 중인 할 일만 (날짜가 정해지면 저장소에서는 사라져야 함)
  const repoTodos = allTodos.filter(t => !t.date);
  // 목록에는 설정의 "목록 표시" 옵션(정렬/완료 숨기기/카테고리 표시 여부)을 적용하되,
  // 상단 개수 표시는 항상 실제 총 개수를 보여줘서 "완료 숨기기"를 켜도 몇 개가 숨겨졌는지 알 수 있게 함
  const todos = applyListDisplaySettings(repoTodos, settings);

  const [activeCatId, setActiveCatId] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [editTodo, setEditTodo] = useState<Todo | undefined>();
  const [quickTitle, setQuickTitle] = useState('');
  const [quickLoading, setQuickLoading] = useState(false);
  const quickInputRef = useRef<HTMLInputElement>(null);

  const groupSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
  );

  // 상세 추가 창을 열 때 빠른 입력창에 쓰던 제목을 이어서 씀
  const [detailTitle, setDetailTitle] = useState('');

  function openEdit(todo: Todo) { setEditTodo(todo); setShowModal(true); }
  function closeModal() { setShowModal(false); setEditTodo(undefined); }
  function openNewDetail() {
    setDetailTitle(quickTitle.trim());
    setQuickTitle('');
    setEditTodo(undefined);
    setShowModal(true);
  }

  async function handleQuickAdd() {
    const title = quickTitle.trim();
    if (!title || quickLoading) return;
    setQuickLoading(true);
    try {
      await addTodo({ title, completed: false, categoryId: activeCatId, subcategoryId: null, date: null, startTime: null, notes: '' });
      setQuickTitle('');
      quickInputRef.current?.focus();
    } finally { setQuickLoading(false); }
  }

  async function addToCategoryGroup(title: string, catId: string | null, subcatId: string | null) {
    await addTodo({ title, completed: false, categoryId: catId, subcategoryId: subcatId, date: null, startTime: null, notes: '' });
  }

  async function sendToToday(todo: Todo) {
    await updateTodo(todo.id, { date: todayStr });
  }

  // 비슷한 할 일을 매번 새로 입력하지 않도록, 기존 할 일을 그대로 복제해서 저장소에 새 항목으로 추가
  async function duplicateTodo(todo: Todo) {
    await addTodo({
      title: todo.title,
      completed: false,
      categoryId: todo.categoryId,
      subcategoryId: todo.subcategoryId,
      date: null,
      startTime: todo.startTime ?? null,
      endTime: todo.endTime ?? null,
      notes: todo.notes ?? '',
    });
  }

  function getTodoActions(todo: Todo) {
    return (
      <>
        <button
          onClick={e => { e.stopPropagation(); sendToToday(todo); }}
          className="row-action !bg-leaf-50 !text-leaf-700 hover:!bg-leaf-100 dark:!bg-leaf-900/30 dark:!text-leaf-300 dark:hover:!bg-leaf-900/60"
          title="오늘 날짜로 이동"
        >
          <CalendarCheck size={11} />
          오늘로
        </button>
        <SendToDateButton todo={todo} />
        <button
          onClick={e => { e.stopPropagation(); duplicateTodo(todo); }}
          className="row-action"
          title="복사해서 새로 추가"
        >
          <Copy size={11} />
          복사
        </button>
      </>
    );
  }

  const repoTodoCount = repoTodos.filter(t => !t.skipped).length;
  const completedCount = repoTodos.filter(t => t.completed && !t.skipped).length;

  // ── 그룹 구성 헬퍼 ──────────────────────────────────────────
  function subcatGroupsOf(catId: string) {
    return activeSubcategories // 보관한 하위카테고리는 저장소에 묶음도 빈 칩도 안 보임
      .filter(sc => sc.categoryId === catId)
      .map(sc => ({
        subcat: sc,
        group: { id: `subcat-${sc.id}`, categoryId: catId, subcategoryId: sc.id, todos: todos.filter(t => t.subcategoryId === sc.id) } as TodoGroup,
      }));
  }
  // 하위 분류가 없는 할 일 + 지워진 하위카테고리를 가리키는 할 일 (어느 묶음에도 안 보여 사라지는 일이 없게)
  function isBareOf(t: Todo, catId: string) {
    return t.categoryId === catId && (!t.subcategoryId || !subcategories.some(sc => sc.id === t.subcategoryId && sc.categoryId === catId));
  }
  function bareGroupOf(catId: string): TodoGroup {
    return { id: `cat-${catId}`, categoryId: catId, subcategoryId: null, todos: todos.filter(t => isBareOf(t, catId)) };
  }
  // 카테고리 없음 + 지워진 카테고리를 가리키는 할 일 (숨긴 카테고리는 그대로 숨김)
  const noCategoryGroup: TodoGroup = { id: NO_CATEGORY_GROUP_ID, categoryId: null, subcategoryId: null, todos: todos.filter(t => !t.categoryId || !categories.some(c => c.id === t.categoryId)) };

  function findGroupById(id: string): TodoGroup | undefined {
    if (id === NO_CATEGORY_GROUP_ID) return noCategoryGroup;
    if (id.startsWith('subcat-')) {
      const sc = subcategories.find(s => s.id === id.slice('subcat-'.length));
      if (!sc) return undefined;
      return { id, categoryId: sc.categoryId, subcategoryId: sc.id, todos: todos.filter(t => t.subcategoryId === sc.id) };
    }
    if (id.startsWith('cat-')) {
      const catId = id.slice('cat-'.length);
      return bareGroupOf(catId);
    }
    return undefined;
  }

  // 그룹(카테고리 자체 / 하위카테고리) 사이를 넘나드는 드래그앤드롭 처리.
  function handleGroupDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over) return;
    const activeTodo = todos.find(t => t.id === active.id);
    if (!activeTodo) return;

    type SortableData = { sortable?: { containerId: string } };
    const activeGroupId =
      (active.data.current as SortableData | undefined)?.sortable?.containerId
      ?? (activeTodo.subcategoryId ? `subcat-${activeTodo.subcategoryId}` : activeTodo.categoryId ? `cat-${activeTodo.categoryId}` : NO_CATEGORY_GROUP_ID);
    const overGroupId =
      (over.data.current as SortableData | undefined)?.sortable?.containerId
      ?? (over.id as string).replace(DROP_SUFFIX, '');

    if (activeGroupId !== overGroupId) {
      // 다른 그룹(카테고리/하위카테고리) 위에 놓음 → 소속 변경
      const targetGroup = findGroupById(overGroupId);
      if (!targetGroup) return;
      updateTodo(activeTodo.id, { categoryId: targetGroup.categoryId, subcategoryId: targetGroup.subcategoryId });
      return;
    }

    // 같은 그룹 안에서는 순서만 변경
    if (active.id === over.id) return;
    const group = findGroupById(activeGroupId);
    if (!group) return;
    const ids = group.todos.map(t => t.id);
    const oldIndex = ids.indexOf(active.id as string);
    const newIndex = ids.indexOf(over.id as string);
    if (oldIndex === -1 || newIndex === -1) return;
    reorderTodos(arrayMove(ids, oldIndex, newIndex));
  }

  // 설정의 "카테고리별 표시"에서 숨긴 카테고리는 저장소 기본(전체) 화면에서 아예 보이지 않아야 함
  const visibleCategories = activeCategories.filter(c => !settings.hiddenCategoryIds.includes(c.id));

  function openCategories() {
    setCategoriesOrigin('all');
    setCurrentScreen('categories');
  }

  // 달력 화면을 열고 오른쪽에 "할 일 배치" 창(저장소 탭)을 띄움: 날짜별로 이미 있는 일을 보면서 나눌 수 있게
  function openPlanInCalendar() {
    requestPlanPanel('storage');
    setCurrentScreen('month');
  }

  function renderHeader() {
    return (
      <>
        <header className="mb-6 flex items-end justify-between gap-4">
          <div>
            <h1 className="page-title">저장소</h1>
            <p className="page-subtitle">날짜를 정하지 않은 할 일 {repoTodoCount}개 · 완료 {completedCount}개</p>
            <ListDisplayBadges settings={settings} />
          </div>
          <div className="mb-1 flex-shrink-0">
            <div className="flex items-center gap-2">
              <button onClick={openSearch} aria-label="검색" title="검색" className="lg:hidden btn-secondary w-8 h-8">
                <Search size={15} />
              </button>
              {/* 컴퓨터·큰 태블릿만 (달력의 할 일 배치 창이 1024px 이상에서만 열림) */}
              {repoTodoCount > completedCount && (
                <button onClick={openPlanInCalendar} title="달력을 보면서 날짜 칸으로 끌어다 놓기"
                  className="hidden lg:inline-flex btn-secondary h-8 px-3 text-13px">
                  <CalendarPlus size={14} />
                  달력에 배치하기
                </button>
              )}
              {/* 카테고리 관리 바로가기 (예전엔 설정 안에서 찾아 들어가야 했음) */}
              <button onClick={openCategories} className="btn-secondary h-8 px-3 text-13px">
                <Tag size={14} />
                카테고리 관리
              </button>
            </div>
          </div>
        </header>
        <div className="mb-8">
          <CategoryFilter activeCatId={activeCatId} onChange={setActiveCatId} scrollOnPhone />
        </div>
      </>
    );
  }

  // 화면 아래에 떠 있는 빠른 추가 입력창 (데스크톱에선 사이드바 오른쪽 영역 기준으로 가운데 정렬)
  function renderQuickBar(placeholder: string) {
    return (
      <div className="fixed bottom-[62px] lg:bottom-0 left-0 lg:left-[76px] wide:left-[232px] right-0 z-40 pointer-events-none">
        <div className="max-w-3xl mx-auto px-4 lg:px-8 pb-3 lg:pb-6 pt-8 bg-gradient-to-t from-gray-50 via-gray-50/90 to-transparent dark:from-gray-950 dark:via-gray-950/90">
          <div className="pointer-events-auto bg-white dark:bg-gray-900 rounded-xl ring-1 ring-gray-200 dark:ring-gray-700 shadow-lg focus-within:ring-2 focus-within:ring-leaf-500 transition-shadow flex items-center gap-1 pl-3.5 pr-1.5 py-1.5">
            <Plus size={16} className="text-gray-500 flex-shrink-0 dark:text-gray-400" />
            <input maxLength={LIMITS.title} ref={quickInputRef} type="text" value={quickTitle}
              onChange={e => setQuickTitle(e.target.value)}
              placeholder={placeholder}
              className="flex-1 min-w-0 text-sm bg-transparent text-gray-900 dark:text-gray-100 placeholder-gray-400 focus:outline-none py-1.5 px-1.5"
              onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) handleQuickAdd(); }} />
            <button onClick={openNewDetail} aria-label="상세 옵션으로 추가" title="날짜·시간·마감일·반복 등 상세 옵션으로 추가"
              className="btn-icon w-auto px-2.5 gap-1 text-xs font-semibold whitespace-nowrap">
              <SlidersHorizontal size={14} />
              상세
            </button>
            <button onClick={handleQuickAdd} disabled={!quickTitle.trim() || quickLoading} aria-label="추가" className="btn-primary w-8 h-8">
              <ArrowUp size={16} strokeWidth={2.4} />
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (activeCatId !== null) {
    const cat = categories.find(c => c.id === activeCatId);

    return (
      <div className="max-w-3xl mx-auto px-4 lg:px-8 pt-8 sm:pt-10 pb-36">
        {renderHeader()}

        {cat && (
          <DndContext sensors={groupSensors} collisionDetection={collisionDetection} modifiers={[restrictToVerticalAxis]} onDragEnd={handleGroupDragEnd}>
            <CategoryBlock
              cat={cat}
              subGroups={subcatGroupsOf(cat.id)}
              bare={bareGroupOf(cat.id)}
              onEdit={openEdit}
              actions={getTodoActions}
              onAdd={addToCategoryGroup}
              emptyHint="보관 중인 할 일이 없어요. + 나 아래 입력창으로 추가해 보세요."
            />
          </DndContext>
        )}

        {renderQuickBar(`${cat?.name ?? ''}에 할 일 추가`)}
        {showModal && <TodoModal todo={editTodo} defaultCategoryId={activeCatId} defaultTitle={detailTitle} onClose={closeModal} />}
      </div>
    );
  }

  // 보관 중인 할 일이 하나도 없는 카테고리는 펼치지 않고 맨 아래 칩 한 줄로 모음 (빈 칸이 실제 할 일을 아래로 밀어내지 않게)
  const hasTodos = (catId: string) => todos.some(t => t.categoryId === catId);
  const filledCategories = visibleCategories.filter(c => hasTodos(c.id));
  const emptyCategories = visibleCategories.filter(c => !hasTodos(c.id));
  const isEmpty = filledCategories.length === 0 && noCategoryGroup.todos.length === 0;

  return (
    <div className="max-w-3xl mx-auto px-4 lg:px-8 pt-8 sm:pt-10 pb-36">
      {renderHeader()}

      {isEmpty && (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <div className="w-14 h-14 rounded-2xl bg-white dark:bg-gray-900 shadow-card flex items-center justify-center mb-4">
            <Package size={24} className="text-gray-500 dark:text-gray-400" />
          </div>
          <p className="text-gray-700 dark:text-gray-200 font-semibold">저장소가 비어 있어요</p>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">언젠가 할 일을 날짜 없이 모아두는 곳이에요. 아래 입력창으로 추가해 보세요.</p>
        </div>
      )}

      <DndContext
        sensors={groupSensors}
        collisionDetection={collisionDetection}
        modifiers={[restrictToVerticalAxis]}
        onDragEnd={handleGroupDragEnd}
      >
        <div>
          {filledCategories.map(cat => (
            <CategoryBlock
              key={cat.id}
              cat={cat}
              subGroups={subcatGroupsOf(cat.id)}
              bare={bareGroupOf(cat.id)}
              onEdit={openEdit}
              actions={getTodoActions}
              onAdd={addToCategoryGroup}
            />
          ))}
          {noCategoryGroup.todos.length > 0 && (
            <section className="mb-10">
              <div className="flex items-center gap-2.5 py-1 mb-3">
                <span className="w-2.5 h-2.5 rounded-full flex-shrink-0 bg-gray-300 dark:bg-gray-600" />
                <span className="text-15px font-bold tracking-[-0.02em] text-gray-600 dark:text-gray-300">분류 없음</span>
                <span className="count-pill">{noCategoryGroup.todos.length}</span>
              </div>
              <TodoGroupList group={noCategoryGroup} onEdit={openEdit} actions={getTodoActions} />
            </section>
          )}
          <EmptyChips label="비어 있는 카테고리" items={emptyCategories.map(cat => ({
            id: `cat-${cat.id}${DROP_SUFFIX}`, name: cat.name, color: cat.color, title: `${cat.name}만 보기`, onClick: () => setActiveCatId(cat.id),
          }))} />
        </div>
      </DndContext>

      {renderQuickBar('할 일 추가 (날짜 없이 보관)')}

      {showModal && <TodoModal todo={editTodo} defaultTitle={detailTitle} onClose={closeModal} />}
    </div>
  );
}
