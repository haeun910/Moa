import { describe, expect, it } from 'vitest';
import type { Category, Subcategory, Todo } from '../types';
import { archivedCategoryIds, archivedSubcategoryIds, categoryChoices, categoryTodoCounts, sortArchived, subcategoryChoices, subcategoryTodoCounts, withoutArchivedTodos } from './categoryArchive';

const cat = (id: string, archivedAt: string | null = null): Category => ({ id, name: id, color: '#000', archivedAt });
const todo = (id: string, categoryId: string | null, extra: Partial<Todo> = {}): Todo => ({
  id, title: id, completed: false, categoryId, subcategoryId: null, date: null, dueDate: null, isDday: false,
  startTime: null, endTime: null, notes: '', createdAt: '2026-12-01T00:00:00Z', ...extra,
} as Todo);

describe('categoryArchive', () => {
  const cats = [cat('공부'), cat('토익', '2026-12-20T00:00:00Z'), cat('운동'), cat('논문', '2026-12-24T00:00:00Z')];

  it('보관한 카테고리의 할 일만 빼고, 분류 없는 할 일은 남김', () => {
    const ids = archivedCategoryIds(cats);
    const list = [todo('a', '공부'), todo('b', '토익'), todo('c', null), todo('d', '논문'), todo('e', '지워진-카테고리')];
    expect(withoutArchivedTodos(list, ids).map(t => t.id)).toEqual(['a', 'c', 'e']);
  });

  it('보관한 것이 없으면 같은 배열을 그대로 돌려줌 (화면이 쓸데없이 다시 그려지지 않게)', () => {
    const list = [todo('a', '공부')];
    expect(withoutArchivedTodos(list, new Set())).toBe(list);
  });

  it('고르는 칸: 쓰는 중인 것 + 지금 골라져 있는 보관한 카테고리', () => {
    expect(categoryChoices(cats).map(c => c.id)).toEqual(['공부', '운동']);
    expect(categoryChoices(cats, '토익').map(c => c.id)).toEqual(['공부', '토익', '운동']);
    expect(categoryChoices(cats, '공부').map(c => c.id)).toEqual(['공부', '운동']);
  });

  it('보관함은 최근에 보관한 것부터', () => {
    expect(sortArchived(cats).map(c => c.id)).toEqual(['논문', '토익']);
  });

  it('끝내지 않은 할 일 = 완료도 안 하기도 아닌 것', () => {
    const list = [todo('a', '토익'), todo('b', '토익', { completed: true }), todo('c', '토익', { skipped: true }), todo('d', '공부')];
    expect(categoryTodoCounts(list, '토익')).toEqual({ total: 3, unfinished: 1 });
  });

  describe('하위카테고리 보관 (030)', () => {
    const sub = (id: string, categoryId: string, archivedAt: string | null = null): Subcategory => ({ id, categoryId, name: id, archivedAt });
    const subs = [sub('1학기', '공부', '2026-12-28T00:00:00Z'), sub('2학기', '공부'), sub('헬스', '운동'), sub('옛과제', '공부', '2026-12-01T00:00:00Z')];

    it('보관한 하위카테고리의 할 일을 빼고, 같은 카테고리의 다른 할 일은 남김', () => {
      const list = [todo('a', '공부', { subcategoryId: '1학기' }), todo('b', '공부', { subcategoryId: '2학기' }), todo('c', '공부'), todo('d', '토익', { subcategoryId: '2학기' })];
      expect(withoutArchivedTodos(list, new Set(), archivedSubcategoryIds(subs)).map(t => t.id)).toEqual(['b', 'c', 'd']);
      expect(withoutArchivedTodos(list, archivedCategoryIds(cats), archivedSubcategoryIds(subs)).map(t => t.id)).toEqual(['b', 'c']);
    });

    it('카테고리만 보관했을 때는 예전과 똑같이 동작', () => {
      const list = [todo('a', '공부', { subcategoryId: '2학기' }), todo('b', '토익')];
      expect(withoutArchivedTodos(list, archivedCategoryIds(cats)).map(t => t.id)).toEqual(['a']);
    });

    it('고르는 칸: 그 카테고리의 쓰는 중인 것 + 지금 골라져 있는 보관한 것', () => {
      expect(subcategoryChoices(subs, '공부').map(s => s.id)).toEqual(['2학기']);
      expect(subcategoryChoices(subs, '공부', '1학기').map(s => s.id)).toEqual(['1학기', '2학기']);
      expect(subcategoryChoices(subs, null).map(s => s.id)).toEqual([]);
    });

    it('보관함 순서와 개수', () => {
      expect(sortArchived(subs).map(s => s.id)).toEqual(['1학기', '옛과제']);
      const list = [todo('a', '공부', { subcategoryId: '1학기' }), todo('b', '공부', { subcategoryId: '1학기', completed: true }), todo('c', '공부')];
      expect(subcategoryTodoCounts(list, '1학기')).toEqual({ total: 2, unfinished: 1 });
    });
  });
});
