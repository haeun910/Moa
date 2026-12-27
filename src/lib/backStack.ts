// 뒤로 가기(안드로이드 뒤로 버튼, 아이폰 가장자리 밀기, 브라우저 뒤로)로 맨 위 팝업 하나를 닫기.
//
// 팝업이 하나라도 떠 있는 동안 방문 기록에 "문지기" 칸을 딱 하나 끼워 둠. 뒤로 가기를 누르면
// 브라우저는 그 칸만 빠져나오고(앱은 그대로), 그때 맨 위 팝업을 닫음. 팝업이 더 남아 있으면 칸을 다시 끼움.
// 팝업마다 칸을 하나씩 넣지 않는 이유: 한 팝업을 닫으면서 다른 팝업을 여는 순간(같은 틱)에
// 기록을 빼고 넣는 순서가 브라우저마다 달라 어긋났고, 어긋나면 뒤로 가기가 앱 밖으로 나가 버림.
// 그래서 기록은 틱이 끝난 뒤에 "팝업이 있나 없나"만 보고 한 번에 맞춤.
type Close = () => void;

const layers: Close[] = [];
let guarded = false; // 문지기 칸이 들어가 있음
let leaving = false; // 우리가 부른 history.back()이 끝나기를 기다리는 중
let scheduled = false;
let listening = false;

const onGuard = () => !!(window.history.state as { moaLayer?: boolean } | null)?.moaLayer;

function pushGuard() {
  // 새로 고친 뒤처럼 이미 문지기 칸 위에 서 있으면 그 칸을 그대로 씀 (하나 더 끼우면 뒤로 가기를 한 번 더 눌러야 함)
  if (!onGuard()) window.history.pushState({ ...(window.history.state ?? {}), moaLayer: true }, '');
  guarded = true;
}

function reconcile() {
  scheduled = false;
  if (leaving) return; // 끝나면(onPop) 다시 맞춤
  const want = layers.length > 0;
  if (want && !guarded) {
    pushGuard();
  } else if (!want && guarded) {
    // 화면의 버튼으로 다 닫았으면 문지기 칸을 치움
    guarded = false;
    leaving = true;
    window.history.back();
  }
}

function schedule() {
  if (scheduled) return;
  scheduled = true;
  setTimeout(reconcile, 0);
}

function onPop() {
  if (leaving) {
    // 우리가 문지기 칸을 치운 것. 그 사이 새 팝업이 열렸으면 다시 끼움
    leaving = false;
    if (layers.length > 0) pushGuard();
    return;
  }
  if (!guarded) {
    // 팝업과 상관없는 이동. 다만 "앞으로"를 눌러 예전에 쓰고 남은 문지기 칸에 올라섰으면 도로 내려옴:
    // 그대로 두면 그다음 뒤로 가기 한 번이 아무 일도 하지 않음 (닫을 것이 없는 칸을 빠져나오기만 함)
    if (onGuard()) {
      leaving = true;
      window.history.back();
    }
    return;
  }
  guarded = false;
  const close = layers.pop();
  close?.();
  schedule();
}

// 팝업이 열릴 때 부르고, 돌려받은 함수는 팝업이 닫힐 때 부름
export function pushBackLayer(close: Close): () => void {
  if (typeof window === 'undefined') return () => {};
  if (!listening) {
    window.addEventListener('popstate', onPop);
    listening = true;
  }
  layers.push(close);
  // 문지기 칸은 미루지 않고 바로 끼움: 팝업이 뜨자마자 누른 뒤로 가기도 앱 밖으로 나가지 않게.
  // (치우는 쪽만 틱 뒤로 미룸. 치우는 중이면 그 일이 끝난 뒤 onPop에서 다시 맞춤)
  if (!guarded && !leaving) pushGuard();
  else schedule();
  return () => {
    const i = layers.lastIndexOf(close);
    if (i < 0) return; // 뒤로 가기로 이미 닫힌 팝업
    layers.splice(i, 1);
    schedule();
  };
}
