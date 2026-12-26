import { useState } from 'react';
import { format } from 'date-fns';
import {
  ChevronRight, ChevronLeft, LogOut, Moon, Sun, Monitor, Bell, BellRing, Tag, Info, FileDown, FileUp, KeyRound, FileText, ShieldCheck, UserX,
  Download, CheckCircle2, BarChart3, Milestone, BookOpen, MessageSquareHeart, Inbox, SlidersHorizontal, ListTodo,
  UserRound, LifeBuoy, Smartphone, Wrench, Palette, House, ListFilter, CalendarDays, CalendarHeart, Timer, Archive, NotebookPen, LayoutGrid,
  UserPlus,
  ALargeSmall, LogIn, Megaphone,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { usePwaInstall } from '../hooks/usePwaInstall';
import { pendingFor } from '../lib/outbox';
import { usePushNotifications } from '../hooks/usePushNotifications';
import type { PushState } from '../hooks/usePushNotifications';
import ChangePasswordModal from '../components/ChangePasswordModal';
import DeleteAccountModal from '../components/DeleteAccountModal';
import ImportBackupModal from '../components/ImportBackupModal';
import UpgradeAccountModal from '../components/UpgradeAccountModal';
import EndGuestModal from '../components/EndGuestModal';
import GuestLoginModal from '../components/GuestLoginModal';
import InstallInstructionsModal from '../components/InstallInstructionsModal';
import ChangelogModal from '../components/ChangelogModal';
import AdminStatsModal from '../components/AdminStatsModal';
import OnboardingModal from '../components/OnboardingModal';
import FeedbackModal from '../components/FeedbackModal';
import FeedbackListModal from '../components/FeedbackListModal';
import NoticeModal from '../components/NoticeModal';
import AchievementModal from '../components/AchievementModal';
import { APP_VERSION } from '../data/changelog';
import { exportAllUserData } from '../lib/db';
import { showToast } from '../lib/toast';
import { reportError } from '../lib/monitoring';
import type { OptionalFeature, Settings } from '../types';
import { setCategoriesOrigin } from '../lib/navBack';
import { setPlanTarget } from '../lib/planNav';

// ── 설정 화면 구성 ─────────────────────────────────────────
// 휴대폰: 분류별로 묶인 한 줄 목록 (아이폰 설정처럼). "일반"은 현재 값만 보여주고 누르면 상세 화면으로
// 태블릿·PC: 왼쪽 분류 메뉴 + 오른쪽에 고른 분류의 설정만 넓게 (Notion/Slack 설정처럼)
type SectionId = 'general' | 'organize' | 'account' | 'help' | 'about' | 'admin';

const SECTION_KEY = 'moa-settings-section';
const SECTIONS: { id: SectionId; label: string; Icon: typeof Info; adminOnly?: boolean }[] = [
  { id: 'general', label: '일반', Icon: SlidersHorizontal },
  { id: 'organize', label: '할 일 정리', Icon: ListTodo },
  { id: 'account', label: '계정 · 데이터', Icon: UserRound },
  { id: 'help', label: '도움 · 의견', Icon: LifeBuoy },
  { id: 'about', label: '앱 정보', Icon: Smartphone },
  { id: 'admin', label: '관리자', Icon: Wrench, adminOnly: true },
];

const THEME_OPTS: { value: Settings['theme']; label: string; Icon: typeof Sun }[] = [
  { value: 'light', label: '라이트', Icon: Sun },
  { value: 'dark', label: '다크', Icon: Moon },
  { value: 'system', label: '시스템', Icon: Monitor },
];
const SCREEN_OPTS: { value: Settings['defaultScreen']; label: string }[] = [
  { value: 'today', label: '홈' },
  { value: 'month', label: '달력' },
  { value: 'timebox', label: '타임박스' },
  { value: 'all', label: '저장소' },
  { value: 'notes', label: '메모' },
];
const SORT_OPTS: { value: Settings['listSortBy']; label: string }[] = [
  { value: 'manual', label: '직접 순서' },
  { value: 'date', label: '등록순' },
  { value: 'name', label: '이름순' },
];
const CAL_SIZE_OPTS: { value: Settings['calendarTextSize']; label: string }[] = [
  { value: 'small', label: '작게' },
  { value: 'medium', label: '보통' },
  { value: 'large', label: '크게' },
];
// 설정에서 끄고 켤 수 있는 기능
const FEATURE_OPTS: { value: OptionalFeature; label: string; desc: string; Icon: typeof Info }[] = [
  { value: 'timebox', label: '타임박스', desc: '할 일을 시간표에 배치해 하루를 계획해요', Icon: Timer },
  { value: 'all', label: '저장소', desc: '날짜를 정하지 않은 할 일을 카테고리별로 모아 둬요', Icon: Archive },
  { value: 'notes', label: '메모', desc: '자유롭게 적고 폴더로 정리하는 메모장이에요', Icon: NotebookPen },
];
const labelOf = <T,>(opts: { value: T; label: string }[], v: T) => opts.find(o => o.value === v)?.label ?? '';

// ── 공용 조각 ─────────────────────────────────────────────
// 섹션 제목 + 흰 카드 안에 줄 목록
function Group({ title, children, footer }: { title?: string; children: React.ReactNode; footer?: string }) {
  return (
    <div>
      {title && <p className="px-1 mb-2 text-13px font-semibold text-gray-500 dark:text-gray-400">{title}</p>}
      <div className="rounded-xl surface overflow-hidden divide-y divide-gray-100 dark:divide-gray-800">
        {children}
      </div>
      {footer && <p className="px-1 mt-2 text-xs text-gray-500 dark:text-gray-400 leading-relaxed">{footer}</p>}
    </div>
  );
}

interface RowProps {
  Icon: typeof Info;
  label: string;
  desc?: string;
  value?: string; // 오른쪽에 보여줄 현재 값 (예: 테마 · 시스템)
  onClick?: () => void;
  danger?: boolean;
  chevron?: boolean;
  right?: React.ReactNode; // 스위치 등
}

// 한 줄 항목: 아이콘 · 이름(설명) · 현재 값 · >
function Row({ Icon, label, desc, value, onClick, danger, chevron = !!onClick, right }: RowProps) {
  const content = (
    <>
      <span className={`w-5 flex items-center justify-center flex-shrink-0 ${
        danger ? 'text-red-500' : 'text-gray-500 dark:text-gray-400'
      }`}>
        <Icon size={17} />
      </span>
      <span className="flex-1 min-w-0 text-left">
        <span className={`block text-sm font-medium ${danger ? 'text-red-600 dark:text-red-400' : 'text-gray-900 dark:text-gray-100'}`}>{label}</span>
        {desc && <span className="block text-xs text-gray-500 dark:text-gray-400 mt-0.5 truncate">{desc}</span>}
      </span>
      {value && <span className="flex-shrink-0 text-13px tabular-nums text-gray-500 dark:text-gray-400">{value}</span>}
      {right}
      {chevron && <ChevronRight size={16} className="flex-shrink-0 text-gray-300 dark:text-gray-600" />}
    </>
  );
  const cls = 'w-full px-4 py-3 flex items-center gap-3.5 min-h-[52px]';
  return onClick
    ? <button onClick={onClick} className={`${cls} transition-colors ${danger ? 'hover:bg-red-50/60 dark:hover:bg-red-900/10' : 'hover:bg-gray-50 dark:hover:bg-gray-800/50'}`}>{content}</button>
    : <div className={cls}>{content}</div>;
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: () => void; label: string }) {
  return (
    <button onClick={onChange} role="switch" aria-checked={checked} aria-label={label}
      className={`relative w-11 h-[26px] rounded-full transition-colors duration-200 flex-shrink-0 ${checked ? 'bg-leaf-600 dark:bg-leaf-500' : 'bg-gray-200 dark:bg-gray-700'}`}>
      <span className={`absolute top-[3px] left-[3px] w-5 h-5 bg-white rounded-full shadow-[0_1px_3px_rgb(0_0_0/0.2)] transition-transform duration-200 ${checked ? 'translate-x-[18px]' : 'translate-x-0'}`} />
    </button>
  );
}

// 여러 개 중 하나 고르기 (테마, 정렬 등)
function Segmented<T extends string>({ options, value, onChange }: { options: { value: T; label: string; Icon?: typeof Sun }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="p-3"><div role="radiogroup" className="grid gap-0.5 p-0.5 rounded-lg bg-gray-100 dark:bg-gray-800" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map(({ value: v, label, Icon }) => (
        <button key={v} onClick={() => onChange(v)} role="radio" aria-checked={value === v}
          className={`flex items-center justify-center gap-1.5 h-8 touch:h-10 rounded-md text-13px transition-all ${
            value === v
              ? 'bg-white dark:bg-gray-700 text-gray-900 dark:text-white font-semibold shadow-sm'
              : 'text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200 font-medium'
          }`}>
          {Icon && <Icon size={14} strokeWidth={value === v ? 2.2 : 1.8} />}
          {label}
        </button>
      ))}
    </div></div>
  );
}

const PUSH_DESC: Record<PushState, string> = {
  on: '할 일·일정·타임박스 시간에 맞춰 이 기기로 알려드려요',
  off: '할 일·일정·타임박스 시간에 맞춰 이 기기로 알림 받기',
  denied: '알림이 차단되어 있어요. 브라우저(앱) 설정에서 알림을 허용해주세요',
  unsupported: '이 브라우저는 알림을 지원하지 않아요',
  'ios-needs-install': '아이폰·아이패드는 홈 화면에 앱을 설치한 뒤 켤 수 있어요',
  'not-configured': '지금은 알림을 사용할 수 없어요',
};

// 알림 (웹 푸시): 할 일·일정 미리 알림, 타임박스 시작 알림 - 기기마다 따로 켜고 끔
function PushRows({ onEnabledChange }: { onEnabledChange: (on: boolean) => void }) {
  const { state, busy, error, enable, disable, test } = usePushNotifications();
  const [testSent, setTestSent] = useState(false);
  const available = state === 'on' || state === 'off';

  async function toggle() {
    if (state === 'on') { if (await disable()) onEnabledChange(false); }
    else if (await enable()) onEnabledChange(true);
  }

  return (
    <>
      <div className="w-full px-4 py-3 flex items-center gap-3.5 min-h-[52px]">
        <span className="w-5 flex items-center justify-center flex-shrink-0 text-gray-500 dark:text-gray-400"><Bell size={17} /></span>
        <span className="flex-1 min-w-0 text-left">
          <span className="block text-sm font-medium text-gray-900 dark:text-gray-100">알림</span>
          <span className={`block text-xs mt-0.5 ${available ? 'text-gray-500 dark:text-gray-400' : 'text-amber-700 dark:text-amber-400'}`}>{PUSH_DESC[state]}</span>
          {error && <span className="block text-xs mt-0.5 text-red-600 dark:text-red-400">{error}</span>}
        </span>
        {available && <Toggle checked={state === 'on'} onChange={() => { if (!busy) toggle(); }} label="알림" />}
      </div>
      {state === 'on' && (
        <Row Icon={BellRing} label="테스트 알림 보내기" chevron={false}
          desc={testSent ? '보냈어요! 잠시 후 알림이 오는지 확인해보세요' : '서버에서 이 계정의 기기들로 알림을 보내봐요'}
          onClick={async () => { if (!busy) setTestSent(await test()); }} />
      )}
    </>
  );
}

export default function SettingsPage() {
  const { settings, updateSettings, activeCategories: categories, isAdmin, setCurrentScreen, notices } = useApp();
  const { user, signOut, isGuest, needsPassword } = useAuth();
  const [signingOut, setSigningOut] = useState(false);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [showEndGuestModal, setShowEndGuestModal] = useState(false);
  const [showGuestLogin, setShowGuestLogin] = useState(false);
  const [showInstallInstructions, setShowInstallInstructions] = useState(false);
  const [showChangelog, setShowChangelog] = useState(false);
  const [showAdminStats, setShowAdminStats] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [showFeedback, setShowFeedback] = useState(false);
  const [showFeedbackList, setShowFeedbackList] = useState(false);
  const [showNotice, setShowNotice] = useState(false);
  const [showAchievement, setShowAchievement] = useState(false);

  // 폰·태블릿 홈·달력에서는 공지·성취 리포트 버튼을 빼서 여기서 엶. 공지를 열면 홈의 '새 공지' 점도 꺼지게 본 것으로 기록
  function openNotice() {
    setShowNotice(true);
    if (notices[0]) {
      try { localStorage.setItem('notice-last-seen', notices[0].createdAt); } catch { /* 저장 못 해도 공지는 보여줌 */ }
    }
  }
  // 태블릿·PC에서 오른쪽에 보여줄 분류 / 휴대폰에서 "일반" 상세 화면을 열었는지
  // 컴퓨터: 카테고리 관리·로드맵 같은 하위 화면에 갔다가 돌아와도 보던 칸이 그대로 열려 있게 기억
  const [activeSection, setActiveSectionState] = useState<SectionId>(() => {
    try {
      const saved = sessionStorage.getItem(SECTION_KEY);
      return SECTIONS.some(s => s.id === saved) ? (saved as SectionId) : 'general';
    } catch { return 'general'; }
  });
  function setActiveSection(id: SectionId) {
    setActiveSectionState(id);
    try { sessionStorage.setItem(SECTION_KEY, id); } catch { /* 기억 못 해도 일반 칸이 열릴 뿐 */ }
  }
  const [mobileGeneralOpen, setMobileGeneralOpen] = useState(false);
  const { canPromptDirectly, isInstalled, promptInstall } = usePwaInstall();

  // 아직 서버에 보내지 못한 변경(오프라인에서 바꾼 것)이 있으면 한 번 더 확인
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const unsent = pendingFor(user?.id ?? null);
  async function handleSignOut() {
    if (unsent > 0 && !confirmSignOut) { setConfirmSignOut(true); return; }
    setSigningOut(true);
    // 로그아웃되면 이 화면이 사라짐. 끝내 실패했을 때만 버튼을 다시 누를 수 있게 되돌림
    try { await signOut(); } finally { setSigningOut(false); }
  }

  async function handleInstallClick() {
    if (canPromptDirectly) await promptInstall();
    else setShowInstallInstructions(true);
  }

  const hasEmailPassword = user?.app_metadata?.providers?.includes('email') ?? false;

  const [exporting, setExporting] = useState(false);
  async function handleExport() {
    if (!user || exporting) return;
    setExporting(true);
    let payload;
    try {
      payload = await exportAllUserData(user.id);
    } catch (err) {
      reportError(err, 'export');
      showToast('데이터를 내보내지 못했어요. 잠시 후 다시 시도해주세요.', 'error', 5000);
      return;
    } finally {
      setExporting(false);
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `moa-backup-${format(new Date(), 'yyyyMMdd')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // 구글로 가입한 사람은 display_name 대신 구글 이름(full_name/name)이 들어 있음
  const meta = user?.user_metadata;
  const displayName = (isGuest ? '게스트' : null) ?? meta?.display_name ?? meta?.full_name ?? meta?.name ?? user?.email?.split('@')[0] ?? '';
  const initials = displayName.slice(0, 2).toUpperCase();
  const visibleSections = SECTIONS.filter(s => !s.adminOnly || isAdmin);
  // 끈 기능은 시작 화면으로 고를 수 없음
  const screenOpts = SCREEN_OPTS.filter(o => !(settings.hiddenFeatures as string[]).includes(o.value));

  function toggleFeature(f: OptionalFeature) {
    const off = settings.hiddenFeatures.includes(f);
    updateSettings({
      hiddenFeatures: off ? settings.hiddenFeatures.filter(x => x !== f) : [...settings.hiddenFeatures, f],
      // 시작 화면으로 쓰던 기능을 끄면 시작 화면은 홈으로
      ...(!off && settings.defaultScreen === f ? { defaultScreen: 'today' as const } : {}),
    });
  }

  const avatar = (size: 'sm' | 'lg') => (
    <span className={`${size === 'lg' ? 'w-12 h-12 text-base ring-4 ring-leaf-50 dark:ring-leaf-900/30' : 'w-9 h-9 text-xs'} rounded-full bg-leaf-600 dark:bg-leaf-500 text-white font-bold flex items-center justify-center flex-shrink-0 overflow-hidden`}>
      {user?.user_metadata?.avatar_url
        ? <img src={user.user_metadata.avatar_url} referrerPolicy="no-referrer" className="w-full h-full object-cover" alt="" />
        : (initials || '?')}
    </span>
  );

  // ── 분류별 내용 (휴대폰 목록과 PC 오른쪽 화면에서 같이 씀) ──
  const generalPanel = (
    <div className="space-y-6">
      <Group title="테마">
        <Segmented options={THEME_OPTS} value={settings.theme} onChange={v => updateSettings({ theme: v })} />
      </Group>
      <Group title="글자 크기" footer="앱 전체 글자 크기예요. 달력 칸의 일정 글자도 함께 바뀌어요.">
        <Segmented options={CAL_SIZE_OPTS} value={settings.calendarTextSize} onChange={v => updateSettings({ calendarTextSize: v })} />
      </Group>
      <Group title="시작 화면" footer="앱을 열었을 때 처음 보이는 화면이에요.">
        <Segmented options={screenOpts} value={settings.defaultScreen} onChange={v => updateSettings({ defaultScreen: v })} />
      </Group>
      <Group title="목록 표시">
        <div>
          <p className="px-4 pt-3.5 text-sm font-medium text-gray-900 dark:text-gray-100">정렬 기준</p>
          <Segmented options={SORT_OPTS} value={settings.listSortBy} onChange={v => updateSettings({ listSortBy: v })} />
        </div>
        <Row Icon={CheckCircle2} label="완료된 항목 숨기기"
          right={<Toggle checked={settings.hideCompleted} onChange={() => updateSettings({ hideCompleted: !settings.hideCompleted })} label="완료된 항목 숨기기" />} />
        {categories.length > 0 && (
          <div className="px-4 py-3">
            <p className="text-sm font-medium text-gray-900 dark:text-gray-100 mb-2.5">목록에 보여줄 카테고리</p>
            <div className="flex flex-wrap gap-2">
              {categories.map(cat => {
                const hidden = settings.hiddenCategoryIds.includes(cat.id);
                return (
                  <button key={cat.id}
                    onClick={() => updateSettings({
                      hiddenCategoryIds: hidden
                        ? settings.hiddenCategoryIds.filter(id => id !== cat.id)
                        : [...settings.hiddenCategoryIds, cat.id],
                    })}
                    aria-pressed={!hidden}
                    className={`flex items-center gap-1.5 h-8 touch:h-10 px-3 rounded-full border text-13px font-medium transition-all ${
                      hidden
                        ? 'border-dashed border-gray-300 dark:border-gray-700 text-gray-500 dark:text-gray-400 line-through'
                        : 'border-gray-300 dark:border-gray-600 text-gray-800 dark:text-gray-100 bg-white dark:bg-gray-900'
                    }`}>
                    <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: cat.color, opacity: hidden ? 0.4 : 1 }} />
                    {cat.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </Group>
      <Group title="달력 표시">
        <Row Icon={CalendarHeart} label="공휴일 표시" desc="설날·추석 같은 빨간 날을 달력과 홈에 보여줘요"
          right={<Toggle checked={settings.showHolidays} onChange={() => updateSettings({ showHolidays: !settings.showHolidays })} label="공휴일 표시" />} />
      </Group>
      <Group title="사용할 기능" footer="끈 기능은 메뉴와 홈에서 숨겨져요. 적어 둔 내용은 지워지지 않고, 다시 켜면 그대로 보여요. 타임박스를 끄면 타임박스 알림도 오지 않아요.">
        {FEATURE_OPTS.map(({ value, label, desc, Icon }) => (
          <Row key={value} Icon={Icon} label={label} desc={desc}
            right={<Toggle checked={!settings.hiddenFeatures.includes(value)} onChange={() => toggleFeature(value)} label={`${label} 사용`} />} />
        ))}
      </Group>
    </div>
  );

  const organizeRows = (
    <>
      <Row Icon={Tag} label="카테고리 관리" value={`${categories.length}개`} onClick={() => { setCategoriesOrigin('settings'); setCurrentScreen('categories'); }} />
      <Row Icon={Milestone} label="프로젝트 로드맵" desc="D-Day까지 준비할 일을 날짜별로 나누기" onClick={() => { setPlanTarget('settings'); setCurrentScreen('project'); }} />
      <PushRows onEnabledChange={on => updateSettings({ notifications: on })} />
    </>
  );

  // 체험(게스트) 계정: 비밀번호·로그아웃·계정 삭제 대신 계정 만들기 / 체험 끝내기
  const accountRows = isGuest ? (
    <>
      <Row Icon={UserPlus} label="계정 만들기" desc="적어 둔 내용을 그대로 옮기고 다른 기기에서도 로그인" onClick={() => setShowUpgradeModal(true)} />
      <Row Icon={LogIn} label="기존 계정으로 로그인" desc="이미 모아 계정이 있다면 바로 로그인 (체험 내용은 지워져요)" onClick={() => setShowGuestLogin(true)} />
      <Row Icon={FileDown} label="데이터 내보내기" desc={exporting ? '서버에서 전체 데이터를 받는 중...' : '할 일 · 메모 등을 JSON 파일로 백업'} onClick={handleExport} chevron={false} />
      <Row Icon={FileUp} label="데이터 가져오기" desc="내보낸 백업 파일에서 없는 항목만 추가" onClick={() => setShowImportModal(true)} />
      <Row Icon={LogOut} label="체험 끝내기" desc="체험 중에 적은 내용이 모두 지워져요" onClick={() => setShowEndGuestModal(true)} danger chevron={false} />
    </>
  ) : (
    <>
      {hasEmailPassword && <Row Icon={KeyRound} label={needsPassword ? '비밀번호 정하기' : '비밀번호 변경'}
        desc={needsPassword ? '아직 비밀번호가 없어요. 다른 기기에서 로그인하려면 정해 주세요' : undefined}
        onClick={() => setShowPasswordModal(true)} />}
      <Row Icon={FileDown} label="데이터 내보내기" desc={exporting ? '서버에서 전체 데이터를 받는 중...' : '할 일 · 메모 등을 JSON 파일로 백업'} onClick={handleExport} chevron={false} />
      <Row Icon={FileUp} label="데이터 가져오기" desc="내보낸 백업 파일에서 없는 항목만 추가" onClick={() => setShowImportModal(true)} />
      <Row Icon={LogOut} label={signingOut ? '로그아웃 중...' : confirmSignOut ? '그래도 로그아웃' : '로그아웃'}
        desc={confirmSignOut ? `저장 안 된 변경 ${unsent}개가 사라져요` : undefined}
        onClick={handleSignOut} danger={confirmSignOut} chevron={false} />
      <Row Icon={UserX} label="계정 삭제" onClick={() => setShowDeleteModal(true)} danger chevron={false} />
    </>
  );

  const helpRows = (
    <>
      <Row Icon={BookOpen} label="사용 가이드" desc="처음 안내를 다시 볼 수 있어요" onClick={() => setShowGuide(true)} />
      <Row Icon={MessageSquareHeart} label="의견 보내기" desc="불편한 점, 원하는 기능을 알려주세요" onClick={() => setShowFeedback(true)} />
      <Row Icon={Megaphone} label="공지사항" desc="새 기능과 바뀐 점을 알려드려요" onClick={openNotice} />
      <Row Icon={BarChart3} label="성취 리포트" desc="끝낸 할 일과 연속 달성 기록을 모아 봐요" onClick={() => setShowAchievement(true)} />
    </>
  );

  const aboutRows = (
    <>
      <Row Icon={Info} label="업데이트 이력" value={`v${APP_VERSION}`} onClick={() => setShowChangelog(true)} />
      {isInstalled
        ? <Row Icon={CheckCircle2} label="앱이 설치되어 있어요" />
        : <Row Icon={Download} label="앱 다운로드" desc="홈 화면에 추가하면 더 편리해요" onClick={handleInstallClick} />}
      <Row Icon={FileText} label="이용약관" onClick={() => setCurrentScreen('terms')} />
      <Row Icon={ShieldCheck} label="개인정보처리방침" onClick={() => setCurrentScreen('privacy')} />
    </>
  );

  const adminRows = (
    <>
      <Row Icon={Inbox} label="받은 의견" desc="사용자들이 보낸 의견" onClick={() => setShowFeedbackList(true)} />
      <Row Icon={BarChart3} label="관리자 통계" desc="회원·사용자 추이, 기능별 사용" onClick={() => setShowAdminStats(true)} />
    </>
  );

  // PC 오른쪽 화면에 보여줄 내용
  function renderPanel(id: SectionId) {
    switch (id) {
      case 'general': return generalPanel;
      case 'organize': return <Group>{organizeRows}</Group>;
      case 'account': return (
        <div className="space-y-6">
          <Group>
            <div className="px-4 py-4 flex items-center gap-3">
              {avatar('lg')}
              <div className="min-w-0">
                <p className="text-15px font-semibold text-gray-900 dark:text-white truncate">{displayName || '사용자'}</p>
                <p className="text-sm text-gray-500 dark:text-gray-400 truncate">{isGuest ? '체험 계정 · 이 기기에서만 쓸 수 있어요' : user?.email}</p>
              </div>
            </div>
          </Group>
          <Group>{accountRows}</Group>
        </div>
      );
      case 'help': return <Group>{helpRows}</Group>;
      case 'about': return <Group>{aboutRows}</Group>;
      case 'admin': return <Group footer="관리자 계정에서만 보이는 메뉴예요.">{adminRows}</Group>;
    }
  }

  const activeMeta = visibleSections.find(s => s.id === activeSection) ?? visibleSections[0];

  return (
    <div className="pb-24 lg:pb-12">
      {/* ── 휴대폰: 한 줄 목록 ── */}
      <div className="md:hidden px-4 pt-8">
        {mobileGeneralOpen ? (
          <>
            <button onClick={() => setMobileGeneralOpen(false)}
              className="flex items-center gap-0.5 -ml-1 mb-3 text-sm font-medium text-leaf-700 dark:text-leaf-400">
              <ChevronLeft size={18} /> 설정
            </button>
            <h1 className="page-title mb-6">일반</h1>
            {generalPanel}
          </>
        ) : (
          <>
            <h1 className="page-title mb-6">설정</h1>
            <div className="space-y-6">
              {/* 프로필 */}
              <Group>
                <div className="px-4 py-3.5 flex items-center gap-3">
                  {avatar('lg')}
                  <div className="flex-1 min-w-0">
                    <p className="text-15px font-semibold text-gray-900 dark:text-white truncate">{displayName || '사용자'}</p>
                    <p className="text-sm text-gray-500 dark:text-gray-400 truncate">{isGuest ? '체험 계정 · 이 기기에서만 쓸 수 있어요' : user?.email}</p>
                  </div>
                </div>
              </Group>

              {/* 일반: 현재 값만 보여주고 누르면 상세 화면 */}
              <Group title="일반">
                <Row Icon={Palette} label="테마" value={labelOf(THEME_OPTS, settings.theme)} onClick={() => setMobileGeneralOpen(true)} />
                <Row Icon={ALargeSmall} label="글자 크기" value={labelOf(CAL_SIZE_OPTS, settings.calendarTextSize)} onClick={() => setMobileGeneralOpen(true)} />
                <Row Icon={House} label="시작 화면" value={labelOf(SCREEN_OPTS, settings.defaultScreen)} onClick={() => setMobileGeneralOpen(true)} />
                <Row Icon={LayoutGrid} label="사용할 기능" value={`${FEATURE_OPTS.length - settings.hiddenFeatures.length}/${FEATURE_OPTS.length}개 켬`} onClick={() => setMobileGeneralOpen(true)} />
                <Row Icon={ListFilter} label="목록 표시" value={labelOf(SORT_OPTS, settings.listSortBy)} onClick={() => setMobileGeneralOpen(true)} />
                <Row Icon={CalendarDays} label="달력 표시" value={`공휴일 ${settings.showHolidays ? '켬' : '끔'}`} onClick={() => setMobileGeneralOpen(true)} />
              </Group>
              <Group title="할 일 정리">{organizeRows}</Group>
              <Group title="계정 · 데이터">{accountRows}</Group>
              <Group title="도움 · 의견">{helpRows}</Group>
              <Group title="앱 정보">{aboutRows}</Group>
              {isAdmin && <Group title="관리자">{adminRows}</Group>}
            </div>
          </>
        )}
      </div>

      {/* ── 태블릿·PC: 왼쪽 분류 메뉴 + 오른쪽 내용 ── */}
      <div className="hidden md:flex max-w-5xl mx-auto px-6 lg:px-8 pt-10 gap-8 lg:gap-10 items-start">
        <nav className="w-56 flex-shrink-0 sticky top-6">
          <h1 className="page-title mb-6 px-2">설정</h1>
          <div className="flex items-center gap-2.5 px-2 mb-4">
            {avatar('sm')}
            <div className="min-w-0">
              <p className="text-sm font-semibold text-gray-800 dark:text-gray-100 truncate">{displayName || '사용자'}</p>
              <p className="text-xs text-gray-500 dark:text-gray-400 truncate">{isGuest ? '체험 계정 · 이 기기에서만 쓸 수 있어요' : user?.email}</p>
            </div>
          </div>
          <ul className="space-y-0.5">
            {visibleSections.map(({ id, label, Icon }) => {
              const on = activeMeta.id === id;
              return (
                <li key={id}>
                  <button onClick={() => setActiveSection(id)} aria-current={on ? 'page' : undefined}
                    className={`w-full flex items-center gap-2.5 px-3 h-9 rounded-lg text-sm transition-colors ${
                      on
                        ? 'bg-white dark:bg-gray-900 shadow-card text-gray-900 dark:text-white font-semibold [&>svg]:text-leaf-600 dark:[&>svg]:text-leaf-400'
                        : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800/60 font-medium'
                    }`}>
                    <Icon size={16} />
                    {label}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        <section className="flex-1 min-w-0 max-w-2xl pt-[52px]" aria-label={activeMeta.label}>
          <h2 className="text-lg font-bold tracking-[-0.02em] text-gray-900 dark:text-white mb-5">{activeMeta.label}</h2>
          {renderPanel(activeMeta.id)}
        </section>
      </div>

      {showPasswordModal && <ChangePasswordModal onClose={() => setShowPasswordModal(false)} />}
      {showDeleteModal && <DeleteAccountModal onClose={() => setShowDeleteModal(false)} />}
      {showImportModal && <ImportBackupModal onClose={() => setShowImportModal(false)} />}
      {showUpgradeModal && <UpgradeAccountModal onClose={() => setShowUpgradeModal(false)} onLogin={() => { setShowUpgradeModal(false); setShowGuestLogin(true); }} />}
      {showGuestLogin && <GuestLoginModal onClose={() => setShowGuestLogin(false)} onUpgrade={() => { setShowGuestLogin(false); setShowUpgradeModal(true); }} />}
      {showEndGuestModal && (
        <EndGuestModal onClose={() => setShowEndGuestModal(false)}
          onUpgrade={() => { setShowEndGuestModal(false); setShowUpgradeModal(true); }} />
      )}
      {showInstallInstructions && <InstallInstructionsModal onClose={() => setShowInstallInstructions(false)} />}
      {showChangelog && <ChangelogModal onClose={() => setShowChangelog(false)} />}
      {showAdminStats && <AdminStatsModal onClose={() => setShowAdminStats(false)} />}
      {showGuide && <OnboardingModal onClose={() => setShowGuide(false)} />}
      {showFeedback && <FeedbackModal onClose={() => setShowFeedback(false)} />}
      {showNotice && <NoticeModal onClose={() => setShowNotice(false)} />}
      {showAchievement && <AchievementModal onClose={() => setShowAchievement(false)} />}
      {showFeedbackList && <FeedbackListModal onClose={() => setShowFeedbackList(false)} />}
    </div>
  );
}
