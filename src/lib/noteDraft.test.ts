import { beforeEach, describe, expect, it } from 'vitest';
import { dropNoteDraft, keepNoteDraft, noteDraftAction, readNoteDraft } from './noteDraft';
import type { NoteDraft } from './noteDraft';

const AT = Date.parse('2026-12-24T05:00:00Z');
const iso = (ms: number) => new Date(ms).toISOString();
const draft = (over: Partial<NoteDraft> = {}): NoteDraft => ({ userId: 'u1', id: 'n1', title: '회의', content: '안건 1\n안건 2', folderId: null, at: AT, ...over });
const note = (over: Record<string, string> = {}) => ({ id: 'n1', title: '회의', content: '안건 1', createdAt: iso(AT - 3_600_000), updatedAt: iso(AT - 5_000), ...over });

describe('noteDraftAction', () => {
  it('서버 메모가 적어 둔 것보다 예전 내용이면 마저 저장', () => {
    expect(noteDraftAction(draft(), [note()])).toEqual({ kind: 'update', id: 'n1' });
  });
  it('내용이 이미 같으면 아무것도 하지 않음', () => {
    expect(noteDraftAction(draft(), [note({ content: '안건 1\n안건 2' })])).toEqual({ kind: 'none' });
  });
  it('다른 기기에서 한참 뒤에 고친 메모는 덮어쓰지 않음', () => {
    expect(noteDraftAction(draft(), [note({ content: '다른 기기에서 고침', updatedAt: iso(AT + 10 * 60_000) })])).toEqual({ kind: 'none' });
  });
  it('시계가 조금 어긋난 정도(2분 안)면 방금 쓴 글을 살림', () => {
    expect(noteDraftAction(draft(), [note({ updatedAt: iso(AT + 60_000) })])).toEqual({ kind: 'update', id: 'n1' });
  });
  it('그사이 지워진 메모는 되살리지 않음', () => {
    expect(noteDraftAction(draft(), [])).toEqual({ kind: 'none' });
  });
  it('아직 서버에 없는 새 메모는 새로 만듦', () => {
    expect(noteDraftAction(draft({ id: null }), [note({ id: 'other', title: '다른 메모', content: '다른 내용' })])).toEqual({ kind: 'create' });
  });
  it('새 메모가 앞부분만 서버에 만들어져 있으면 또 만들지 않고 그 메모를 고침', () => {
    expect(noteDraftAction(draft({ id: null }), [note({ id: 'n9', createdAt: iso(AT - 2_000) })])).toEqual({ kind: 'update', id: 'n9' });
  });
  it('빈 새 메모는 만들지 않음', () => {
    expect(noteDraftAction(draft({ id: null, title: ' ', content: '' }), [])).toEqual({ kind: 'none' });
  });
});

describe('적어 두기', () => {
  beforeEach(() => {
    const data = new Map<string, string>();
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => { data.set(k, v); },
      removeItem: (k: string) => { data.delete(k); },
    };
  });
  it('같은 계정만 읽고, 지우면 없어짐', () => {
    keepNoteDraft(draft());
    expect(readNoteDraft('u1')?.content).toBe('안건 1\n안건 2');
    expect(readNoteDraft('u2')).toBeNull();
    dropNoteDraft();
    expect(readNoteDraft('u1')).toBeNull();
  });
});
