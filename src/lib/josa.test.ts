import { describe, expect, it } from 'vitest';
import { hasFinalConsonant, withObjectParticle, withTopicParticle } from './josa';

describe('josa', () => {
  it('받침에 맞는 조사', () => {
    expect(withObjectParticle('토익')).toBe('토익을');
    expect(withObjectParticle('영어')).toBe('영어를');
    expect(withTopicParticle('논문')).toBe('논문은');
    expect(withTopicParticle('공부')).toBe('공부는');
  });
  it('숫자와 영문', () => {
    expect(hasFinalConsonant('2026')).toBe(true); // 마지막 6 = 육
    expect(hasFinalConsonant('2025')).toBe(false); // 오
    expect(withObjectParticle('TOEIC')).toBe('TOEIC를');
    expect(withObjectParticle('토익(12월)')).toBe('토익(12월)을');
  });
});
