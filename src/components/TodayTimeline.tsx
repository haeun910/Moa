import { useEffect, useMemo, useRef, useState } from 'react';
import type React from 'react';
import { Timer, ChevronRight, ChevronDown, Plus } from 'lucide-react';
import { useCollapsed } from '../hooks/useCollapsed';
import { format } from 'date-fns';
import { useApp } from '../context/AppContext';
import { useNow } from '../hooks/useNow';
import TimeBlockModal from './TimeBlockModal';
import HelpTip from './HelpTip';
import { GUIDES } from '../data/guides';
import ScheduleModal from './ScheduleModal';
import { buildAgenda } from '../lib/agenda';
import type { AgendaTimed } from '../lib/agenda';
import type { TimeBlockDraft } from './TimeBlockModal';
import {
  DAY_MINUTES, DEFAULT_BLOCK_MINUTES, blockColor, blockDone, blockTitle, clamp, findFreeSlot,
  formatMinutes, getBlockSpan, getBlockSpans, layoutOverlaps, minutesNow,
} from '../lib/timebox';
import type { ScheduleItem, TimeBlock } from '../types';

const VISIBLE_HOURS = 6; // 한 번에 보이는 시간 (지금 기준 앞 3시간 ~ 뒤 3시간)
const HOUR_PX = 48;
const MIN_PX = HOUR_PX / 60;
const LABEL_PX = 40; // 왼쪽 시간 글자 칸 너비

// 홈 화면: 오늘 하루 타임박스를 세로 시간표로 한눈에 (지금 하는 것 / 다음 할 것 + 지금 시각 선)
export default function TodayTimeline() {
  const { timeblocks, todos: allTodos, activeTodos: todos, categories, schedules, ddays, setCurrentScreen } = useApp();
  const now = useNow();
  const todayKey = format(now, 'yyyy-MM-dd');
  const nowMin = minutesNow(now);
  const [modal, setModal] = useState<{ block?: TimeBlock; draft?: TimeBlockDraft } | null>(null);
  const [scheduleModal, setScheduleModal] = useState<ScheduleItem | null>(null);

  // 블록에 연결된 할 일은 보관한 카테고리·하위카테고리 것이어도 찾아야 완료·제목·색이 맞음
  const todosById = useMemo(() => new Map(allTodos.map(t => [t.id, t])), [allTodos]);
  const categoriesById = useMemo(() => new Map(categories.map(c => [c.id, c])), [categories]);

  // 어젯밤 시작해 자정을 넘긴 블록의 오늘 부분도 같이 보여줌 (times: 블록의 실제 시작·끝 시각)
  const items = useMemo(() => timeblocks
    .flatMap(block => {
      const head = getBlockSpan(block);
      const times = `${formatMinutes(head.startMin)} – ${formatMinutes(head.overflowMin ? head.overflowMin % DAY_MINUTES : head.endMin)}`;
      return getBlockSpans(block).map(span => ({ block, span, times }));
    })
    .filter(({ span }) => span.dateKey === todayKey), [timeblocks, todayKey]);

  // 블록 말고도 시간이 정해진 오늘 할 일·일정을 같이 보여줌 (점선)
  const agendaItems = useMemo<AgendaTimed[]>(
    () => buildAgenda([todayKey], { todos, schedules, ddays, timeblocks, categories, todayKey }).get(todayKey)?.timed ?? [],
    [todayKey, todos, schedules, ddays, timeblocks, categories],
  );
  // 지금/다음 표시와 범위 계산은 블록과 할 일·일정을 모두 보고 정함
  const entries = [
    ...items.map(({ block, span }) => ({ id: block.id, startMin: span.startMin, endMin: span.endMin, title: blockTitle(block, todosById) })),
    ...agendaItems.map(item => ({ id: item.key, startMin: item.startMin, endMin: item.endMin, title: item.title })),
  ].sort((a, b) => a.startMin - b.startMin);

  const current = entries.find(e => e.startMin <= nowMin && nowMin < e.endMin);
  const next = entries.find(e => e.startMin > nowMin);
  const ownItems = items.filter(({ span }) => !span.tail); // 개수는 오늘 시작한 블록만
  const doneCount = ownItems.filter(({ block }) => blockDone(block, todosById)).length;

  // 보여줄 시간 범위: 오늘 블록들(과 지금 시각)을 감싸는 정각 단위, 최소 8시간
  // 하루 전체(0~24시)를 그려두고, 창을 열 때 지금 시각 앞뒤 3시간이 보이도록 스크롤
  const rangeStart = 0;
  const rangeEnd = DAY_MINUTES;
  const hours: number[] = [];
  for (let m = rangeStart; m < rangeEnd; m += 60) hours.push(m / 60);

  const layout = layoutOverlaps(entries);
  // 세로 위치(시각)와 가로 위치(겹치는 블록끼리 나란히)
  function place(id: string, startMin: number, endMin: number): React.CSSProperties {
    const { col, cols } = layout.get(id) ?? { col: 0, cols: 1 };
    const top = (clamp(startMin, rangeStart, rangeEnd) - rangeStart) * MIN_PX;
    const height = Math.max(20, (clamp(endMin, rangeStart, rangeEnd) - clamp(startMin, rangeStart, rangeEnd)) * MIN_PX - 2);
    return {
      top: top + 1,
      height,
      left: `calc(${LABEL_PX}px + (100% - ${LABEL_PX + 2}px) * ${col / cols})`,
      width: `calc((100% - ${LABEL_PX + 2}px) / ${cols} - 3px)`,
    };
  }

  // 처음 열 때 지금 시각 앞뒤 3시간이 보이도록 스크롤 (예: 15시 → 12시~18시)
  const scrollRef = useRef<HTMLDivElement>(null);
  // 홈에서 접어 둘 수 있음 (접으면 지금/다음 한 줄만)
  const [collapsed, toggleCollapsed] = useCollapsed('home-timebox');
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || collapsed) return;
    el.scrollTop = Math.max(0, (minutesNow(new Date()) - (VISIBLE_HOURS / 2) * 60) * MIN_PX);
  }, [collapsed]);

  function addBlockAt(fromMin: number) {
    const startMin = findFreeSlot(entries.map(e => ({ dateKey: todayKey, startMin: e.startMin, endMin: e.endMin })), fromMin, DEFAULT_BLOCK_MINUTES);
    setModal({ draft: { dateKey: todayKey, startMin, endMin: Math.min(DAY_MINUTES, startMin + DEFAULT_BLOCK_MINUTES) } });
  }
  function addBlock() { addBlockAt(nowMin); }

  const statusText = current
    ? { label: '지금', title: current.title, time: `~${formatMinutes(current.endMin)}` }
    : next
      ? { label: '다음', title: next.title, time: formatMinutes(next.startMin) }
      : null;

  return (
    <section className="flex-shrink-0 rounded-xl surface px-4 pt-3 pb-3.5" aria-label="오늘 타임박스">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 mb-2.5">
        <div className="flex items-center gap-2 flex-shrink-0">
          <Timer size={15} className="text-leaf-600 dark:text-leaf-400 flex-shrink-0" />
          <button onClick={() => setCurrentScreen('timebox')}
            className="text-13px font-semibold whitespace-nowrap text-gray-900 dark:text-white hover:text-leaf-700 dark:hover:text-leaf-300 transition-colors">
            오늘 타임박스
          </button>
          <HelpTip text={GUIDES.timebox} label="오늘 타임박스" />
          {ownItems.length > 0 && <span className="count-pill">{doneCount}/{ownItems.length}</span>}
        </div>
        <div className="order-last basis-full min-w-0">
          {statusText && (
            <p className="min-w-0 flex items-center gap-1.5 text-12.5px">
              <span className={`flex-shrink-0 text-10.5px font-bold px-1.5 py-px rounded ${
                current ? 'bg-leaf-600 text-white' : 'bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400'
              }`}>
                {statusText.label}
              </span>
              <span className="truncate text-gray-800 dark:text-gray-200">{statusText.title}</span>
              <span className="flex-shrink-0 tabular-nums text-gray-500 dark:text-gray-400">{statusText.time}</span>
            </p>
          )}
        </div>
        <div className="flex items-center gap-0.5 -mr-1.5 flex-shrink-0 ml-auto">
          <button onClick={addBlock} aria-label="타임박스 추가" title="타임박스 추가" className="btn-icon w-7 h-7">
            <Plus size={15} />
          </button>
          <button onClick={() => setCurrentScreen('timebox')} aria-label="주간 타임박스 열기" title="주간 타임박스 열기" className="btn-icon w-7 h-7">
            <ChevronRight size={16} />
          </button>
          <button onClick={toggleCollapsed} aria-label={collapsed ? '오늘 타임박스 펼치기' : '오늘 타임박스 접기'} aria-expanded={!collapsed}
            title={collapsed ? '펼치기' : '접기'} className="btn-icon w-7 h-7">
            <ChevronDown size={16} className={`transition-transform ${collapsed ? '-rotate-90' : ''}`} />
          </button>
        </div>
      </div>

        <div ref={scrollRef} className={`overflow-y-auto scrollbar-thin -mx-1 px-1 pt-2 pb-1 ${collapsed ? 'hidden' : ''}`} style={{ height: VISIBLE_HOURS * HOUR_PX + 12 }}>
          <div className="relative" style={{ height: hours.length * HOUR_PX }}>
            {/* 시간 눈금: 빈 칸을 누르면 그 시각에 블록 추가 */}
            {hours.map((h, i) => (
              <button key={h} onClick={() => addBlockAt(h * 60)} aria-label={`${h}시에 타임박스 추가`}
                className="group absolute inset-x-0 flex items-start text-left hover:bg-leaf-50/50 dark:hover:bg-leaf-900/10 transition-colors"
                style={{ top: i * HOUR_PX, height: HOUR_PX }}>
                <span className="w-10 flex-shrink-0 -mt-[7px] pr-2 text-right text-10.5px tabular-nums text-gray-500 dark:text-gray-400">
                  {h}시
                </span>
                <span className={`flex-1 h-full ${i > 0 ? 'border-t border-gray-100 dark:border-gray-800' : ''}`} />
              </button>
            ))}
            {items.map(({ block, span, times }) => {
              const color = blockColor(block, todosById, categoriesById);
              const done = blockDone(block, todosById);
              const isNow = span.startMin <= nowMin && nowMin < span.endMin;
              const title = blockTitle(block, todosById);
              return (
                <button
                  key={block.id}
                  onClick={() => setModal({ block })}
                  title={`${times} ${title}`}
                  className={`absolute rounded-md px-2 py-1 text-left overflow-hidden transition-opacity hover:opacity-100 ${
                    span.endMin <= nowMin && !isNow ? 'opacity-55' : ''
                  }`}
                  style={{
                    ...place(block.id, span.startMin, span.endMin),
                    backgroundColor: `${color}${done ? '1c' : '33'}`,
                    borderLeft: `3px solid ${color}`,
                    boxShadow: isNow ? `0 0 0 1.5px ${color}` : undefined,
                  }}
                >
                  <span className={`block truncate text-12px leading-tight font-semibold text-gray-900 dark:text-white ${done ? 'line-through decoration-gray-500/70' : ''}`}>
                    {title}
                  </span>
                  {(span.endMin - span.startMin) * MIN_PX >= 34 && (
                    <span className="block truncate text-10.5px tabular-nums text-gray-600 dark:text-gray-300">
                      {times}
                    </span>
                  )}
                </button>
              );
            })}
            {agendaItems.map(item => {
              const isNow = item.startMin <= nowMin && nowMin < item.endMin;
              const kindLabel = item.kind === 'todo' ? '할 일' : '일정';
              return (
                <button
                  key={item.key}
                  onClick={() => {
                    if (item.kind === 'todo') setModal({ draft: { dateKey: todayKey, startMin: item.startMin, endMin: item.endMin, todoId: item.todo.id } });
                    else setScheduleModal(item.schedule);
                  }}
                  title={`${formatMinutes(item.startMin)} ${kindLabel} · ${item.title}`}
                  className={`absolute rounded-md px-2 py-1 text-left overflow-hidden border border-dashed transition-opacity hover:opacity-100 ${
                    item.endMin <= nowMin && !isNow ? 'opacity-55' : ''
                  }`}
                  style={{
                    ...place(item.key, item.startMin, item.endMin),
                    backgroundColor: `${item.color}${item.done ? '0d' : '17'}`,
                    borderColor: `${item.color}99`,
                    borderLeft: `3px solid ${item.color}`,
                  }}
                >
                  <span className={`block truncate text-12px leading-tight font-medium text-gray-800 dark:text-gray-100 ${item.done ? 'line-through decoration-gray-500/70' : ''}`}>
                    {item.title}
                  </span>
                  {(item.endMin - item.startMin) * MIN_PX >= 34 && (
                    <span className="block truncate text-10.5px tabular-nums text-gray-500 dark:text-gray-400">{formatMinutes(item.startMin)} · {kindLabel}</span>
                  )}
                </button>
              );
            })}
            {nowMin >= rangeStart && nowMin <= rangeEnd && (
              <div className="absolute right-0 h-[1.5px] bg-red-500 pointer-events-none" style={{ left: LABEL_PX - 4, top: (nowMin - rangeStart) * MIN_PX }} aria-hidden>
                <div className="absolute -left-[3px] -top-[3px] w-[7.5px] h-[7.5px] rounded-full bg-red-500" />
              </div>
            )}
          </div>
        </div>

      {scheduleModal && <ScheduleModal schedule={scheduleModal} onClose={() => setScheduleModal(null)} />}
      {modal && <TimeBlockModal block={modal.block} draft={modal.draft} onClose={() => setModal(null)} />}
    </section>
  );
}
