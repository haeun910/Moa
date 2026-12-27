import { beforeEach, describe, expect, it } from 'vitest';
import { dropNoteDraft, dropNoteDraftFor, keepNoteDraft, noteDraftAction, readNoteDraft, noteSignature, rememberNoteContent } from './noteDraft';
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
  it('편집기가 알던 내용이 서버에 그대로면 마저 저장 (시계와 상관없음)', () => {
    const known = [noteSignature('회의', '안건 1')];
    expect(noteDraftAction(draft({ known }), [note({ updatedAt: iso(AT + 10 * 60_000) })])).toEqual({ kind: 'update', id: 'n1' });
  });
  it('적어 둔 직후(2분 안)에 다른 기기에서 고친 메모도 덮어쓰지 않음', () => {
    const known = [noteSignature('회의', '안건 1')];
    expect(noteDraftAction(draft({ known }), [note({ content: '다른 기기에서 고침', updatedAt: iso(AT + 30_000) })])).toEqual({ kind: 'none' });
  });
  it('먼저 보낸 저장이 뒤늦게 닿은 것은 다른 기기가 고친 것으로 보지 않음', () => {
    const known: string[] = [];
    rememberNoteContent(known, '회의', '안건 1');
    rememberNoteContent(known, '회의', '안건 1\n안'); // 떠나기 전에 보냈던 중간 내용
    expect(noteDraftAction(draft({ known }), [note({ content: '안건 1\n안', updatedAt: iso(AT + 1_000) })])).toEqual({ kind: 'update', id: 'n1' });
  });
  it('기억하는 내용은 가장 최근 20개까지', () => {
    const known: string[] = [];
    for (let i = 0; i < 25; i++) rememberNoteContent(known, '회의', `안건 ${i}`);
    expect(known).toHaveLength(20);
    expect(known).toContain(noteSignature('회의', '안건 24'));
    expect(known).not.toContain(noteSignature('회의', '안건 0'));
    expect(noteSignature('ab', 'c')).not.toBe(noteSignature('a', 'bc'));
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
  it('새 메모가 그 무렵 같은 내용으로 이미 만들어져 있으면 또 만들지 않음', () => {
    expect(noteDraftAction(draft({ id: null }), [note({ id: 'n9', content: '안건 1\n안건 2', createdAt: iso(AT - 2_000) })])).toEqual({ kind: 'none' });
  });
  it('예전부터 있던 메모와 제목·내용이 우연히 같아도 새 메모는 만듦', () => {
    expect(noteDraftAction(draft({ id: null }), [note({ id: 'old', content: '안건 1\n안건 2' })])).toEqual({ kind: 'create' });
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
  it('알고 있던 내용 표시도 함께 적어 두고 읽음 (예전에 적어 둔 것에는 없음)', () => {
    keepNoteDraft(draft({ known: ['2.4.abc'] }));
    expect(readNoteDraft('u1')?.known).toEqual(['2.4.abc']);
    keepNoteDraft(draft());
    expect(readNoteDraft('u1')?.known).toBeUndefined();
  });
  it('저장이 끝난 메모와 같은 것만 지움 (다른 메모가 적어 둔 것, 그사이 더 쓴 것은 남김)', () => {
    keepNoteDraft(draft({ id: 'n2', title: '둘째', content: '쓰는 중' }));
    dropNoteDraftFor('n1', '회의', '안건 1'); // 앞서 열었던 메모의 저장이 늦게 끝남
    expect(readNoteDraft('u1')?.id).toBe('n2');
    dropNoteDraftFor('n2', '둘째', '쓰는'); // 저장된 것보다 더 쓴 글이 적혀 있음
    expect(readNoteDraft('u1')?.content).toBe('쓰는 중');
    dropNoteDraftFor('n2', '둘째', '쓰는 중');
    expect(readNoteDraft('u1')).toBeNull();
  });
  it('만드는 중에 적어 둔 새 메모는 만들어진 뒤 내용이 같으면 지움', () => {
    keepNoteDraft(draft({ id: null }));
    dropNoteDraftFor('n-new', '회의', '안건 1\n안건 2');
    expect(readNoteDraft('u1')).toBeNull();
  });
});
