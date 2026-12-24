// 서버 줄의 "지문": 화면에 보이는 것과 상관없는 칸을 뺀 내용을 짧은 숫자로 줄인 것.
// 알림 서버가 "보냄" 표시(notified_at)만 바꿔도 실시간 알림이 오는데, 그때마다 전체를 다시 받지 않으려고
// 마지막으로 받은 줄의 지문과 같으면(= 보이는 내용은 그대로) 건너뜀. 다르거나 모르는 줄이면 예전처럼 다시 받음.
type Row = Record<string, unknown>;

// 서버만 쓰는 칸: 알림을 보낸 시각, 알릴 시각(날짜·시간·알림 설정에서 계산됨)
const IGNORED = new Set(['notified_at', 'remind_at']);
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/;

// 시각은 표기가 달라도(2026-12-24T05:00:00+00:00 / 2026-12-24 05:00:00+00) 같은 값이면 같게
function normalize(value: unknown): unknown {
  if (typeof value === 'string' && TIMESTAMP.test(value)) {
    // "2026-12-24 05:00:00+00" 처럼 T 없이, 시간대가 시(+00)만 있는 표기도 읽을 수 있게 맞춤
    const ms = Date.parse(value.replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00'));
    return Number.isNaN(ms) ? value : ms;
  }
  return value ?? null;
}

// cyrb53: 빠르고 겹칠 일이 거의 없는 53비트 해시
function hash(text: string): number {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

export function rowSignature(row: Row): number {
  const keys = Object.keys(row).filter(k => !IGNORED.has(k)).sort();
  return hash(JSON.stringify(keys.map(k => [k, normalize(row[k])])));
}

const known = new Map<string, Map<string, number>>();

// 서버에서 받은 줄들을 기억. replace = 그 표를 통째로 다시 받았을 때 (지워진 줄의 지문을 남기지 않음)
export function rememberRows(table: string, rows: readonly object[], replace = true) {
  const map = replace ? new Map<string, number>() : known.get(table) ?? new Map<string, number>();
  for (const row of rows as readonly Row[]) if (typeof row.id === 'string') map.set(row.id, rowSignature(row));
  known.set(table, map);
}

// 실시간 알림으로 온 줄이 마지막으로 받은 것과 보이는 내용이 같은지
export function isKnownRow(table: string, row: Row): boolean {
  return typeof row.id === 'string' && known.get(table)?.get(row.id) === rowSignature(row);
}

export function forgetRows() {
  known.clear();
}
