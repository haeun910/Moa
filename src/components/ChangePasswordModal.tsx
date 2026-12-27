import { useState } from 'react';
import { X, Lock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useEscapeKey } from '../hooks/useEscapeKey';
import { authErrorMessage } from '../lib/authErrors';

// recovery: 비밀번호 재설정 메일 링크로 들어온 경우 (새 비밀번호를 정해야 함)
export default function ChangePasswordModal({ onClose, recovery = false }: { onClose: () => void; recovery?: boolean }) {
  const { updatePassword, resetPassword, needsPassword, user } = useAuth();
  // 체험에서 이메일로 전환해 아직 비밀번호가 없는 계정: 현재 비밀번호를 묻지 않고 처음 정함
  // (정하고 나면 표시가 꺼지므로 창을 연 순간의 값을 씀)
  const [first] = useState(needsPassword && !recovery);
  const noCurrent = recovery || first;
  const [mail, setMail] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);
  useEscapeKey(onClose, !loading);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!noCurrent && !current) { setError('현재 비밀번호를 입력해 주세요.'); return; }
    if (password.length < 8) { setError('비밀번호는 8자 이상이어야 합니다.'); return; }
    if (password !== confirm) { setError('비밀번호가 서로 일치하지 않습니다.'); return; }

    setLoading(true);
    try {
      const { error } = await updatePassword(password, noCurrent ? undefined : current);
      if (error) setError(authErrorMessage(error, 'password'));
      else setDone(true);
    } finally {
      setLoading(false);
    }
  }

  // 현재 비밀번호가 없거나(이 표시가 생기기 전에 이메일로 전환한 계정) 잊은 경우: 메일로 본인 확인 후 새로 정함
  async function sendResetMail() {
    const email = user?.email;
    if (!email || mail !== 'idle') return;
    setError('');
    setMail('sending');
    const { error } = await resetPassword(email);
    if (error) {
      setMail('idle');
      setError(authErrorMessage(error, 'reset'));
      return;
    }
    setMail('sent');
  }

  function handleBackdrop(e: React.MouseEvent<HTMLDivElement>) {
    if (e.target === e.currentTarget) onClose();
  }

  const heading = recovery ? '새 비밀번호 설정' : first ? '비밀번호 정하기' : '비밀번호 변경';

  return (
    <div
      className="modal-overlay"
      onClick={handleBackdrop}
    >
      <div role="dialog" aria-modal="true" aria-label={heading} className="modal-panel max-w-sm">
        <div className="flex items-center justify-between px-6 pt-5 pb-3 border-b border-gray-100 dark:border-gray-800">
          <h2 className="text-base font-semibold text-gray-900 dark:text-white">{heading}</h2>
          <button onClick={onClose} aria-label="닫기"
            className="w-8 h-8 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center text-gray-500 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors">
            <X size={16} />
          </button>
        </div>

        <div className="px-6 py-5">
          {done ? (
            <div className="text-center py-4">
              <p className="text-sm font-semibold text-gray-800 dark:text-gray-200 mb-1">{first ? '비밀번호를 정했어요' : '비밀번호가 변경되었습니다'}</p>
              <p className="text-xs text-gray-500 dark:text-gray-400 mb-4">{first ? '다음부터 이메일과 이 비밀번호로 로그인할 수 있어요.' : '다음 로그인부터 새 비밀번호를 사용해주세요.'}</p>
              <button onClick={onClose}
                className="w-full py-2.5 rounded-lg bg-leaf-600 hover:bg-leaf-700 text-white text-sm font-semibold transition-colors">
                확인
              </button>
            </div>
          ) : mail === 'sent' ? (
            <div className="text-center py-4">
              <p className="text-sm font-semibold text-gray-800 dark:text-gray-200 mb-1">재설정 메일을 보냈어요</p>
              <p className="text-xs text-gray-500 dark:text-gray-400 mb-4 leading-relaxed">
                <b className="text-gray-700 dark:text-gray-300">{user?.email}</b> 메일함에서 링크를 누르면 새 비밀번호를 정할 수 있어요.
              </p>
              <button onClick={onClose}
                className="w-full py-2.5 rounded-lg bg-leaf-600 hover:bg-leaf-700 text-white text-sm font-semibold transition-colors">
                확인
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3">
              {first && (
                <p className="text-sm text-gray-500 dark:text-gray-400 leading-relaxed">
                  아직 비밀번호가 없는 계정이에요. 다음부터 이메일과 함께 로그인할 때 쓸 비밀번호를 정해 주세요.
                </p>
              )}
              {recovery && (
                <p className="text-sm text-gray-500 dark:text-gray-400 leading-relaxed">
                  비밀번호 재설정 링크로 들어오셨어요. 앞으로 로그인할 때 쓸 새 비밀번호를 정해주세요.
                </p>
              )}
              {!noCurrent && (
              <div>
                  <label htmlFor="pw-current" className="block text-13px font-medium text-gray-700 dark:text-gray-300 mb-1.5">현재 비밀번호</label>
                  <div className="relative">
                    <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-500 dark:text-gray-400" />
                    <input
                      id="pw-current"
                      type="password"
                      autoComplete="current-password"
                      autoFocus
                      value={current}
                      onChange={e => setCurrent(e.target.value)}
                      placeholder="지금 쓰는 비밀번호"
                      className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-white dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 shadow-sm text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-leaf-500/25 focus:border-leaf-500 text-sm transition-all"
                    />
                  </div>
                </div>
              )}
              <div>
                <label htmlFor="pw-new" className="block text-13px font-medium text-gray-700 dark:text-gray-300 mb-1.5">새 비밀번호</label>
                <div className="relative">
                  <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-500 dark:text-gray-400" />
                  <input
                    id="pw-new"
                    type="password"
                    autoComplete="new-password"
                    autoFocus={noCurrent}
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="8자 이상"
                    className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-white dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 shadow-sm text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-leaf-500/25 focus:border-leaf-500 text-sm transition-all"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="pw-confirm" className="block text-13px font-medium text-gray-700 dark:text-gray-300 mb-1.5">새 비밀번호 확인</label>
                <div className="relative">
                  <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-500 dark:text-gray-400" />
                  <input
                    id="pw-confirm"
                    type="password"
                    autoComplete="new-password"
                    value={confirm}
                    onChange={e => setConfirm(e.target.value)}
                    placeholder="다시 입력"
                    className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-white dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 shadow-sm text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-leaf-500/25 focus:border-leaf-500 text-sm transition-all"
                  />
                </div>
              </div>

              {error && (
                <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800/50 rounded-xl px-3.5 py-2.5">
                  <p className="text-xs text-red-600 dark:text-red-400 font-medium">{error}</p>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 rounded-lg bg-leaf-600 hover:bg-leaf-700 disabled:opacity-50 text-white text-sm font-semibold transition-colors mt-1"
              >
                {loading ? (first ? '정하는 중...' : '변경 중...') : first ? '비밀번호 정하기' : '비밀번호 변경'}
              </button>
              {!noCurrent && user?.email && (
                <button type="button" onClick={() => void sendResetMail()} disabled={mail !== 'idle' || loading}
                  className="w-full text-center text-12.5px text-gray-500 dark:text-gray-400 underline underline-offset-2 hover:text-gray-700 dark:hover:text-gray-200 disabled:opacity-60 py-1">
                  {mail === 'sending' ? '메일을 보내는 중...' : '현재 비밀번호가 없거나 기억나지 않나요? 재설정 메일 받기'}
                </button>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
