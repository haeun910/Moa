// 할 일을 추가할 때 마지막에 고른 카테고리·하위카테고리를 기기에 기억해 두고 다음에 미리 골라 줌
const LAST_CATEGORY_KEY = 'day-composer-last-category';
const LAST_SUBCATEGORY_KEY = 'day-composer-last-subcategory';

export function readLastCategory(): string | null {
  try { return localStorage.getItem(LAST_CATEGORY_KEY); } catch { return null; }
}
export function writeLastCategory(id: string) {
  try { localStorage.setItem(LAST_CATEGORY_KEY, id); } catch { /* 저장 못 해도 동작에는 지장 없음 */ }
}
// 마지막에 고른 하위카테고리 (카테고리별로 기억. 없음 = "미정")
export function readLastSubcategory(categoryId: string): string | null {
  try { return (JSON.parse(localStorage.getItem(LAST_SUBCATEGORY_KEY) ?? '{}') as Record<string, string | null>)[categoryId] ?? null; } catch { return null; }
}
export function writeLastSubcategory(categoryId: string, id: string | null) {
  try {
    const all = JSON.parse(localStorage.getItem(LAST_SUBCATEGORY_KEY) ?? '{}') as Record<string, string | null>;
    all[categoryId] = id;
    localStorage.setItem(LAST_SUBCATEGORY_KEY, JSON.stringify(all));
  } catch { /* 저장 못 해도 동작에는 지장 없음 */ }
}
