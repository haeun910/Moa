import { useSyncExternalStore } from 'react';

// 되돌릴 수 있는 삭제: 화면에서는 바로 숨기고, 실제 삭제는 잠깐 뒤에 함.
// 그 사이 "되돌리기"를 누르면 아무것도 지워지지 않았으므로 연결된 타임박스·반복 묶음까지 그대로 남음.
// 앱을 닫거나 다른 앱으로 넘어가면 기다리지 않고 바로 지움.
// 그때 보낸 삭제 요청은 창이 닫히며 끊길 수 있어서, 종류(kind)를 알려 준 삭제는 이 기기에 적어 두었다가
// 끝난 것이 확인되면 지움. 확인되지 못하고 남은 것은 다음에 앱을 열 때 마저 지움 (takeLeftoverDeletes)
export type PendingKind = 'todo' | 'schedule' | 'dday' | 'goal';
export interface LeftoverDelete { kind: PendingKind; id: string; at: number; tab?: string }

interface Entry { timer: ReturnType<typeof setTimeout>; run: () => void | Promise<unknown>; kind?: PendingKind }

const STORE_KEY = 'moa-pending-deletes';
const KINDS: readonly PendingKind[] = ['todo', 'schedule', 'dday', 'goal'];
// 다른 창이 아직 "되돌리기"를 기다리는 중일 수 있는 항목은 건드리지 않음.
// 같은 창에서 적은 것(새로고침한 경우)은 기다리지 않고 바로 마저 지움
const LEFTOVER_MIN_AGE_MS = 15_000;
const TAB_KEY = 'moa-tab-id';

// 이 창(탭)을 가리키는 표시. 새로고침해도 같고, 다른 창과는 다름
function tabId(): string {
  try {
    let id = sessionStorage.getItem(TAB_KEY);
    if (!id) {
      id = Math.random().toString(36).slice(2);
      sessionStorage.setItem(TAB_KEY, id);
    }
    return id;
  } catch {
    return '';
  }
}

const pending = new Map<string, Entry>();
const listeners = new Set<() => void>();
let snapshot: ReadonlySet<string> = new Set();
let watching = false;
// 창이 닫히는 중에 보낸 삭제는 끝났는지 믿을 수 없으므로 적어 둔 것을 남겨 둠 (다음에 열 때 다시 지워도 해가 없음)
let leaving = false;

function emit() {
  snapshot = new Set(pending.keys());
  for (const l of listeners) l();
}

function readStore(): LeftoverDelete[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORE_KEY) ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((e): e is LeftoverDelete =>
      !!e && typeof e === 'object'
      && KINDS.includes((e as LeftoverDelete).kind)
      && typeof (e as LeftoverDelete).id === 'string'
      && typeof (e as LeftoverDelete).at === 'number');
  } catch {
    return [];
  }
}

function writeStore(list: LeftoverDelete[]) {
  try {
    if (list.length === 0) localStorage.removeItem(STORE_KEY);
    else localStorage.setItem(STORE_KEY, JSON.stringify(list));
  } catch { /* 저장소를 못 쓰면 예전처럼 화면이 떠 있는 동안에만 지움 */ }
}

function remember(kind: PendingKind, id: string) {
  writeStore([...readStore().filter(e => e.id !== id), { kind, id, at: Date.now(), tab: tabId() }]);
}

function forget(id: string) {
  const list = readStore();
  if (list.some(e => e.id === id)) writeStore(list.filter(e => e.id !== id));
}

function finish(id: string) {
  const entry = pending.get(id);
  if (!entry) return;
  clearTimeout(entry.timer);
  pending.delete(id);
  emit();
  let result: void | Promise<unknown>;
  try {
    result = entry.run();
  } catch {
    return; // 적어 둔 것은 그대로 남아 다음에 다시 시도
  }
  if (!entry.kind) return;
  // 삭제가 끝난 것이 확인된 뒤에만 적어 둔 것을 지움 (창이 닫혀 끊기면 남아 있다가 다음에 지워짐)
  Promise.resolve(result).then(() => { if (!leaving) forget(id); }, () => { /* 실패: 다음에 다시 시도 */ });
}

export function flushPendingDeletes() {
  for (const id of [...pending.keys()]) finish(id);
}

export function scheduleDelete(id: string, run: () => void | Promise<unknown>, delayMs = 5000, kind?: PendingKind) {
  if (pending.has(id)) return;
  if (!watching && typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushPendingDeletes(); });
    window.addEventListener('pagehide', () => { leaving = true; flushPendingDeletes(); });
    window.addEventListener('pageshow', () => { leaving = false; }); // 뒤로 가기로 되살아난 화면
    watching = true;
  }
  if (kind) remember(kind, id);
  pending.set(id, { timer: setTimeout(() => finish(id), delayMs), run, kind });
  emit();
}

// 되돌리기: 예약한 삭제를 취소. 이미 지워졌으면 false
export function cancelDelete(id: string): boolean {
  const entry = pending.get(id);
  if (!entry) return false;
  clearTimeout(entry.timer);
  pending.delete(id);
  if (entry.kind) forget(id);
  emit();
  return true;
}

// 지난번에 끝내지 못한 삭제 목록을 꺼냄 (꺼낸 것은 적어 둔 곳에서 지움). 앱을 열 때 한 번 부름
export function takeLeftoverDeletes(now = Date.now()): LeftoverDelete[] {
  const list = readStore();
  const mine = tabId();
  const due = list.filter(e => !pending.has(e.id) && ((mine !== '' && e.tab === mine) || now - e.at >= LEFTOVER_MIN_AGE_MS));
  if (due.length > 0) writeStore(list.filter(e => !due.includes(e)));
  return due;
}

// 꺼낸 삭제가 또 실패했을 때 다음 기회에 다시 시도하도록 되돌려 놓음
export function restoreLeftoverDelete(entry: LeftoverDelete) {
  writeStore([...readStore().filter(e => e.id !== entry.id), entry]);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

// 곧 지워질(화면에서 숨길) 항목 id
export function usePendingDeleteIds(): ReadonlySet<string> {
  return useSyncExternalStore(subscribe, () => snapshot);
}
