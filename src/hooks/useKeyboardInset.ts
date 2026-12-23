import { useEffect, useState } from 'react';

// 화면 키보드가 가린 높이(px). 아래에 붙은 시트를 키보드 바로 위로 올릴 때 씀.
// 아이폰·안드로이드 모두 키보드가 올라와도 화면(layout viewport) 높이는 그대로라서,
// 보이는 영역(visualViewport)과의 차이를 직접 잼
export function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      const hidden = window.innerHeight - vv.height - vv.offsetTop;
      // 주소창이 접히고 펴질 때 생기는 작은 차이는 키보드로 보지 않음
      setInset(hidden > 80 ? Math.round(hidden) : 0);
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, []);
  return inset;
}
