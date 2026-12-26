import { describe, expect, it } from 'vitest';
import { openQuickAdd, readQuickAddDraft, resumesQuickAddForm, saveQuickAddDraft, setQuickAddOwner, subscribeQuickAdd } from './quickAddStore';
import type { QuickAddDraft, QuickAddRequest } from './quickAddStore';

const draft = (over: Partial<QuickAddDraft> = {}): QuickAddDraft => ({
  title: '자격증 시험', notes: '', origin: { kind: 'dday', date: null },
  form: { kind: 'dday', date: '2026-12-24', endDate: '', multiDay: false, categoryId: null, subcategoryId: null, startTime: '', endTime: '', repeat: { freq: 'none', weekdays: [], until: '' }, remind: null, ddayDate: '2027-03-01', withPlan: false },
  ...over,
});

function requestFor(open: Parameters<typeof openQuickAdd>[0]): QuickAddRequest {
  let seen: QuickAddRequest | null = null;
  const off = subscribeQuickAdd(r => { if (r) seen = r; });
  openQuickAdd(open);
  off();
  return seen!;
}

describe('빠른 추가에서 쓰다 만 것', () => {
  it('쓴 계정에만 돌려줌 (같은 기기에서 다른 계정으로 들어오면 보이지 않음)', () => {
    setQuickAddOwner('user-a');
    saveQuickAddDraft(draft());
    expect(readQuickAddDraft()?.title).toBe('자격증 시험');
    setQuickAddOwner(null);
    expect(readQuickAddDraft()).toBeNull();
    setQuickAddOwner('user-b');
    expect(readQuickAddDraft()).toBeNull();
    setQuickAddOwner('user-a');
    expect(readQuickAddDraft()?.title).toBe('자격증 시험');
  });

  it('글이 없으면 기억하지 않음', () => {
    saveQuickAddDraft(draft({ title: '  ', notes: '' }));
    expect(readQuickAddDraft()).toBeNull();
  });

  it('추가를 마치고 닫을 때는 비움 (다음에 열 때 방금 추가한 것이 또 채워지지 않게)', () => {
    saveQuickAddDraft(draft());
    expect(readQuickAddDraft()).not.toBeNull();
    saveQuickAddDraft(null);
    expect(readQuickAddDraft()).toBeNull();
  });

  it('고르던 종류와 날짜는 + 버튼이나 처음과 같은 길로 다시 열었을 때만 이어서 씀', () => {
    const d = draft();
    expect(resumesQuickAddForm(d, requestFor({}))).toBe(true); // + 버튼
    expect(resumesQuickAddForm(d, requestFor({ kind: 'dday' }))).toBe(true); // 처음과 같은 길
    expect(resumesQuickAddForm(d, requestFor({ date: '2026-12-30' }))).toBe(false); // 다른 날짜를 골라서 엶
    expect(resumesQuickAddForm(null, requestFor({}))).toBe(false);
  });
});
