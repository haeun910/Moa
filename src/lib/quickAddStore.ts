// 빠른 추가 시트 열기: 폰·태블릿 화면 어디서든 openQuickAdd()를 부르면 Layout이 시트를 띄움
export type QuickAddKind = 'todo' | 'schedule' | 'dday';

export interface QuickAddRequest {
  kind: QuickAddKind;
  date: string | null; // 미리 골라 둘 날짜 (YYYY-MM-DD). null = 오늘
}

type Listener = (request: QuickAddRequest | null) => void;

let current: QuickAddRequest | null = null;
const listeners = new Set<Listener>();

function emit() {
  for (const l of listeners) l(current);
}

export function openQuickAdd(request: Partial<QuickAddRequest> = {}) {
  current = { kind: request.kind ?? 'todo', date: request.date ?? null };
  emit();
}

export function closeQuickAdd() {
  if (!current) return;
  current = null;
  emit();
}

export function subscribeQuickAdd(listener: Listener): () => void {
  listeners.add(listener);
  listener(current);
  return () => { listeners.delete(listener); };
}
