// 백업 파일(설정 > 데이터 내보내기로 받은 JSON) 가져오기: 파일을 읽어 "무엇을 넣을지" 계획만 세움.
// 실제로 서버에 넣는 일은 db.ts 의 insertBackupRows 가 함 (이 파일은 네트워크를 쓰지 않아 테스트하기 쉬움).
//
// 규칙
// - 지금 계정에 이미 있는 항목은 건드리지 않고(덮어쓰지 않음), 없는 항목만 추가함. 그래서 같은 파일을 두 번 가져와도 늘어나지 않음
// - 같은 계정의 백업이면 원래 id 그대로 넣음. 다른 계정의 백업이면 (내 계정, 원래 id)로 정해지는 새 id 를 씀
//   (id 는 계정을 통틀어 하나뿐이라 남의 id 로는 넣을 수 없고, 정해진 계산이라 다시 가져와도 같은 id 가 나옴)
// - 카테고리, 하위카테고리, 메모 폴더는 이름이 같은 것이 이미 있으면 새로 만들지 않고 그쪽으로 연결함
// - 파일 내용은 믿지 않음: 아는 칸만, 형식과 길이가 맞는 줄만 넣고, 연결(카테고리 등)은 내 것으로 확인된 것만 남김
import { LIMITS } from './limits';

export const BACKUP_FORMAT = 'moa-db-rows-v1';
export const MAX_BACKUP_BYTES = 30 * 1024 * 1024;

// 넣는 순서 = 연결되는 쪽이 먼저 (카테고리 → 하위카테고리 → … → 타임박스)
export const IMPORT_TABLES = ['categories', 'subcategories', 'note_folders', 'ddays', 'todos', 'schedules', 'notes', 'monthly_goals', 'timeblocks'] as const;
export type ImportTable = typeof IMPORT_TABLES[number];

export const IMPORT_LABELS: Record<ImportTable, string> = {
  categories: '카테고리',
  subcategories: '하위카테고리',
  note_folders: '메모 폴더',
  ddays: 'D-Day',
  todos: '할 일',
  schedules: '일정',
  notes: '메모',
  monthly_goals: '이번 달 목표',
  timeblocks: '타임박스',
};

// 백업 파일에서 각 표가 들어 있는 이름 (exportAllUserData 의 키)
const FILE_KEYS: Record<ImportTable, string> = {
  categories: 'categories',
  subcategories: 'subcategories',
  note_folders: 'noteFolders',
  ddays: 'ddays',
  todos: 'todos',
  schedules: 'schedules',
  notes: 'notes',
  monthly_goals: 'monthlyGoals',
  timeblocks: 'timeblocks',
};

export type BackupErrorCode = 'too-big' | 'not-json' | 'wrong-format';
export class BackupError extends Error {
  code: BackupErrorCode;
  constructor(code: BackupErrorCode) {
    super(code);
    this.name = 'BackupError';
    this.code = code;
  }
}

export const BACKUP_ERROR_MESSAGES: Record<BackupErrorCode, string> = {
  'too-big': '파일이 너무 커요 (30MB까지 가져올 수 있어요).',
  'not-json': '파일을 읽지 못했어요. 모아에서 내보낸 백업 파일(JSON)인지 확인해 주세요.',
  'wrong-format': '모아에서 내보낸 백업 파일이 아니에요. 설정의 "데이터 내보내기"로 받은 파일을 골라 주세요.',
};

type Row = Record<string, unknown>;

export interface ImportCount {
  inFile: number;   // 파일에 들어 있는 수
  add: number;      // 새로 넣을 수
  existing: number; // 이미 있어서 그대로 두는 수 (이름이 같아 합쳐지는 것 포함)
  invalid: number;  // 형식이 맞지 않아 건너뛰는 수
}

export interface ImportPlan {
  exportedAt: string | null;
  fromOtherAccount: boolean;
  rows: Record<ImportTable, Row[]>;
  counts: Record<ImportTable, ImportCount>;
  totalToAdd: number;
}

// 지금 계정에 있는 데이터 (exportAllUserData 결과에서 필요한 칸만)
export interface CurrentData {
  categories: { id: string; name: string; sort_order?: number; archived_at?: string | null }[];
  subcategories: { id: string; category_id: string; name: string }[];
  noteFolders: { id: string; name: string; sort_order?: number }[];
  ddays: { id: string }[];
  todos: { id: string }[];
  schedules: { id: string }[];
  notes: { id: string }[];
  monthlyGoals: { id: string }[];
  timeblocks: { id: string }[];
}

// ── 값 검사 ─────────────────────────────────────────────
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);
// 모양만 맞고 달력에 없는 날짜(2월 31일 등)는 받지 않음: DB 가 그 줄에서 오류를 내면 같은 묶음의 멀쩡한 줄까지 못 들어감
function isDate(v: unknown): v is string {
  if (typeof v !== 'string' || !DATE.test(v) || v < '0001-01-01') return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}
const bool = (v: unknown) => v === true;
const int = (v: unknown, fallback = 0) => (typeof v === 'number' && Number.isInteger(v) && Math.abs(v) <= 2_000_000_000 ? v : fallback);

// 꼭 있어야 하는 글자: 길이가 맞지 않으면 undefined (그 줄을 건너뜀)
function text(v: unknown, max: number, min = 0): string | undefined {
  return typeof v === 'string' && v.length >= min && v.length <= max ? v : undefined;
}
// 없어도 되는 글자: 형식이 다르거나 너무 길면 비움
function optText(v: unknown, max: number): string | null {
  return typeof v === 'string' && v.length <= max ? v : null;
}
function optDate(v: unknown): string | null {
  return isDate(v) ? v : null;
}
function optTime(v: unknown): string | null {
  return typeof v === 'string' && TIME.test(v) ? v : null;
}
function optMinutes(v: unknown, max: number): number | null {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max ? v : null;
}
function timestamp(v: unknown): string | undefined {
  if (typeof v !== 'string' || v.length > 40) return undefined;
  const ms = Date.parse(v);
  return Number.isNaN(ms) ? undefined : new Date(ms).toISOString();
}
// 만든 때·고친 때는 있으면 그대로, 없으면 서버가 지금 시각으로 채움
function withTimes(row: Row, src: Row, keys: ('created_at' | 'updated_at')[]): Row {
  for (const k of keys) {
    const t = timestamp(src[k]);
    if (t) row[k] = t;
  }
  return row;
}

// 다른 계정의 백업을 넣을 때 쓸 id: (내 계정, 원래 id)로 정해지는 UUID. 같은 파일을 다시 가져와도 같은 값
export async function deriveImportId(userId: string, originalId: string): Promise<string> {
  const data = new TextEncoder().encode(`moa-import:${userId}:${originalId.toLowerCase()}`);
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', data)).slice(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50; // UUID 버전 칸
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // UUID 변형 칸
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function parseFile(raw: string): Record<string, unknown> {
  if (raw.length > MAX_BACKUP_BYTES) throw new BackupError('too-big');
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new BackupError('not-json');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new BackupError('wrong-format');
  const file = parsed as Record<string, unknown>;
  if (file.format !== BACKUP_FORMAT) throw new BackupError('wrong-format');
  return file;
}

function rowsOf(file: Record<string, unknown>, table: ImportTable): Row[] {
  const list = file[FILE_KEYS[table]];
  return Array.isArray(list) ? list.filter((r): r is Row => !!r && typeof r === 'object' && !Array.isArray(r)) : [];
}

const emptyCount = (): ImportCount => ({ inFile: 0, add: 0, existing: 0, invalid: 0 });

export async function buildImportPlan(raw: string, userId: string, current: CurrentData): Promise<ImportPlan> {
  const file = parseFile(raw);
  const source = Object.fromEntries(IMPORT_TABLES.map(t => [t, rowsOf(file, t)])) as Record<ImportTable, Row[]>;

  // 파일이 어느 계정의 것인지: 줄에 적힌 user_id (하나라도 내 것이 아니면 다른 계정의 백업으로 봄)
  const owners = new Set<string>();
  for (const t of IMPORT_TABLES) for (const r of source[t]) if (typeof r.user_id === 'string') owners.add(r.user_id);
  const fromOtherAccount = !(owners.size === 1 && owners.has(userId));

  // 원래 id → 넣을 id. 같은 반복 묶음(series_id)도 같은 규칙으로 바꿔야 묶음이 유지됨
  const idCache = new Map<string, string>();
  async function targetId(original: string): Promise<string> {
    if (!fromOtherAccount) return original.toLowerCase();
    let id = idCache.get(original);
    if (!id) {
      id = await deriveImportId(userId, original);
      idCache.set(original, id);
    }
    return id;
  }
  async function optSeries(v: unknown): Promise<string | null> {
    return isUuid(v) ? targetId(v) : null;
  }

  const rows = Object.fromEntries(IMPORT_TABLES.map(t => [t, [] as Row[]])) as Record<ImportTable, Row[]>;
  const counts = Object.fromEntries(IMPORT_TABLES.map(t => [t, emptyCount()])) as Record<ImportTable, ImportCount>;

  // 표마다: 원래 id → 내 계정에서 쓸 수 있는 id (이미 있는 것 + 이번에 넣는 것). 여기에 없는 연결은 끊음
  const resolved = Object.fromEntries(IMPORT_TABLES.map(t => [t, new Map<string, string>()])) as Record<ImportTable, Map<string, string>>;
  const have: Record<ImportTable, Set<string>> = {
    categories: new Set(current.categories.map(r => r.id)),
    subcategories: new Set(current.subcategories.map(r => r.id)),
    note_folders: new Set(current.noteFolders.map(r => r.id)),
    ddays: new Set(current.ddays.map(r => r.id)),
    todos: new Set(current.todos.map(r => r.id)),
    schedules: new Set(current.schedules.map(r => r.id)),
    notes: new Set(current.notes.map(r => r.id)),
    monthly_goals: new Set(current.monthlyGoals.map(r => r.id)),
    timeblocks: new Set(current.timeblocks.map(r => r.id)),
  };
  const ref = (table: ImportTable, v: unknown): string | null => (typeof v === 'string' ? resolved[table].get(v.toLowerCase()) ?? null : null);

  // 한 표를 처리: build 가 넣을 줄을 돌려주면 추가, undefined 면 형식 오류, sameAs 가 id 를 돌려주면 이미 있는 것으로 연결
  async function plan(
    table: ImportTable,
    build: (src: Row, id: string) => Promise<Row | undefined> | Row | undefined,
    sameAs?: (src: Row) => string | undefined,
  ) {
    const seen = new Set<string>();
    for (const src of source[table]) {
      const count = counts[table];
      count.inFile++;
      if (!isUuid(src.id) || seen.has(src.id.toLowerCase())) { count.invalid++; continue; }
      const original = src.id.toLowerCase();
      seen.add(original);
      const id = await targetId(original);
      if (have[table].has(id)) { resolved[table].set(original, id); count.existing++; continue; }
      const twin = sameAs?.(src);
      if (twin) { resolved[table].set(original, twin); count.existing++; continue; }
      const row = await build(src, id);
      if (!row) { count.invalid++; continue; }
      rows[table].push({ ...row, id, user_id: userId });
      resolved[table].set(original, id);
      count.add++;
    }
  }

  // 카테고리: 이름이 같은 것이 있으면 그쪽으로. 새로 넣는 것은 지금 목록 뒤에 파일의 순서대로
  const categoryByName = new Map(current.categories.map(c => [c.name.trim(), c.id]));
  let nextCategoryOrder = current.categories.reduce((m, c) => Math.max(m, c.sort_order ?? 0), -1) + 1;
  source.categories.sort((a, b) => int(a.sort_order) - int(b.sort_order));
  await plan('categories', (src, id) => {
    const name = text(src.name, LIMITS.categoryName, 1)?.trim();
    if (!name) return undefined;
    categoryByName.set(name, id); // 파일 안에 같은 이름이 두 번 있어도 하나로
    const archivedAt = timestamp(src.archived_at); // 보관한 카테고리는 보관한 채로 (029). 없으면 칸을 아예 안 보냄
    return withTimes({
      ...(archivedAt ? { archived_at: archivedAt } : {}),
      name,
      color: text(src.color, 32, 1) ?? '#6366f1',
      description: optText(src.description, LIMITS.longText),
      is_default: false, // "기본" 표시는 가입 때 만든 것에만
      sort_order: nextCategoryOrder++,
    }, src, ['created_at']);
  }, src => (typeof src.name === 'string' ? categoryByName.get(src.name.trim()) : undefined));

  const subKey = (categoryId: string, name: string) => `${categoryId}\n${name.trim()}`;
  const subByName = new Map(current.subcategories.map(s => [subKey(s.category_id, s.name), s.id]));
  await plan('subcategories', (src, id) => {
    const categoryId = ref('categories', src.category_id);
    const name = text(src.name, LIMITS.subcategoryName, 1)?.trim();
    if (!categoryId || !name) return undefined; // 카테고리 없는 하위카테고리는 둘 곳이 없음
    subByName.set(subKey(categoryId, name), id);
    const archivedAt = timestamp(src.archived_at); // 보관한 하위카테고리는 보관한 채로 (030). 없으면 칸을 아예 안 보냄
    return withTimes({
      ...(archivedAt ? { archived_at: archivedAt } : {}),
      category_id: categoryId, name, notes: optText(src.notes, LIMITS.longText), sort_order: int(src.sort_order),
    }, src, ['created_at']);
  }, src => {
    const categoryId = ref('categories', src.category_id);
    return categoryId && typeof src.name === 'string' ? subByName.get(subKey(categoryId, src.name)) : undefined;
  });

  const folderByName = new Map(current.noteFolders.map(f => [f.name.trim(), f.id]));
  let nextFolderOrder = current.noteFolders.reduce((m, f) => Math.max(m, f.sort_order ?? 0), -1) + 1;
  source.note_folders.sort((a, b) => int(a.sort_order) - int(b.sort_order));
  await plan('note_folders', (src, id) => {
    const name = text(src.name, LIMITS.folderName, 1)?.trim();
    if (!name) return undefined;
    folderByName.set(name, id);
    return withTimes({ name, sort_order: nextFolderOrder++ }, src, ['created_at']);
  }, src => (typeof src.name === 'string' ? folderByName.get(src.name.trim()) : undefined));

  await plan('ddays', src => {
    const title = text(src.title, LIMITS.title, 1);
    if (!title || !isDate(src.target_date)) return undefined;
    // 준비 계획 설정 안의 카테고리도 내 것으로 바꿔 넣음
    const p = src.plan && typeof src.plan === 'object' && !Array.isArray(src.plan) ? src.plan as Row : null;
    const plan = p && {
      categoryId: ref('categories', p.categoryId),
      subcategoryId: ref('subcategories', p.subcategoryId),
      restDays: Array.isArray(p.restDays) ? [...new Set(p.restDays.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))] : [],
      maxPerDay: typeof p.maxPerDay === 'number' && Number.isInteger(p.maxPerDay) && p.maxPerDay >= 1 && p.maxPerDay <= 100 ? p.maxPerDay : null,
    };
    return withTimes({ title, target_date: src.target_date, plan }, src, ['created_at']);
  });

  await plan('todos', async src => {
    const title = text(src.title, LIMITS.title, 1);
    if (!title) return undefined;
    return withTimes({
      title,
      completed: bool(src.completed),
      category_id: ref('categories', src.category_id),
      subcategory_id: ref('subcategories', src.subcategory_id),
      date: optDate(src.date),
      due_date: optDate(src.due_date),
      is_dday: bool(src.is_dday),
      start_time: optTime(src.start_time),
      end_time: optTime(src.end_time),
      notes: optText(src.notes, LIMITS.longText),
      sort_order: int(src.sort_order),
      series_id: await optSeries(src.series_id),
      skipped: bool(src.skipped),
      remind_minutes: optMinutes(src.remind_minutes, 10080),
      time_zone: optText(src.time_zone, 64),
      dday_id: ref('ddays', src.dday_id),
    }, src, ['created_at', 'updated_at']);
  });

  await plan('schedules', async src => {
    const title = text(src.title, LIMITS.title, 1);
    if (!title || !isDate(src.date)) return undefined;
    const endDate = optDate(src.end_date);
    return withTimes({
      title,
      date: src.date,
      start_time: optTime(src.start_time),
      end_time: optTime(src.end_time),
      end_date: endDate && endDate > src.date ? endDate : null,
      notes: optText(src.notes, LIMITS.longText),
      series_id: await optSeries(src.series_id),
      completed: bool(src.completed),
      remind_minutes: optMinutes(src.remind_minutes, 10080),
      time_zone: optText(src.time_zone, 64),
    }, src, ['created_at']);
  });

  await plan('notes', src => {
    const title = text(src.title, LIMITS.title);
    const content = text(src.content, LIMITS.noteContent);
    if (title === undefined || content === undefined || (!title && !content)) return undefined;
    return withTimes({ title, content, folder_id: ref('note_folders', src.folder_id), pinned: bool(src.pinned) }, src, ['created_at', 'updated_at']);
  });

  await plan('monthly_goals', src => {
    const title = text(src.title, LIMITS.title, 1);
    if (!title || typeof src.month !== 'string' || !MONTH.test(src.month)) return undefined;
    return withTimes({ month: src.month, title, completed: bool(src.completed), sort_order: int(src.sort_order) }, src, ['created_at']);
  });

  await plan('timeblocks', async src => {
    const title = text(src.title, LIMITS.title);
    const startAt = timestamp(src.start_at);
    const endAt = timestamp(src.end_at);
    if (title === undefined || !startAt || !endAt || endAt <= startAt) return undefined;
    return withTimes({
      todo_id: ref('todos', src.todo_id),
      title,
      color: optText(src.color, 32),
      start_at: startAt,
      end_at: endAt,
      completed: bool(src.completed),
      remind_minutes: optMinutes(src.remind_minutes, 120),
      notified_at: null, // 앞으로 올 블록은 알림을 다시 받을 수 있게
      series_id: await optSeries(src.series_id),
    }, src, ['created_at']);
  });

  return {
    exportedAt: timestamp(file.exportedAt) ?? null,
    fromOtherAccount,
    rows,
    counts,
    totalToAdd: IMPORT_TABLES.reduce((n, t) => n + rows[t].length, 0),
  };
}
