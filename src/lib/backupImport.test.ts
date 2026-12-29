import { describe, it, expect } from 'vitest';
import { buildImportPlan, deriveImportId, BackupError, BACKUP_FORMAT, type CurrentData } from './backupImport';

const ME = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const empty: CurrentData = { categories: [], subcategories: [], noteFolders: [], ddays: [], todos: [], schedules: [], notes: [], monthlyGoals: [], timeblocks: [] };

function backup(owner: string, extra: Record<string, unknown> = {}) {
  return JSON.stringify({
    exportedAt: '2026-12-01T00:00:00.000Z',
    format: BACKUP_FORMAT,
    categories: [
      { id: id(1), user_id: owner, name: '공부', color: '#123456', description: null, is_default: true, sort_order: 0, created_at: '2026-01-01T00:00:00Z' },
      { id: id(2), user_id: owner, name: '운동', color: '#abcdef', description: '설명', is_default: false, sort_order: 1, created_at: '2026-01-01T00:00:00Z' },
    ],
    subcategories: [{ id: id(11), user_id: owner, category_id: id(1), name: '영어', notes: null, sort_order: 0, created_at: '2026-01-01T00:00:00Z' }],
    noteFolders: [{ id: id(21), user_id: owner, name: '회의', sort_order: 0, created_at: '2026-01-01T00:00:00Z' }],
    ddays: [{ id: id(31), user_id: owner, title: '시험', target_date: '2027-03-01', created_at: '2026-01-01T00:00:00Z', plan: { categoryId: id(1), subcategoryId: id(11), restDays: [0, 6, 9], maxPerDay: 3 } }],
    todos: [
      { id: id(41), user_id: owner, title: '단어 외우기', completed: true, category_id: id(1), subcategory_id: id(11), date: '2026-12-02', due_date: null, is_dday: false, start_time: '09:00', end_time: '25:99', notes: '메모', sort_order: 3, series_id: id(91), skipped: false, remind_minutes: 10, time_zone: 'Asia/Seoul', dday_id: id(31), created_at: '2026-11-01T00:00:00Z', updated_at: '2026-11-02T00:00:00Z', remind_at: '2026-12-02T00:00:00Z', notified_at: '2026-12-02T00:00:00Z' },
      { id: id(42), user_id: owner, title: '반복 2', completed: false, category_id: id(999), subcategory_id: null, date: 'not-a-date', series_id: id(91), sort_order: 4 },
    ],
    schedules: [{ id: id(51), user_id: owner, title: '회의', date: '2026-12-03', start_time: '10:00', end_time: '11:00', end_date: '2026-12-01', notes: null, series_id: null, completed: false, remind_minutes: null, time_zone: null, created_at: '2026-11-01T00:00:00Z' }],
    notes: [{ id: id(61), user_id: owner, title: '메모', content: '내용', folder_id: id(21), pinned: true, created_at: '2026-11-01T00:00:00Z', updated_at: '2026-11-02T00:00:00Z' }],
    monthlyGoals: [{ id: id(71), user_id: owner, month: '2026-12', title: '목표', completed: false, sort_order: 0, created_at: '2026-11-01T00:00:00Z' }],
    timeblocks: [{ id: id(81), user_id: owner, todo_id: id(41), title: '집중', color: null, start_at: '2026-12-02T00:00:00Z', end_at: '2026-12-02T01:00:00Z', completed: false, remind_minutes: 5, notified_at: '2026-12-01T23:55:00Z', created_at: '2026-11-01T00:00:00Z', series_id: null }],
    settings: { user_id: owner, theme: 'dark' },
    ...extra,
  });
}

describe('buildImportPlan', () => {
  it('같은 계정의 백업은 원래 id 그대로, 지금 없는 항목을 모두 넣음', async () => {
    const plan = await buildImportPlan(backup(ME), ME, empty);
    expect(plan.fromOtherAccount).toBe(false);
    expect(plan.totalToAdd).toBe(11);
    expect(plan.rows.todos[0]).toMatchObject({ id: id(41), user_id: ME, category_id: id(1), subcategory_id: id(11), dday_id: id(31), series_id: id(91), start_time: '09:00', end_time: null });
    expect(plan.rows.timeblocks[0]).toMatchObject({ todo_id: id(41), notified_at: null, remind_minutes: 5 });
    expect(plan.rows.notes[0]).toMatchObject({ folder_id: id(21), pinned: true });
    expect(plan.exportedAt).toBe('2026-12-01T00:00:00.000Z');
  });

  it('서버가 정하는 칸과 모르는 칸은 넣지 않고, 없는 연결과 이상한 값은 비움', async () => {
    const plan = await buildImportPlan(backup(ME), ME, empty);
    expect(plan.rows.todos[0]).not.toHaveProperty('remind_at');
    expect(plan.rows.todos[0]).not.toHaveProperty('notified_at');
    // 파일에 없는 카테고리를 가리키던 할 일은 분류 없이, 이상한 날짜는 날짜 없이
    expect(plan.rows.todos[1]).toMatchObject({ category_id: null, date: null, completed: false });
    // 끝 날짜가 시작보다 앞이면 하루짜리로
    expect(plan.rows.schedules[0].end_date).toBeNull();
    // 준비 계획의 쉬는 요일은 0~6 만
    expect(plan.rows.ddays[0].plan).toEqual({ categoryId: id(1), subcategoryId: id(11), restDays: [0, 6], maxPerDay: 3 });
    // "기본" 표시는 옮기지 않음
    expect(plan.rows.categories.every(c => c.is_default === false)).toBe(true);
  });

  it('보관한 카테고리는 보관한 채로 가져오고, 보관 기록이 없는 파일은 그 칸을 보내지 않음', async () => {
    const file = JSON.parse(backup(ME));
    file.categories[1].archived_at = '2026-12-20T03:00:00Z';
    const plan = await buildImportPlan(JSON.stringify(file), ME, empty);
    expect(plan.rows.categories.find(c => c.name === '운동')).toMatchObject({ archived_at: '2026-12-20T03:00:00.000Z' });
    // 029를 실행하기 전 DB에도 넣을 수 있게, 쓰는 중인 카테고리에는 archived_at 칸 자체가 없음
    expect(plan.rows.categories.find(c => c.name === '공부')).not.toHaveProperty('archived_at');
  });

  it('보관한 하위카테고리도 보관한 채로 가져오고, 보관 기록이 없으면 그 칸을 보내지 않음 (030)', async () => {
    const file = JSON.parse(backup(ME));
    const plain = await buildImportPlan(JSON.stringify(file), ME, empty);
    expect(plain.rows.subcategories[0]).not.toHaveProperty('archived_at');
    file.subcategories[0].archived_at = '2026-12-28T03:00:00Z';
    const plan = await buildImportPlan(JSON.stringify(file), ME, empty);
    expect(plan.rows.subcategories[0]).toMatchObject({ name: '영어', archived_at: '2026-12-28T03:00:00.000Z' });
  });

  it('이미 있는 항목은 그대로 두고 없는 것만 넣음 (두 번 가져와도 늘지 않음)', async () => {
    const first = await buildImportPlan(backup(ME), ME, empty);
    const current: CurrentData = {
      categories: first.rows.categories as CurrentData['categories'],
      subcategories: first.rows.subcategories as CurrentData['subcategories'],
      noteFolders: first.rows.note_folders as CurrentData['noteFolders'],
      ddays: first.rows.ddays as CurrentData['ddays'],
      todos: [{ id: id(41) }], // 두 번째 할 일은 그사이 지웠다고 치면
      schedules: first.rows.schedules as CurrentData['schedules'],
      notes: first.rows.notes as CurrentData['notes'],
      monthlyGoals: first.rows.monthly_goals as CurrentData['monthlyGoals'],
      timeblocks: first.rows.timeblocks as CurrentData['timeblocks'],
    };
    const again = await buildImportPlan(backup(ME), ME, current);
    expect(again.totalToAdd).toBe(1);
    expect(again.rows.todos.map(t => t.id)).toEqual([id(42)]);
    expect(again.counts.todos).toEqual({ inFile: 2, add: 1, existing: 1, invalid: 0 });
  });

  it('다른 계정의 백업은 새 id 로 넣고, 연결과 반복 묶음이 그대로 이어지며, 다시 가져와도 같은 id', async () => {
    const plan = await buildImportPlan(backup(OTHER), ME, empty);
    expect(plan.fromOtherAccount).toBe(true);
    const cat = await deriveImportId(ME, id(1));
    const todo = await deriveImportId(ME, id(41));
    expect(cat).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(cat).not.toBe(id(1));
    expect(plan.rows.categories[0]).toMatchObject({ id: cat, user_id: ME });
    expect(plan.rows.todos[0]).toMatchObject({ id: todo, category_id: cat, subcategory_id: await deriveImportId(ME, id(11)), dday_id: await deriveImportId(ME, id(31)) });
    expect(plan.rows.todos[0].series_id).toBe(plan.rows.todos[1].series_id);
    expect(plan.rows.todos[0].series_id).not.toBe(id(91));
    expect(plan.rows.timeblocks[0].todo_id).toBe(todo);
    expect((await buildImportPlan(backup(OTHER), ME, empty)).rows.todos[0].id).toBe(todo);
    // 계정이 다르면 id 도 달라서 서로 부딪히지 않음
    expect(await deriveImportId(OTHER, id(1))).not.toBe(cat);
  });

  it('이름이 같은 카테고리, 하위카테고리, 폴더는 새로 만들지 않고 있는 것에 연결', async () => {
    const current: CurrentData = {
      ...empty,
      categories: [{ id: id(501), name: '공부 ', sort_order: 4 }],
      subcategories: [{ id: id(511), category_id: id(501), name: '영어' }],
      noteFolders: [{ id: id(521), name: '회의', sort_order: 0 }],
    };
    const plan = await buildImportPlan(backup(OTHER), ME, current);
    expect(plan.rows.categories.map(c => c.name)).toEqual(['운동']);
    expect(plan.rows.categories[0].sort_order).toBe(5); // 지금 목록 뒤에
    expect(plan.rows.subcategories).toEqual([]);
    expect(plan.rows.note_folders).toEqual([]);
    expect(plan.counts.categories).toEqual({ inFile: 2, add: 1, existing: 1, invalid: 0 });
    expect(plan.rows.todos[0]).toMatchObject({ category_id: id(501), subcategory_id: id(511) });
    expect(plan.rows.notes[0].folder_id).toBe(id(521));
    expect(plan.rows.ddays[0].plan).toMatchObject({ categoryId: id(501), subcategoryId: id(511) });
  });

  it('형식이 맞지 않는 줄은 건너뛰고 셈', async () => {
    const plan = await buildImportPlan(backup(ME, {
      todos: [
        { id: 'nope', user_id: ME, title: '아이디 없음' },
        { id: id(43), user_id: ME, title: '' },
        { id: id(44), user_id: ME, title: 'x'.repeat(501) },
        { id: id(45), user_id: ME, title: '정상' },
        { id: id(45), user_id: ME, title: '같은 id 두 번' },
        'not a row', null,
      ],
      subcategories: [{ id: id(12), user_id: ME, category_id: id(999), name: '카테고리 없음' }],
      timeblocks: [{ id: id(82), user_id: ME, title: '거꾸로', start_at: '2026-12-02T02:00:00Z', end_at: '2026-12-02T01:00:00Z' }],
      monthlyGoals: [{ id: id(72), user_id: ME, month: '2026-13', title: '없는 달' }],
    }), ME, empty);
    expect(plan.rows.todos.map(t => t.title)).toEqual(['정상']);
    expect(plan.counts.todos).toEqual({ inFile: 5, add: 1, existing: 0, invalid: 4 });
    expect(plan.counts.subcategories.invalid).toBe(1);
    expect(plan.counts.timeblocks.invalid).toBe(1);
    expect(plan.counts.monthly_goals.invalid).toBe(1);
  });

  it('모아 백업이 아닌 파일은 이유를 알려줌', async () => {
    const code = (raw: string) => buildImportPlan(raw, ME, empty).then(() => 'ok', (e: BackupError) => e.code);
    expect(await code('{oops')).toBe('not-json');
    expect(await code('[]')).toBe('wrong-format');
    expect(await code(JSON.stringify({ format: 'something-else', todos: [] }))).toBe('wrong-format');
    expect(await code(JSON.stringify({ format: BACKUP_FORMAT }))).toBe('ok'); // 빈 백업
  });

  it('달력에 없는 날짜는 받지 않음 (꼭 있어야 하는 날짜면 그 줄을 건너뛰고, 없어도 되는 날짜면 비움)', async () => {
    const plan = await buildImportPlan(JSON.stringify({
      format: BACKUP_FORMAT,
      ddays: [
        { id: id(31), user_id: ME, title: '없는 날', target_date: '2026-02-31' },
        { id: id(32), user_id: ME, title: '윤년 아님', target_date: '2027-02-29' },
        { id: id(33), user_id: ME, title: '윤년', target_date: '2028-02-29' },
        { id: id(34), user_id: ME, title: '0년', target_date: '0000-01-01' },
      ],
      todos: [{ id: id(41), user_id: ME, title: '날짜가 틀린 할 일', date: '2026-04-31', due_date: '2026-06-31', sort_order: 0 }],
    }), ME, empty);
    expect(plan.rows.ddays.map(r => r.title)).toEqual(['윤년']);
    expect(plan.counts.ddays.invalid).toBe(3);
    expect(plan.rows.todos[0]).toMatchObject({ id: id(41), date: null, due_date: null });
  });
});
