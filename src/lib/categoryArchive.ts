import type { Category, Todo } from '../types';

// 끝난 카테고리 보관하기 (029)
// 원칙: 앞으로 할 일을 고르고 챙기는 곳(고르는 칸, 홈, 오늘 할 일, 미니 창, 밀린 할 일, 할 일 배치, 저장소)에서는 빠지고,
// 지난 기록을 보는 곳(달력, 검색, 성취 리포트, 백업)에는 남음. 할 일·하위카테고리 데이터는 건드리지 않음.

export function isArchivedCategory(category: Pick<Category, 'archivedAt'> | null | undefined): boolean {
  return !!category?.archivedAt;
}

export function archivedCategoryIds(categories: Category[]): Set<string> {
  return new Set(categories.filter(isArchivedCategory).map(c => c.id));
}

// 보관한 카테고리의 할 일을 뺀 목록 (분류 없는 할 일은 그대로)
export function withoutArchivedTodos<T extends Pick<Todo, 'categoryId'>>(todos: T[], archivedIds: ReadonlySet<string>): T[] {
  if (archivedIds.size === 0) return todos;
  return todos.filter(t => !t.categoryId || !archivedIds.has(t.categoryId));
}

// 고르는 칸에 보여줄 카테고리: 쓰는 중인 것 + 지금 골라져 있는 것이 보관한 카테고리면 그것도 (모르는 사이에 분류가 바뀌지 않게)
export function categoryChoices(categories: Category[], currentId?: string | null): Category[] {
  return categories.filter(c => !isArchivedCategory(c) || c.id === currentId);
}

// 보관함 목록 순서: 최근에 보관한 것이 위로
export function sortArchived(categories: Category[]): Category[] {
  return categories.filter(isArchivedCategory).sort((a, b) => (b.archivedAt ?? '').localeCompare(a.archivedAt ?? ''));
}

// 보관 확인 문구에 쓰는 개수: 끝내지 않은 할 일 = 완료도 '안 하기'도 아닌 것
export function categoryTodoCounts(todos: Todo[], categoryId: string): { total: number; unfinished: number } {
  let total = 0;
  let unfinished = 0;
  for (const t of todos) {
    if (t.categoryId !== categoryId) continue;
    total++;
    if (!t.completed && !t.skipped) unfinished++;
  }
  return { total, unfinished };
}
