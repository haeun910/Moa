import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { closeQuickAdd, openQuickAdd, subscribeQuickAdd } from '../../lib/quickAddStore';
import type { QuickAddRequest } from '../../lib/quickAddStore';
import QuickAddSheet from './QuickAddSheet';

// 빠른 추가 시트를 띄우는 자리 (Layout에 하나)
export default function QuickAddHost() {
  const [request, setRequest] = useState<QuickAddRequest | null>(null);
  // 폰·태블릿 세로 화면(아래 탭이 보이는 너비)에서만. 넓은 화면은 예전 화면 그대로
  const desktop = useMediaQuery('(min-width: 1024px)');
  useEffect(() => subscribeQuickAdd(setRequest), []);
  // 창을 넓혀 컴퓨터 화면이 되면 시트를 닫음
  useEffect(() => { if (desktop) closeQuickAdd(); }, [desktop]);
  if (!request || desktop) return null;
  return <QuickAddSheet request={request} onClose={closeQuickAdd} />;
}

// 화면 오른쪽 아래의 + 버튼 (아래 탭 바로 위)
export function QuickAddFab({ date }: { date?: string | null }) {
  return (
    <button type="button" onClick={() => openQuickAdd({ date: date ?? null })} aria-label="추가"
      className="lg:hidden fixed right-[18px] bottom-[calc(78px+env(safe-area-inset-bottom))] z-30 w-14 h-14 rounded-[18px] bg-leaf-600 active:bg-leaf-700 text-white flex items-center justify-center shadow-[0_10px_24px_-8px_rgba(48,64,16,0.55)] active:scale-95 transition-transform">
      <Plus size={26} strokeWidth={2.4} />
    </button>
  );
}
