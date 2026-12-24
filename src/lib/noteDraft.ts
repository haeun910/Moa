import type { Note } from '../types';

// 메모를 쓰다가 창을 닫거나 새로 고치면 서버 저장이 끝나기 전에 창이 먼저 닫힐 수 있음.
// 그래서 떠나는 순간의 내용을 이 기기에 먼저 적어 두고(동기 저장이라 반드시 남음),
// 서버 저장이 끝나면 지우고, 끝나지 못했으면 다음에 앱을 열 때 서버에 마저 저장함.
const KEY = 'moa-note-draft';
// 기기 시계와 서버 시계가 조금 달라도 방금 쓴 글을 버리지 않도록 두는 여유
const CLOCK_SLACK_MS = 2 * 60_000;
// 새 메모를 만드는 요청이 먼저 서버에 닿았는지 찾아볼 범위
const CREATED_NEAR_MS = 5 * 60_000;

export interface NoteDraft {
  userId: string;
  /** 아직 서버에 만들어지지 않은 새 메모면 null */
  id: string | null;
  title: string;
  content: string;
  folderId: string | null;
  /** 적어 둔 시각 (기기 시계, ms) */
  at: number;
}

export type NoteDraftAction =
  | { kind: 'none' }
  | { kind: 'update'; id: string }
  | { kind: 'create' };

function storage(): Storage | null {
  try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; }
}

export function keepNoteDraft(draft: NoteDraft): void {
  try { storage()?.setItem(KEY, JSON.stringify(draft)); } catch { /* 저장 공간이 없으면 서버 저장에만 맡김 */ }
}

export function dropNoteDraft(): void {
  try { storage()?.removeItem(KEY); } catch { /* 다음에 열 때 내용이 같으면 아무 일도 하지 않음 */ }
}

/**
 * 방금 서버에 저장한 내용과 같은 것만 지움.
 * 적어 두는 자리는 하나뿐이라, 앞서 열었던 메모의 저장이 늦게 끝나면서 지금 쓰는 다른 메모가 적어 둔 것을 지우면 안 됨.
 * id 가 없는 것(만드는 중에 적어 둔 새 메모)은 내용이 같으면 그 메모로 봄
 */
export function dropNoteDraftFor(id: string | null, title: string, content: string): void {
  try {
    const raw = storage()?.getItem(KEY);
    if (!raw) return;
    const d = JSON.parse(raw) as Partial<NoteDraft> | null;
    const sameNote = !!d && (d.id === id || d.id == null);
    if (sameNote && d.title === title && d.content === content) storage()?.removeItem(KEY);
  } catch { /* 남아 있어도 다음에 열 때 내용이 같으면 아무 일도 하지 않음 */ }
}

/** 이 계정이 적어 둔 것만 돌려줌 (다른 계정 것은 건드리지 않고 그대로 둠) */
export function readNoteDraft(userId: string): NoteDraft | null {
  try {
    const raw = storage()?.getItem(KEY);
    if (!raw) return null;
    const d = JSON.parse(raw) as Partial<NoteDraft> | null;
    if (!d || d.userId !== userId || typeof d.title !== 'string' || typeof d.content !== 'string' || typeof d.at !== 'number') return null;
    return { userId, id: typeof d.id === 'string' ? d.id : null, title: d.title, content: d.content, folderId: typeof d.folderId === 'string' ? d.folderId : null, at: d.at };
  } catch {
    return null;
  }
}

/** 적어 둔 내용으로 무엇을 할지: 서버 메모와 같으면 그대로, 다른 기기에서 더 나중에 고쳤으면 그쪽을 존중 */
export function noteDraftAction(draft: NoteDraft, notes: Pick<Note, 'id' | 'title' | 'content' | 'createdAt' | 'updatedAt'>[]): NoteDraftAction {
  if (draft.id) {
    const note = notes.find(n => n.id === draft.id);
    if (!note) return { kind: 'none' }; // 그사이 지워진 메모는 되살리지 않음
    if (note.title === draft.title && note.content === draft.content) return { kind: 'none' };
    if (Date.parse(note.updatedAt) > draft.at + CLOCK_SLACK_MS) return { kind: 'none' };
    return { kind: 'update', id: note.id };
  }
  if (!draft.title.trim() && !draft.content.trim()) return { kind: 'none' };
  // 만드는 요청이 서버에 닿았는지는 "그 무렵에 만들어진 메모"에서만 찾음
  // (예전부터 있던 메모와 우연히 제목·내용이 같다고 해서 새 메모가 저장된 것으로 보면, 새 메모가 사라짐)
  const near = notes.filter(n => Math.abs(Date.parse(n.createdAt) - draft.at) <= CREATED_NEAR_MS);
  if (near.some(n => n.title === draft.title && n.content === draft.content)) return { kind: 'none' };
  // 만드는 요청은 서버에 닿았는데 그 뒤에 더 쓴 글만 빠진 경우: 새로 또 만들지 않고 그 메모를 이어서 고침
  const started = near.find(n => draft.title.startsWith(n.title) && draft.content.startsWith(n.content) && (n.title !== '' || n.content !== ''));
  return started ? { kind: 'update', id: started.id } : { kind: 'create' };
}
