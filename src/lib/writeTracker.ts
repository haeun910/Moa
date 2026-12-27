// 이 기기가 서버에 보낸 변경을 기억해 두는 곳. 두 가지에 씀.
//
// 1) 내가 한 변경의 "되돌아온 알림" 건너뛰기
//    서버는 바뀐 줄을 실시간으로 모든 내 기기에 알려 주는데, 바꾼 기기 자신에게도 옴.
//    예전에는 그때마다 그 종류의 데이터 전체를 다시 받았음 (할 일 2,000개면 체크 한 번에 2,000개).
//    보낸 줄의 id 를 세어 두었다가 같은 id 의 알림이 오면 "내 것"으로 보고 다시 받지 않음.
//    - id 를 알 수 있는 요청만 셈: 한 줄 추가(POST), id 로 고르는 수정(PATCH ?id=eq. / ?id=in.)
//    - 반복 묶음 수정, 순서 바꾸기처럼 id 를 모르는 요청은 세지 않음 → 알림이 오면 예전처럼 다시 받음
//    - 센 것보다 알림이 더 오면(다른 기기가 같은 줄을 바꿈) 남는 알림은 다시 받기로 이어짐
//
// 2) 삭제를 내 다른 기기에 알리기
//    삭제 알림은 서버가 사용자별로 걸러 주지 못해서(Supabase 제약) 실시간 구독에서 뺐음.
//    대신 삭제 요청이 성공하면 여기서 알려 주고, AppContext 가 내 계정 채널로 "이 표에서 지웠음"을 보냄.

export interface WriteInfo {
  table: string;
  method: 'POST' | 'PATCH' | 'DELETE';
  ids: string[] | null; // 되돌아올 알림의 줄 id (알 수 없으면 null)
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// 알림은 보통 1초 안에 옴. 끝내 안 오는 경우(바뀐 줄이 없던 수정 등)에 셈이 남아 다른 기기의 변경을 가리지 않게 금방 잊음
const EXPECT_MS = 5000;

function idsFromFilter(value: string | null): string[] | null {
  if (!value) return null;
  const eq = /^eq\.(.+)$/.exec(value);
  if (eq) return UUID.test(eq[1]) ? [eq[1].toLowerCase()] : null;
  const list = /^in\.\((.+)\)$/.exec(value);
  if (!list) return null;
  const ids = list[1].split(',').map(s => s.replace(/^"|"$/g, '').toLowerCase());
  return ids.every(id => UUID.test(id)) ? ids : null;
}

function idsFromBody(body: string | null): string[] | null {
  if (!body) return null;
  let parsed: unknown;
  try { parsed = JSON.parse(body); } catch { return null; }
  const rows = Array.isArray(parsed) ? parsed : [parsed];
  const ids: string[] = [];
  for (const row of rows) {
    const id = row && typeof row === 'object' ? (row as { id?: unknown }).id : null;
    if (typeof id !== 'string' || !UUID.test(id)) return null;
    ids.push(id.toLowerCase());
  }
  return ids.length ? ids : null;
}

// 요청 하나가 어느 표의 어떤 줄을 바꾸는지. 내 데이터 표의 추가·수정·삭제가 아니면 null
export function describeWrite(url: string, method: string, body: string | null): WriteInfo | null {
  let parsed: URL;
  try { parsed = new URL(url); } catch { return null; }
  const m = /\/rest\/v1\/([A-Za-z0-9_]+)$/.exec(parsed.pathname);
  if (!m) return null;
  const table = m[1];
  if (method === 'DELETE') return { table, method, ids: null };
  if (method === 'PATCH') return { table, method, ids: idsFromFilter(parsed.searchParams.get('id')) };
  if (method === 'POST') {
    // 있으면 건너뛰는 추가(on_conflict)는 줄마다 알림이 올지 알 수 없어서 세지 않음
    return { table, method, ids: parsed.searchParams.has('on_conflict') ? null : idsFromBody(body) };
  }
  return null;
}

const expected = new Map<string, { count: number; until: number }>();
const keyOf = (table: string, id: string) => `${table}:${id.toLowerCase()}`;

// 요청을 보내기 직전에 부름
export function expectEchoes(info: WriteInfo, now = Date.now()) {
  if (info.method === 'DELETE' || !info.ids) return;
  for (const id of info.ids) {
    const key = keyOf(info.table, id);
    const entry = expected.get(key);
    expected.set(key, { count: (entry && entry.until > now ? entry.count : 0) + 1, until: now + EXPECT_MS });
  }
  // 잊을 때가 지난 것 정리 (드물게만)
  if (expected.size > 500) for (const [key, entry] of expected) if (entry.until <= now) expected.delete(key);
}

// 요청이 실패했으면(서버가 거절, 연결 끊김) 알림도 오지 않으므로 셈을 되돌림
export function cancelEchoes(info: WriteInfo) {
  if (info.method === 'DELETE' || !info.ids) return;
  for (const id of info.ids) {
    const key = keyOf(info.table, id);
    const entry = expected.get(key);
    if (!entry) continue;
    if (entry.count <= 1) expected.delete(key);
    else entry.count--;
  }
}

// 실시간 알림이 왔을 때: 내가 보낸 변경의 알림이면 true (한 번 쓰면 셈이 줄어듦)
export function consumeEcho(table: string, id: string, now = Date.now()): boolean {
  const key = keyOf(table, id);
  const entry = expected.get(key);
  if (!entry) return false;
  if (entry.until <= now) { expected.delete(key); return false; }
  if (entry.count <= 1) expected.delete(key);
  else entry.count--;
  return true;
}

type DeleteListener = (table: string) => void;
const deleteListeners = new Set<DeleteListener>();

export function onOwnDelete(listener: DeleteListener): () => void {
  deleteListeners.add(listener);
  return () => { deleteListeners.delete(listener); };
}

// 요청이 끝난 뒤에 부름 (ok = 서버가 받아들임)
export function settleWrite(info: WriteInfo, ok: boolean) {
  if (!ok) { cancelEchoes(info); return; }
  if (info.method === 'DELETE') for (const l of deleteListeners) l(info.table);
}

// 테스트용
export function __resetWriteTrackerForTest() {
  expected.clear();
  deleteListeners.clear();
}
