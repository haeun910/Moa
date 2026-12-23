import { useRef, useState } from 'react';
import type React from 'react';

// 시트 손잡이를 아래로 끌어 닫기. handle은 손잡이 영역에, style은 시트 본체에 붙임
export function useDragToClose(onClose: () => void, threshold = 80) {
  const start = useRef<{ y: number; id: number } | null>(null);
  const [offset, setOffset] = useState(0);
  const [active, setActive] = useState(false);

  const handle = {
    onPointerDown(e: React.PointerEvent<HTMLElement>) {
      start.current = { y: e.clientY, id: e.pointerId };
      e.currentTarget.setPointerCapture(e.pointerId);
      setActive(true);
    },
    onPointerMove(e: React.PointerEvent<HTMLElement>) {
      if (start.current?.id === e.pointerId) setOffset(Math.max(0, e.clientY - start.current.y));
    },
    onPointerUp(e: React.PointerEvent<HTMLElement>) {
      if (start.current?.id !== e.pointerId) return;
      start.current = null;
      setActive(false);
      if (offset > threshold) onClose();
      else setOffset(0);
    },
    onPointerCancel() {
      start.current = null;
      setActive(false);
      setOffset(0);
    },
  };
  const style: React.CSSProperties = {
    transform: offset ? `translateY(${offset}px)` : undefined,
    transition: active ? 'none' : 'transform 0.2s ease-out',
  };
  return { handle, style };
}
