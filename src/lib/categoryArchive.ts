import type { Category, Subcategory, Todo } from '../types';

// 끝난 카테고리 보관하기 (029), 끝난 하위카테고리 보관하기 (030)
// 원칙: 앞으로 할 일을 고르고 챙기는 곳(고르는 칸, 홈, 오늘 할 일, 미니 창, 밀린 할 일, 할 일 배치, 저장소)에서는 빠지고,
// 지난 기록을 보는 곳(달력, 검색, 성취 리포트, 백업)에는 남음. 할 일·하위카테고리 데이터는 건드리지 않음.

export function isArchivedCategory(category: Pick<Category, 'archivedAt'> | null | undefined): boolean {
  return !!category?.archivedAt;
}

// 하위카테고리도 같은 규칙 (보관한 시각이 있으면 보관함)
export const isArchivedSubcategory: (subcategory: Pick<Subcategory, 'archivedAt'> | null | undefined) => boolean = isArchivedCategory;

export function archivedSubcategoryIds(subcategories: Subcategory[]): Set<string> {
  return new Set(subcategories.filter(isArchivedSubcategory).map(s => s.id));
}

export function archivedCategoryIds(categories: Category[]): Set<string> {
  return new Set(categories.filter(isArchivedCategory).map(c => c.id));
}

// 보관한 카테고리·하위카테고리의 할 일을 뺀 목록 (분류 없는 할 일은 그대로)
export function withoutArchivedTodos<T extends Pick<Todo, 'categoryId' | 'subcategoryId'>>(
  todos: T[], archivedIds: ReadonlySet<string>, archivedSubIds: ReadonlySet<string> = new Set(),
): T[] {
  if (archivedIds.size === 0 && archivedSubIds.size === 0) return todos;
  return todos.filter(t =>
    !(t.categoryId && archivedIds.has(t.categoryId)) && !(t.subcategoryId && archivedSubIds.has(t.subcategoryId)));
}

// 고르는 칸에 보여줄 카테고리: 쓰는 중인 것 + 지금 골라져 있는 것이 보관한 카테고리면 그것도 (모르는 사이에 분류가 바뀌지 않게)
export function categoryChoices(categories: Category[], currentId?: string | null): Category[] {
  return categories.filter(c => !isArchivedCategory(c) || c.id === currentId);
}

// 고르는 칸에 보여줄 하위카테고리: 그 카테고리의 쓰는 중인 것 + 지금 골라져 있는 것이 보관한 것이면 그것도
export function subcategoryChoices(subcategories: Subcategory[], categoryId: string | null | undefined, currentId?: string | null): Subcategory[] {
  if (!categoryId) return [];
  return subcategories.filter(s => s.categoryId === categoryId && (!isArchivedSubcategory(s) || s.id === currentId));
}

// 보관함 목록 순서: 최근에 보관한 것이 위로
export function sortArchived<T extends { archivedAt?: string | null }>(items: T[]): T[] {
  return items.filter(isArchivedCategory).sort((a, b) => (b.archivedAt ?? '').localeCompare(a.archivedAt ?? ''));
}

// 보관 확인 문구에 쓰는 개수: 끝내지 않은 할 일 = 완료도 '안 하기'도 아닌 것
export function categoryTodoCounts(todos: Todo[], categoryId: string): { total: number; unfinished: number } {
  return countTodos(todos, t => t.categoryId === categoryId);
}

export function subcategoryTodoCounts(todos: Todo[], subcategoryId: string): { total: number; unfinished: number } {
  return countTodos(todos, t => t.subcategoryId === subcategoryId);
}

function countTodos(todos: Todo[], match: (t: Todo) => boolean): { total: number; unfinished: number } {
  let total = 0;
  let unfinished = 0;
  for (const t of todos) {
    if (!match(t)) continue;
    total++;
    if (!t.completed && !t.skipped) unfinished++;
  }
  return { total, unfinished };
}

// 새 하위카테고리 이름이 같은 카테고리의 보관한 하위카테고리와 같은지 (같은 이름이 두 개가 되면 고르는 칸에서 구분이 안 됨)
export function archivedSubcategoryNamed(subcategories: Subcategory[], categoryId: string, name: string): Subcategory | undefined {
  const n = name.trim();
  return subcategories.find(s => s.categoryId === categoryId && isArchivedSubcategory(s) && s.name.trim() === n);
}
