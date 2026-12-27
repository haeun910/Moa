import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { User, Session } from '@supabase/supabase-js';
import { createClient } from '@supabase/supabase-js';
import { supabase, supabaseUrl, supabaseAnonKey, forgetStoredSession } from '../lib/supabase';
import { deleteGuestAccount } from '../lib/db';
import { reportError } from '../lib/monitoring';
import { setMonitoringUser } from '../lib/monitoring';
import { clearOfflineData } from '../lib/offlineData';
import { disablePush } from '../lib/push';
import { WRONG_CURRENT_PASSWORD } from '../lib/authErrors';

interface AuthContextType {
  user: User | null;
  session: Session | null;
  loading: boolean;
  signUp: (email: string, password: string, displayName?: string) => Promise<{ error: string | null }>;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signInWithGoogle: () => Promise<{ error: string | null }>;
  // 로그인 없이 체험: Supabase 익명 계정 (이 기기에만 연결, 나중에 이메일·구글로 정식 계정 전환)
  isGuest: boolean;
  signInAsGuest: () => Promise<{ error: string | null }>;
  upgradeWithEmail: (email: string) => Promise<{ error: string | null }>;
  linkGoogle: () => Promise<{ error: string | null }>;
  // 체험 중에 이미 있는 계정으로 로그인 (체험 데이터는 옮기지 않고 지움)
  loginFromGuest: (email: string, password: string) => Promise<{ error: string | null }>;
  googleLoginFromGuest: () => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<{ error: string | null }>;
  updatePassword: (newPassword: string, currentPassword?: string) => Promise<{ error: string | null }>;
  // 비밀번호 재설정 메일의 링크로 들어온 상태 (새 비밀번호를 정하는 창을 띄워야 함)
  passwordRecovery: boolean;
  endPasswordRecovery: () => void;
  // 체험에서 이메일로 전환한 뒤 아직 비밀번호를 정하지 않은 계정
  needsPassword: boolean;
}

// 체험 중 구글 로그인을 시작할 때 남겨 두는 체험 계정 정보 (로그인이 끝난 뒤 그 계정을 지우는 데 씀)
const GUEST_LEFTOVER_KEY = 'moa-guest-leftover';
// 계정 정보(user_metadata)에 남기는 표시: 이메일로 전환했고 아직 비밀번호를 정하지 않음
const NEEDS_PASSWORD = 'needs_password';
interface GuestLeftover { guestId: string; accessToken: string; refreshToken: string }

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [passwordRecovery, setPasswordRecovery] = useState(false);
  const needsPassword = !!user && !user.is_anonymous && user.user_metadata?.[NEEDS_PASSWORD] === true;

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setUser(session?.user ?? null);
      setLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      setSession(session);
      setUser(session?.user ?? null);
      // 재설정 메일 링크로 들어오면 로그인은 된 상태가 되므로, 새 비밀번호부터 정하게 함
      if (event === 'PASSWORD_RECOVERY') setPasswordRecovery(true);
      if (event === 'SIGNED_OUT') setPasswordRecovery(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  // 오류 기록에 어느 계정에서 났는지(UUID만) 붙임
  useEffect(() => { setMonitoringUser(user?.id ?? null); }, [user?.id]);

  async function signUp(email: string, password: string, displayName?: string) {
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { display_name: displayName ?? email.split('@')[0] } },
    });
    return { error: error?.message ?? null };
  }

  async function signIn(email: string, password: string) {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return { error: error?.message ?? null };
  }

  async function signInWithGoogle() {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
    return { error: error?.message ?? null };
  }

  async function signInAsGuest() {
    const { error } = await supabase.auth.signInAnonymously({ options: { data: { display_name: '게스트' } } });
    return { error: error?.message ?? null };
  }

  // 게스트 → 이메일 계정: 이메일 확인 메일의 링크를 누르면 같은 계정(데이터 그대로)이 정식 계정이 됨
  // 이메일로 전환한 계정은 아직 비밀번호가 없으므로 표시해 둠 (설정에서 현재 비밀번호 없이 처음 정할 수 있게)
  async function upgradeWithEmail(email: string) {
    const { error } = await supabase.auth.updateUser({ email, data: { [NEEDS_PASSWORD]: true } }, { emailRedirectTo: window.location.origin });
    return { error: error?.message ?? null };
  }

  // 게스트 → 구글 계정: 지금 계정에 구글을 연결 (Supabase에서 Manual Linking을 켜 둬야 함)
  async function linkGoogle() {
    const { error } = await supabase.auth.linkIdentity({ provider: 'google', options: { redirectTo: window.location.origin } });
    return { error: error?.message ?? null };
  }

  // 체험 계정을 지움 (실패해도 로그인은 계속: 남은 체험 데이터는 본인만 볼 수 있고 다시 들어올 방법이 없을 뿐).
  // 서버 함수가 "지금 로그인한 계정이 이 체험 계정일 때만" 지우므로, 그 사이 회원 계정으로 바뀌었으면 아무것도 안 지움.
  // 함수가 아직 없는 DB(024 전)면 지우지 않고 넘어감 (회원 계정을 지울 위험이 있는 예전 방식은 쓰지 않음)
  async function dropGuest(guestId: string) {
    try { await deleteGuestAccount(guestId); } catch (e) { reportError(e, 'delete guest before login'); }
    await clearOfflineData(guestId);
  }

  // 체험 → 회원 계정 전환은 한 번에 하나만 (창을 닫았다 다시 열어 두 번 눌러도 겹치지 않게)
  const switchingRef = useRef(false);
  async function switchFromGuest<T extends { error: string | null }>(run: (guestId: string) => Promise<T>): Promise<T | { error: string }> {
    if (switchingRef.current) return { error: 'already switching' };
    const guestId = user?.is_anonymous ? user.id : null;
    if (!guestId) return { error: 'not a guest' };
    switchingRef.current = true;
    try { return await run(guestId); } finally { switchingRef.current = false; }
  }

  // 체험 중 → 이메일 계정으로 로그인. 비밀번호가 틀려도 체험 데이터가 지워지지 않도록,
  // 따로 만든 임시 연결로 먼저 로그인해 보고 성공했을 때만 체험 계정을 지우고 그 계정으로 바꿈
  function loginFromGuest(email: string, password: string) {
    return switchFromGuest(async guestId => {
      const probe = createClient(supabaseUrl, supabaseAnonKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'moa-guest-login-probe' } });
      const { data, error } = await probe.auth.signInWithPassword({ email, password });
      if (error || !data.session) return { error: error?.message ?? 'login failed' };
      await dropGuest(guestId);
      const { error: setError } = await supabase.auth.setSession({ access_token: data.session.access_token, refresh_token: data.session.refresh_token });
      return { error: setError?.message ?? null };
    });
  }

  // 체험 중 → 구글 계정으로 로그인. 구글 화면에서 취소하고 돌아와도 체험 내용이 남아 있도록
  // 체험 계정은 미리 지우지 않고, 구글 로그인이 끝난 뒤에 지움 (cleanUpLeftoverGuest)
  function googleLoginFromGuest() {
    return switchFromGuest(async guestId => {
      const { data } = await supabase.auth.getSession();
      if (data.session) {
        const leftover: GuestLeftover = { guestId, accessToken: data.session.access_token, refreshToken: data.session.refresh_token };
        try { localStorage.setItem(GUEST_LEFTOVER_KEY, JSON.stringify(leftover)); } catch { /* 못 적으면 체험 계정은 30일 뒤 자동 정리에 맡김 */ }
      }
      return signInWithGoogle();
    });
  }

  // 구글 로그인으로 회원 계정이 된 뒤: 남겨 둔 체험 계정을 지움. 취소하고 체험으로 돌아왔으면 그대로 이어 씀
  useEffect(() => {
    if (!user) return;
    let leftover: GuestLeftover | null = null;
    try { leftover = JSON.parse(localStorage.getItem(GUEST_LEFTOVER_KEY) ?? 'null') as GuestLeftover | null; } catch { leftover = null; }
    if (!leftover) return;
    try { localStorage.removeItem(GUEST_LEFTOVER_KEY); } catch { /* 다음에 다시 시도될 뿐 */ }
    if (user.is_anonymous || user.id === leftover.guestId || !leftover.guestId || !leftover.refreshToken) return;
    const { guestId, accessToken, refreshToken } = leftover;
    void (async () => {
      try {
        // 지금 로그인(회원 계정)은 건드리지 않도록 따로 만든 임시 연결로 체험 계정에 들어가 그 계정만 지움
        const probe = createClient(supabaseUrl, supabaseAnonKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'moa-guest-cleanup-probe' } });
        const { error } = await probe.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
        if (error) return;
        await probe.rpc('delete_guest_account', { p_guest_id: guestId });
        await probe.auth.signOut({ scope: 'local' }).catch(() => {});
      } catch (e) {
        reportError(e, 'delete guest after google login');
      } finally {
        await clearOfflineData(guestId);
      }
    })();
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function signOut() {
    const userId = user?.id;
    // 이 기기로 이전 계정의 알림이 계속 오지 않도록 로그아웃 전에 알림 구독을 정리 (오래 걸리면 기다리지 않음)
    // 기다리다 넘어간 뒤에는 이 기기의 구독을 끊지 않음 (그사이 다른 계정이 알림을 켰을 수 있음)
    let gaveUp = false;
    await Promise.race([
      disablePush(() => !gaveUp).catch(() => {}),
      new Promise<void>(resolve => setTimeout(() => { gaveUp = true; resolve(); }, 4000)),
    ]);
    // 이 기기만 로그아웃 (다른 기기에서 쓰던 로그인은 그대로 둠)
    const { error } = await supabase.auth.signOut({ scope: 'local' }).catch(e => ({ error: e as Error }));
    if (error) {
      // 인터넷이 끊겨 서버에 닿지 못해도 이 기기에서는 반드시 로그아웃되어야 함
      // (같이 쓰는 컴퓨터에서 로그아웃한 줄 알고 자리를 뜨는 일이 없게)
      forgetStoredSession();
      setSession(null);
      setUser(null);
      setPasswordRecovery(false);
    }
    // 같은 기기를 다른 사람이 쓸 수 있으므로, 이 기기에 남겨 둔 내용(오프라인용)도 지움
    if (userId) await clearOfflineData(userId);
  }

  async function resetPassword(email: string) {
    // 이 앱은 주소(경로)별 화면이 없는 한 페이지 앱이라, 예전의 /reset-password 경로는
    // 호스팅 설정에 따라 404가 나거나 새 비밀번호를 묻지 않고 그냥 로그인만 됐음.
    // 앱 첫 주소로 돌아오게 하고, PASSWORD_RECOVERY 이벤트로 새 비밀번호 창을 띄움
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin,
    });
    return { error: error?.message ?? null };
  }

  // 비밀번호 변경. 설정 화면에서 바꿀 때는 현재 비밀번호를 먼저 확인함
  // (잠깐 자리를 비운 사이 열려 있는 화면에서 남이 비밀번호를 바꿔 계정을 가져가는 일을 막음).
  // 재설정 메일 링크로 들어온 경우에는 현재 비밀번호를 모르므로 확인 없이 바꿈
  // 체험에서 이메일로 전환해 아직 비밀번호를 정한 적이 없는 계정도 현재 비밀번호가 없으므로 확인 없이 정함
  async function updatePassword(newPassword: string, currentPassword?: string) {
    if (currentPassword !== undefined && !needsPassword) {
      const email = user?.email;
      if (!email) return { error: WRONG_CURRENT_PASSWORD };
      // 지금 로그인은 건드리지 않도록 따로 만든 임시 연결로 확인하고, 확인용 로그인은 바로 끝냄
      const probe = createClient(supabaseUrl, supabaseAnonKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'moa-password-check-probe' } });
      const { data, error: checkError } = await probe.auth.signInWithPassword({ email, password: currentPassword });
      if (checkError || !data.session) {
        return { error: checkError && !/invalid|credentials/i.test(checkError.message) ? checkError.message : WRONG_CURRENT_PASSWORD };
      }
      await probe.auth.signOut({ scope: 'local' }).catch(() => {});
    }
    const { error } = await supabase.auth.updateUser(needsPassword ? { password: newPassword, data: { [NEEDS_PASSWORD]: null } } : { password: newPassword });
    return { error: error?.message ?? null };
  }

  return (
    <AuthContext.Provider value={{
      user, session, loading, signUp, signIn, signInWithGoogle, signOut, resetPassword, updatePassword,
      isGuest: user?.is_anonymous ?? false, signInAsGuest, upgradeWithEmail, linkGoogle, loginFromGuest, googleLoginFromGuest,
      passwordRecovery, endPasswordRecovery: () => setPasswordRecovery(false), needsPassword,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
