import { useRef } from 'react';
import type React from 'react';
import { format, parseISO } from 'date-fns';
import { ko } from 'date-fns/locale';
import { BellOff, Check, ChevronLeft } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useEscapeKey } from '../../hooks/useEscapeKey';
import { usePushNotifications } from '../../hooks/usePushNotifications';
import { LIMITS } from '../../lib/limits';
import { REPEAT_FREQ_OPTIONS, REPEAT_MAX_OCCURRENCES, defaultRepeatUntil } from '../../lib/recurrence';
import type { RepeatFreq, RepeatRule } from '../../lib/recurrence';
import { ALL_DAY_REMIND_OPTIONS, TIMED_REMIND_OPTIONS, normalizeRemind } from '../../lib/reminder';
import { formatMinutes, parseMinutes } from '../../lib/timebox';
import { isValidTimeRange, shiftTimeRange } from '../../lib/timeRange';
import { koTime } from '../../lib/timeLabel';
import MiniMonthPicker from './MiniMonthPicker';

const WEEKDAY_LABELS = ['일', '월', '화', '수', '목', '금', '토'];

// 빠른 추가 시트 안에서 한 단계 들어간 화면 (시간·반복·알림·메모·날짜). 뒤로 가기나 "완료"로 돌아감
export function SubPanel({ title, summary, tags, onBack, children }: {
  title: string;
  summary?: string; // 지금 쓰고 있는 항목 이름
  tags?: string[]; // 그 항목의 날짜·카테고리 같은 꼬리표
  onBack: () => void;
  children: React.ReactNode;
}) {
  useEscapeKey(onBack);
  return (
    <div className="flex flex-col gap-3 pb-2">
      <div className="flex items-center justify-between px-2">
        <div className="flex items-center min-w-0">
          <button type="button" onClick={onBack} aria-label="뒤로" className="m-icon-btn text-gray-900 dark:text-white"><ChevronLeft size={22} /></button>
          <h2 className="text-17px font-extrabold text-gray-900 dark:text-white">{title}</h2>
        </div>
        <button type="button" onClick={onBack} className="min-h-[44px] px-3.5 text-15px font-bold text-leaf-600 dark:text-leaf-400">완료</button>
      </div>
      {(summary || !!tags?.length) && (
        <div className="mx-4 px-3.5 py-3 rounded-2xl bg-gray-100 dark:bg-gray-800 flex flex-col gap-2">
          <p className={`text-base font-bold truncate ${summary ? 'text-gray-900 dark:text-white' : 'text-gray-400 dark:text-gray-500'}`}>{summary || '이름을 아직 안 썼어요'}</p>
          {!!tags?.length && (
            <p className="flex flex-wrap gap-1.5">
              {tags.map(tag => (
                <span key={tag} className="text-xs font-semibold px-2 py-0.5 rounded-lg bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-200">{tag}</span>
              ))}
            </p>
          )}
        </div>
      )}
      {children}
    </div>
  );
}

// 시간 한 칸: 누르면 기기의 시간 고르기(아이폰은 돌림판)가 열림
export function TimeTile({ label, value, onChange, tone = 'plain', disabled, emptyLabel = '정하기' }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  tone?: 'leaf' | 'blue' | 'plain';
  disabled?: boolean;
  emptyLabel?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const filled = !!value && !disabled;
  const box = filled && tone === 'leaf' ? 'bg-leaf-100 dark:bg-leaf-900/40 ring-[1.5px] ring-inset ring-leaf-500'
    : filled && tone === 'blue' ? 'bg-blue-100 dark:bg-blue-900/40'
    : 'bg-gray-100 dark:bg-gray-800';
  const text = filled && tone === 'leaf' ? 'text-leaf-800 dark:text-leaf-200'
    : filled && tone === 'blue' ? 'text-blue-700 dark:text-blue-200'
    : 'text-gray-900 dark:text-gray-100';
  return (
    <label className={`relative flex-1 min-w-0 min-h-[52px] rounded-xl flex flex-col items-start justify-center px-3.5 ${box} ${disabled ? 'opacity-40' : ''}`}>
      <span className={`text-11px font-semibold ${filled && tone !== 'plain' ? text : 'text-gray-500 dark:text-gray-400'}`}>{label}</span>
      <span className={`text-17px font-bold tabular-nums ${filled ? text : 'text-gray-400 dark:text-gray-500'}`}>{filled ? koTime(value) : emptyLabel}</span>
      <input ref={ref} type="time" value={value} disabled={disabled} aria-label={`${label} 시간`}
        onChange={e => onChange(e.target.value)}
        // 마우스로 누를 때는 기기의 시간 창을 직접 열어 줌 (투명한 칸이라 글자를 직접 고칠 수 없어서)
        onClick={() => { try { ref.current?.showPicker?.(); } catch { /* 직접 누른 게 아니면 못 여는 브라우저 */ } }}
        className="absolute inset-0 w-full h-full opacity-0" />
    </label>
  );
}

const DURATIONS: [number, string][] = [[30, '30분'], [60, '1시간'], [120, '2시간']];

export function TimePanel({ start, end, onChange }: {
  start: string;
  end: string;
  onChange: (start: string, end: string) => void;
}) {
  const startMin = parseMinutes(start);
  const endMin = parseMinutes(end);
  const invalid = !!end && !isValidTimeRange(start, end);
  return (
    <>
      <div className="flex gap-2 px-4">
        <TimeTile label="시작" value={start} tone="leaf" onChange={v => onChange(...shiftTimeRange(start, end, v))} />
        <TimeTile label="끝 (선택)" value={end} disabled={!start} emptyLabel="없음" onChange={v => onChange(start, v)} />
      </div>
      {invalid && <p className="px-5 text-13px text-red-600 dark:text-red-400">끝 시간은 시작 시간보다 늦어야 해요</p>}
      <div className="flex items-center gap-2 px-4">
        {DURATIONS.map(([min, label]) => {
          const on = startMin !== null && endMin !== null && endMin - startMin === min;
          const fits = startMin !== null && startMin + min < 24 * 60;
          return (
            <button key={min} type="button" disabled={!fits} aria-pressed={on}
              onClick={() => { if (startMin !== null) onChange(start, formatMinutes(startMin + min)); }}
              className={`m-chip disabled:opacity-40 ${on ? 'm-chip-on' : ''}`}>{label}</button>
          );
        })}
        <button type="button" disabled={!start} onClick={() => onChange('', '')}
          className="ml-auto min-h-[44px] px-2 text-sm font-semibold text-gray-500 dark:text-gray-400 disabled:opacity-40">시간 지우기</button>
      </div>
    </>
  );
}

function OptionRow({ label, hint, selected, onSelect }: { label: string; hint?: string; selected: boolean; onSelect: () => void }) {
  return (
    <button type="button" role="radio" aria-checked={selected} onClick={onSelect}
      className="w-full flex items-center min-h-[50px] px-5 border-b border-gray-100 dark:border-gray-800 text-left">
      <span className="flex-1 min-w-0 flex flex-col">
        <span className={`text-base ${selected ? 'font-bold text-leaf-700 dark:text-leaf-300' : 'font-medium text-gray-900 dark:text-gray-100'}`}>{label}</span>
        {selected && hint && <span className="text-13px text-gray-500 dark:text-gray-400">{hint}</span>}
      </span>
      {selected && <Check size={20} strokeWidth={2.6} className="flex-shrink-0 text-leaf-600 dark:text-leaf-400" />}
    </button>
  );
}

export function RepeatPanel({ startDate, rule, onChange, count, itemLabel }: {
  startDate: string;
  rule: RepeatRule;
  onChange: (rule: RepeatRule) => void;
  count: number; // 만들어질 개수
  itemLabel: string; // "할 일" / "일정"
}) {
  const weekly = rule.freq === 'weekly' || rule.freq === 'biweekly';

  function selectFreq(freq: RepeatFreq) {
    if (freq === rule.freq) return;
    const weekdays = (freq === 'weekly' || freq === 'biweekly') && rule.weekdays.length === 0
      ? [parseISO(startDate).getDay()]
      : rule.weekdays;
    // 반복 종류를 바꾸면 끝나는 날도 그 종류에 맞는 기본값으로 (매일 한 달, 매주 석 달, 매월 1년)
    onChange({ freq, weekdays, until: freq === 'none' ? '' : defaultRepeatUntil(startDate, freq) });
  }

  function toggleWeekday(d: number) {
    const has = rule.weekdays.includes(d);
    if (has && rule.weekdays.length === 1) return; // 최소 한 요일은 남김
    onChange({ ...rule, weekdays: has ? rule.weekdays.filter(w => w !== d) : [...rule.weekdays, d].sort() });
  }

  const days = weekly ? rule.weekdays.map(d => WEEKDAY_LABELS[d]).join('·') : '';
  const every = rule.freq === 'daily' ? '매일'
    : rule.freq === 'monthly' ? `매월 ${parseISO(startDate).getDate()}일마다`
    : rule.freq === 'biweekly' ? `격주 ${days}마다` : `${days}마다`;

  return (
    <>
      <div role="radiogroup" aria-label="반복">
        {REPEAT_FREQ_OPTIONS.map(([freq, label]) => (
          <OptionRow key={freq} label={label} selected={rule.freq === freq} onSelect={() => selectFreq(freq)}
            hint={freq === 'weekly' || freq === 'biweekly' ? '요일을 골라요' : undefined} />
        ))}
      </div>
      {rule.freq !== 'none' && (
        <>
          {weekly && (
            <div className="flex gap-1.5 px-4" role="group" aria-label="반복할 요일">
              {WEEKDAY_LABELS.map((label, d) => {
                const on = rule.weekdays.includes(d);
                return (
                  <button key={d} type="button" aria-pressed={on} onClick={() => toggleWeekday(d)}
                    className={`flex-1 h-11 rounded-xl text-sm font-bold ${
                      on ? 'bg-leaf-600 text-white'
                        : `bg-gray-100 dark:bg-gray-800 ${d === 0 ? 'text-red-500 dark:text-red-400' : d === 6 ? 'text-blue-500 dark:text-blue-400' : 'text-gray-700 dark:text-gray-200'}`
                    }`}>{label}</button>
                );
              })}
            </div>
          )}
          <label className="relative mx-4 flex items-center justify-between min-h-[52px] px-3.5 rounded-xl bg-gray-100 dark:bg-gray-800">
            <span className="text-sm font-semibold text-gray-500 dark:text-gray-400">끝나는 날</span>
            <span className="text-base font-bold text-gray-900 dark:text-gray-100 tabular-nums">
              {rule.until ? format(parseISO(rule.until), 'yyyy년 M월 d일', { locale: ko }) : '정하기'}
            </span>
            <input type="date" value={rule.until} min={startDate} aria-label="반복이 끝나는 날"
              onChange={e => { if (e.target.value) onChange({ ...rule, until: e.target.value }); }}
              onClick={e => { try { e.currentTarget.showPicker?.(); } catch { /* 직접 누른 게 아니면 못 여는 브라우저 */ } }}
              className="absolute inset-0 w-full h-full opacity-0" />
          </label>
          <p className="px-5 text-13px leading-relaxed text-gray-500 dark:text-gray-400">
            {count > 0
              ? `${every} 총 ${count}개가 만들어져요.${count >= REPEAT_MAX_OCCURRENCES ? ` 한 번에 ${REPEAT_MAX_OCCURRENCES}개까지만 만들 수 있어요.` : ''} 나중에 하나만, 또는 이후 전체를 한 번에 고치거나 지울 수 있어요.`
              : `끝나는 날까지 만들어질 ${itemLabel}이 없어요. 끝나는 날을 더 뒤로 정해 주세요.`}
          </p>
        </>
      )}
    </>
  );
}

// 알림이 실제로 울리는 시각을 풀어 쓴 글 (예: 오후 1:30에 알려드려요)
function remindHint(value: number | null, startTime: string): string | undefined {
  const start = parseMinutes(startTime);
  if (value === null || start === null) return undefined;
  if (value >= 1440) return `전날 ${koTime(startTime)}에 알려드려요`;
  const at = start - value;
  return at >= 0 ? `${koTime(formatMinutes(at))}에 알려드려요` : undefined;
}

export function RemindPanel({ value, onChange, startTime, onLeave }: {
  value: number | null;
  onChange: (value: number | null) => void;
  startTime: string;
  onLeave: () => void; // "설정에서 켜기"를 누르면 시트를 닫고 설정으로
}) {
  const push = usePushNotifications();
  const { setCurrentScreen } = useApp();
  const hasTime = !!startTime;
  const options = hasTime ? TIMED_REMIND_OPTIONS : ALL_DAY_REMIND_OPTIONS;
  const current = normalizeRemind(value, hasTime);
  const pushOff = current !== null && push.state !== 'on';
  return (
    <>
      <div role="radiogroup" aria-label="알림">
        {options.map(opt => (
          <OptionRow key={String(opt.value)} selected={current === opt.value} onSelect={() => onChange(opt.value)}
            label={opt.value === null ? '알림 없음' : opt.value === 0 && hasTime ? '정시에' : opt.label}
            hint={remindHint(opt.value, startTime)} />
        ))}
      </div>
      {pushOff && (
        <p className="mx-4 flex items-start gap-2 px-3.5 py-3 rounded-xl bg-amber-50 dark:bg-amber-900/20 text-13px leading-relaxed text-amber-800 dark:text-amber-300">
          <BellOff size={15} className="flex-shrink-0 mt-0.5" />
          <span>
            {push.state === 'ios-needs-install' ? '아이폰은 홈 화면에 추가한 앱에서만 알림을 받을 수 있어요. '
              : push.state === 'unsupported' ? '이 브라우저는 알림을 지원하지 않아요. 다른 기기에서 알림을 켜 두면 거기로 알려드려요.'
              : push.state === 'denied' ? '이 브라우저에서 알림이 차단되어 있어요. 브라우저 설정에서 허용해 주세요.'
              : '이 기기는 알림이 꺼져 있어요. '}
            {(push.state === 'off' || push.state === 'ios-needs-install') && (
              <button type="button" onClick={() => { onLeave(); setCurrentScreen('settings'); }} className="underline underline-offset-2 font-bold">설정에서 켜기</button>
            )}
          </span>
        </p>
      )}
      <p className="px-5 text-13px leading-relaxed text-gray-500 dark:text-gray-400">
        {hasTime ? '시간을 지우면 당일이나 전날 오전 9시 알림으로 바뀌어요.' : '시간을 정하지 않았다면 당일이나 전날 오전 9시에 알려드려요.'}
      </p>
    </>
  );
}

export function MemoPanel({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <div className="px-4">
      <textarea value={value} onChange={e => onChange(e.target.value)} maxLength={LIMITS.longText} rows={5} autoFocus
        aria-label="메모" placeholder="메모를 적어 두세요"
        className="w-full px-3.5 py-3 rounded-xl bg-gray-100 dark:bg-gray-800 text-base leading-relaxed text-gray-900 dark:text-gray-100 placeholder:text-gray-400 dark:placeholder:text-gray-500 outline-none focus:ring-2 focus:ring-leaf-500 resize-none" />
    </div>
  );
}

export function DatePanel({ value, min, onChange }: { value: string; min?: string; onChange: (date: string) => void }) {
  return <MiniMonthPicker value={value} min={min} onChange={onChange} />;
}
