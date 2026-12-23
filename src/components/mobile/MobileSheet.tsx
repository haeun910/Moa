import { useEffect } from 'react';
import type React from 'react';
import { useEscapeKey } from '../../hooks/useEscapeKey';
import { useDragToClose } from '../../hooks/useDragToClose';

// 폰 화면의 아래 시트: 손잡이를 끌어 내리거나, 바깥을 누르거나, 뒤로 가기로 닫음
export default function MobileSheet({ label, onClose, children, footer, layer = 'z-[66]', height = 'max-h-[88dvh]' }: {
  label: string; // 화면 읽기 프로그램에 알려 줄 시트 이름
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode; // 스크롤과 상관없이 아래에 붙는 영역
  layer?: string; // 겹치는 순서 (다른 팝업 아래에 깔려야 하는 시트는 낮게)
  height?: string;
}) {
  useEscapeKey(onClose);
  const { handle, style } = useDragToClose(onClose);

  // 시트가 떠 있는 동안 뒤 화면이 같이 밀리지 않게
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);

  return (
    <div className={`fixed inset-0 ${layer} flex items-end justify-center bg-gray-950/45 animate-fade-in`}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={label} style={style}
        className={`relative w-full max-w-lg flex flex-col bg-white dark:bg-gray-900 rounded-t-3xl shadow-2xl animate-slide-in-bottom motion-reduce:animate-none ${height}`}>
        <div className="flex-shrink-0 flex justify-center pt-2 pb-2 touch-none cursor-grab" aria-hidden {...handle}>
          <span className="w-10 h-[5px] rounded-full bg-gray-300 dark:bg-gray-700" />
        </div>
        {/* 손잡이를 끌 수 없는 사람(화면 읽기 프로그램·키보드)을 위한 닫기 */}
        <button type="button" onClick={onClose} className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:right-3 focus:px-3 focus:py-1.5 focus:rounded-lg focus:bg-gray-900 focus:text-white focus:text-sm">닫기</button>
        <div className={`flex-1 min-h-0 overflow-y-auto overscroll-contain ${footer ? '' : 'pb-[max(12px,env(safe-area-inset-bottom))]'}`}>{children}</div>
        {footer && <div className="flex-shrink-0 pb-[max(12px,env(safe-area-inset-bottom))]">{footer}</div>}
      </div>
    </div>
  );
}
