import { describe, expect, it } from 'vitest';
import { WRONG_CURRENT_PASSWORD, authErrorMessage } from './authErrors';

describe('authErrorMessage (로그인 서버 오류를 한국어 안내로)', () => {
  it('자주 나오는 오류를 한국어로 바꿈', () => {
    expect(authErrorMessage('User already registered', 'signup')).toContain('이미 가입된 이메일');
    expect(authErrorMessage('For security purposes, you can only request this after 42 seconds.', 'reset')).toContain('42초');
    expect(authErrorMessage('Email rate limit exceeded', 'reset')).toContain('너무 잦습니다');
    expect(authErrorMessage('New password should be different from the old password.', 'password')).toContain('다른 비밀번호');
    expect(authErrorMessage('Password should be at least 8 characters.', 'signup')).toBe('비밀번호는 8자 이상이어야 합니다.');
    expect(authErrorMessage('Unable to validate email address: invalid format', 'signup')).toContain('형식');
    expect(authErrorMessage('Failed to fetch', 'password')).toContain('인터넷 연결');
    expect(authErrorMessage(WRONG_CURRENT_PASSWORD, 'password')).toBe('현재 비밀번호가 맞지 않습니다.');
  });

  it('모르는 오류는 영어 문장을 그대로 보여 주지 않음', () => {
    for (const action of ['signup', 'reset', 'password'] as const) {
      const message = authErrorMessage('Some brand new server error', action);
      expect(message).not.toMatch(/[A-Za-z]{4,}/);
    }
  });
});
