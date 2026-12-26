// 빠른 추가 시트 열기: 폰·태블릿 화면 어디서든 openQuickAdd()를 부르면 Layout이 시트를 띄움
import type { RepeatRule } from './recurrence';

export type QuickAddKind = 'todo' | 'schedule' | 'dday';

export interface QuickAddRequest {
  kind: QuickAddKind;
  date: string | null; // 미리 골라 둘 날짜 (YYYY-MM-DD). null = 오늘
  plain: boolean; // 종류도 날짜도 정하지 않고 연 경우 (어느 화면에나 있는 + 버튼)
}

type Listener = (request: QuickAddRequest | null) => void;

let current: QuickAddRequest | null = null;
const listeners = new Set<Listener>();

function emit() {
  for (const l of listeners) l(current);
}

export function openQuickAdd(request: Partial<QuickAddRequest> = {}) {
  current = { kind: request.kind ?? 'todo', date: request.date ?? null, plain: request.kind === undefined && request.date == null };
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

// 쓰다가 닫은 것: 바깥을 잘못 눌러 시트가 닫혀도 다시 열면 이어서 쓸 수 있게 잠깐 기억함
// (앱을 새로 열면 사라짐. 추가를 마치면 비워짐)
// 글만 돌려놓으면 종류·날짜가 처음 값으로 돌아가 엉뚱한 날짜나 종류로 추가될 수 있어서, 고르던 것도 함께 기억함
export interface QuickAddForm {
  kind: QuickAddKind;
  date: string | null;
  endDate: string;
  multiDay: boolean;
  categoryId: string | null;
  subcategoryId: string | null;
  startTime: string;
  endTime: string;
  repeat: RepeatRule;
  remind: number | null;
  ddayDate: string;
  withPlan: boolean;
}
export interface QuickAddDraft {
  title: string;
  notes: string;
  origin: { kind: QuickAddKind; date: string | null }; // 처음 열었던 길
  form: QuickAddForm;
}
let draft: QuickAddDraft | null = null;
// 쓰던 글은 그것을 쓴 계정이 로그인해 있을 때만 돌려줌:
// 같은 기기를 이어 쓰는 다음 사람(로그아웃 뒤 다른 계정으로 로그인)에게 앞사람이 쓰던 글이 보이면 안 됨
let owner: string | null = null;
let draftOwner: string | null = null;

export function setQuickAddOwner(userId: string | null) {
  owner = userId;
}

export function saveQuickAddDraft(next: QuickAddDraft | null) {
  draft = next && (next.title.trim() || next.notes.trim()) ? next : null;
  draftOwner = owner;
}

export function readQuickAddDraft(): QuickAddDraft | null {
  return draft && draftOwner === owner ? draft : null;
}

// 고르던 것까지 이어서 쓸지: 종류·날짜를 정하지 않고 열었거나(+ 버튼), 처음과 같은 길로 다시 열었을 때만.
// 다른 날짜·종류를 골라서 열었으면 그쪽을 따르고 글만 이어 씀
export function resumesQuickAddForm(d: QuickAddDraft | null, request: QuickAddRequest): d is QuickAddDraft {
  return !!d && (request.plain || (d.origin.kind === request.kind && d.origin.date === request.date));
}
