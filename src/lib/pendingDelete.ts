import { useSyncExternalStore } from 'react';

// 되돌릴 수 있는 삭제: 화면에서는 바로 숨기고, 실제 삭제는 잠깐 뒤에 함.
// 그 사이 "되돌리기"를 누르면 아무것도 지워지지 않았으므로 연결된 타임박스·반복 묶음까지 그대로 남음.
// 앱을 닫거나 다른 앱으로 넘어가면 기다리지 않고 바로 지움
interface Entry { timer: ReturnType<typeof setTimeout>; run: () => void }

const pending = new Map<string, Entry>();
const listeners = new Set<() => void>();
let snapshot: ReadonlySet<string> = new Set();
let watching = false;

function emit() {
  snapshot = new Set(pending.keys());
  for (const l of listeners) l();
}

function finish(id: string) {
  const entry = pending.get(id);
  if (!entry) return;
  clearTimeout(entry.timer);
  pending.delete(id);
  emit();
  entry.run();
}

export function flushPendingDeletes() {
  for (const id of [...pending.keys()]) finish(id);
}

export function scheduleDelete(id: string, run: () => void, delayMs = 5000) {
  if (pending.has(id)) return;
  if (!watching && typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushPendingDeletes(); });
    window.addEventListener('pagehide', flushPendingDeletes);
    watching = true;
  }
  pending.set(id, { timer: setTimeout(() => finish(id), delayMs), run });
  emit();
}

// 되돌리기: 예약한 삭제를 취소. 이미 지워졌으면 false
export function cancelDelete(id: string): boolean {
  const entry = pending.get(id);
  if (!entry) return false;
  clearTimeout(entry.timer);
  pending.delete(id);
  emit();
  return true;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

// 곧 지워질(화면에서 숨길) 항목 id
export function usePendingDeleteIds(): ReadonlySet<string> {
  return useSyncExternalStore(subscribe, () => snapshot);
}
