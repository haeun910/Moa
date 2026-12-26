// 로그인 서버(Supabase Auth)가 돌려주는 영어 오류 문장을 사용자에게 보여 줄 한국어 안내로 바꿈.
// 모르는 오류는 영어 문장을 그대로 보여 주지 않고 상황에 맞는 기본 안내로 대신함.
export type AuthAction = 'signup' | 'reset' | 'password';

// 현재 비밀번호 확인이 틀렸을 때 AuthContext가 돌려주는 표시 (서버 문장이 아님)
export const WRONG_CURRENT_PASSWORD = 'moa:wrong-current-password';

const FALLBACK: Record<AuthAction, string> = {
  signup: '가입하지 못했습니다. 잠시 후 다시 시도해 주세요.',
  reset: '메일을 보내지 못했습니다. 이메일 주소를 확인하고 잠시 후 다시 시도해 주세요.',
  password: '비밀번호를 바꾸지 못했습니다. 잠시 후 다시 시도해 주세요.',
};

export function authErrorMessage(raw: string, action: AuthAction): string {
  const text = raw.toLowerCase();
  if (raw === WRONG_CURRENT_PASSWORD) return '현재 비밀번호가 맞지 않습니다.';
  if (/failed to fetch|networkerror|load failed|network request failed/.test(text)) return '인터넷 연결을 확인하고 다시 시도해 주세요.';
  const wait = /after (\d+) seconds?/.exec(text);
  if (wait) return `요청이 너무 잦습니다. ${wait[1]}초 뒤에 다시 시도해 주세요.`;
  if (/rate limit|too many requests|over_email_send_rate_limit|over_request_rate_limit/.test(text)) return '요청이 너무 잦습니다. 잠시 후 다시 시도해 주세요.';
  if (/already registered|already been registered|user_already_exists|email_exists/.test(text)) return '이미 가입된 이메일입니다. 로그인하거나 비밀번호 재설정을 이용해 주세요.';
  if (/should be different from the old password|same_password/.test(text)) return '지금 쓰는 비밀번호와 다른 비밀번호를 입력해 주세요.';
  const min = /at least (\d+) characters/.exec(text);
  if (min) return `비밀번호는 ${min[1]}자 이상이어야 합니다.`;
  if (/weak|pwned|easy to guess|known to be/.test(text)) return '너무 흔하거나 유출된 적이 있는 비밀번호입니다. 다른 비밀번호를 사용해 주세요.';
  if (/reauthentication|reauth/.test(text)) return '보안을 위해 로그아웃한 뒤 다시 로그인하고 바꿔 주세요.';
  if (/session.*(missing|not found|expired)|jwt expired|refresh token/.test(text)) return '로그인이 만료되었습니다. 다시 로그인한 뒤 시도해 주세요.';
  if (/invalid format|email address.*invalid|unable to validate email|email_address_invalid/.test(text)) return '이메일 주소 형식이 올바르지 않습니다.';
  if (/not confirmed/.test(text)) return '이메일 확인이 아직 끝나지 않았습니다. 받은 메일의 링크를 먼저 눌러 주세요.';
  if (/signups? not allowed|signup.*disabled/.test(text)) return '지금은 새로 가입할 수 없습니다.';
  if (/error sending/.test(text)) return '메일을 보내지 못했습니다. 잠시 후 다시 시도해 주세요.';
  return FALLBACK[action];
}
