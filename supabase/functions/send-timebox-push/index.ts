// 알림 발송 함수 (Supabase Edge Function, Deno) — 타임박스 + 할 일·일정 미리 알림
//
// 두 가지 방식으로 불립니다.
//  1) 1분마다 pg_cron이 호출 (헤더 x-cron-secret) → 지금 알려야 할 타임박스·할 일·일정을 찾아 각 사용자 기기로 웹 푸시 발송
//  2) 앱의 설정 > "테스트 알림 보내기" (로그인한 사용자의 JWT) → 그 사용자 기기들로 테스트 알림 발송
//
// 필요한 비밀값 (supabase secrets set ...):
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT(mailto:주소), CRON_SECRET
// SUPABASE_URL과 관리자 키(SUPABASE_SERVICE_ROLE_KEY 또는 새 방식의 SUPABASE_SECRET_KEYS)는 Supabase가 자동으로 넣어줍니다.
//
// 배포: supabase functions deploy send-timebox-push --no-verify-jwt
//  (cron 호출은 JWT 대신 CRON_SECRET으로 확인하고, 테스트 호출은 함수 안에서 직접 JWT를 확인함)

import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
// 관리자 키: 예전 방식(service_role) 키가 있으면 그걸, 새 API 키만 쓰는 프로젝트면 secret 키를 사용
function serviceKey(): string {
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (legacy) return legacy;
  try {
    const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}') as Record<string, string>;
    return keys.default ?? Object.values(keys)[0] ?? '';
  } catch {
    return '';
  }
}
const SERVICE_KEY = serviceKey();
const VAPID_PUBLIC_KEY = Deno.env.get('VAPID_PUBLIC_KEY') ?? '';
const VAPID_PRIVATE_KEY = Deno.env.get('VAPID_PRIVATE_KEY') ?? '';
const VAPID_SUBJECT = Deno.env.get('VAPID_SUBJECT') ?? 'mailto:admin@example.com';
const CRON_SECRET = Deno.env.get('CRON_SECRET') ?? '';

// 키가 없을 때 함수가 아예 안 켜지는(BOOT_ERROR) 대신 이유를 응답으로 돌려주도록, 키가 있을 때만 만듦
const admin = SERVICE_KEY ? createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } }) : null!;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

interface DueBlock {
  block_id: string;
  owner_id: string;
  block_title: string;
  block_start: string;
  block_end: string;
  block_remind: number;
}

interface DueItem {
  item_kind: 'todo' | 'schedule';
  item_id: string;
  owner_id: string;
  item_title: string;
  item_date: string;
  item_start: string | null;
  item_end: string | null;
  item_remind: number;
}

interface Subscription {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  time_zone: string | null;
}

interface PushPayload {
  title: string;
  body: string;
  tag: string;
  url: string;
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } });
}

function formatTime(iso: string, timeZone: string | null): string {
  return new Intl.DateTimeFormat('ko-KR', {
    hour: '2-digit', minute: '2-digit', hour12: false, timeZone: timeZone || 'Asia/Seoul',
  }).format(new Date(iso));
}

function durationLabel(startIso: string, endIso: string): string {
  const mins = Math.round((new Date(endIso).getTime() - new Date(startIso).getTime()) / 60000);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h && m) return `${h}시간 ${m}분`;
  if (h) return `${h}시간`;
  return `${m}분`;
}

function buildPayload(block: DueBlock, timeZone: string | null): PushPayload {
  const lead = block.block_remind > 0 ? `${block.block_remind}분 후 시작` : '지금 시작';
  return {
    title: `${lead} · ${block.block_title}`,
    body: `${formatTime(block.block_start, timeZone)} – ${formatTime(block.block_end, timeZone)} (${durationLabel(block.block_start, block.block_end)})`,
    tag: `timeblock-${block.block_id}`,
    url: '/?screen=timebox',
  };
}

// "10분 후", "1시간 30분 후", "내일", "3일 후"
function leadLabel(minutes: number): string {
  if (minutes <= 0) return '지금';
  if (minutes % 1440 === 0) return minutes === 1440 ? '내일' : `${minutes / 1440}일 후`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h && m) return `${h}시간 ${m}분 후`;
  if (h) return `${h}시간 후`;
  return `${m}분 후`;
}

const VALID_TIME = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

function buildItemPayload(item: DueItem): PushPayload {
  const what = item.item_kind === 'todo' ? '할 일' : '일정';
  const start = item.item_start && VALID_TIME.test(item.item_start) ? item.item_start : null;
  const end = start && item.item_end && VALID_TIME.test(item.item_end) && item.item_end > start ? item.item_end : null;
  let body: string;
  if (!start) {
    // 시간 없는 항목: 그날 오전 9시(0) 또는 전날 오전 9시(1440)
    body = item.item_remind >= 1440 ? `내일 ${what}이에요` : `오늘 ${what}이에요`;
  } else {
    const range = end ? `${start}~${end}` : start;
    const lead = leadLabel(item.item_remind);
    body = lead === '지금' ? `지금 시작 · ${range}` : lead === '내일' ? `내일 ${range}` : `${lead} 시작 · ${range}`;
  }
  return { title: item.item_title, body, tag: `${item.item_kind}-${item.item_id}`, url: '/?screen=today' };
}

// 알림 서비스(구글, 애플, 모질라, 마이크로소프트)의 주소로만 보냄.
// DB(028 마이그레이션)도 같은 규칙으로 막지만, 그 전에 등록된 줄이나 규칙이 빠진 경우에도 이 서버가 아무 주소로나 요청을 보내지 않게 한 번 더 확인함
const PUSH_HOSTS = ['fcm.googleapis.com', 'android.googleapis.com', 'updates.push.services.mozilla.com'];
const PUSH_HOST_SUFFIXES = ['.push.apple.com', '.notify.windows.com'];

function isAllowedEndpoint(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return false;
  const host = url.hostname.toLowerCase();
  return PUSH_HOSTS.includes(host) || PUSH_HOST_SUFFIXES.some(suffix => host.endsWith(suffix));
}

// 잠깐의 오류(알림 서비스가 바쁨·일시 장애·연결 끊김)는 다시 시도할 만함. 그 밖(권한·형식 오류)은 다시 보내도 같음
function isTransient(status: number | undefined): boolean {
  return status === undefined || status === 408 || status === 429 || status >= 500;
}

const RETRY_DELAYS_MS = [1000, 3000];
// 알림 서비스가 답을 주지 않을 때 한 건이 실행 시간을 붙잡지 않게 끊는 시간
const SEND_TIMEOUT_MS = 10_000;
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// 보내기. 기기가 구독을 해지했거나 만료됐으면(404/410) 구독 줄을 지우고, 잠깐의 오류는 두 번까지 다시 보냄.
// retryUntil 이 지나면 다시 보내지 않음 (알림 서비스가 통째로 멈췄을 때 재시도가 쌓여 실행 시간 한도를 넘기지 않게)
async function send(sub: Subscription, payload: PushPayload, retryUntil: number): Promise<boolean> {
  if (!isAllowedEndpoint(sub.endpoint)) {
    console.error('push skipped: endpoint is not a known push service', sub.id);
    return false;
  }
  for (let attempt = 0; ; attempt++) {
    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        JSON.stringify(payload),
        { TTL: 600, urgency: 'high', timeout: SEND_TIMEOUT_MS },
      );
      return true;
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        await admin.from('push_subscriptions').delete().eq('id', sub.id);
        return false;
      }
      if (isTransient(status) && attempt < RETRY_DELAYS_MS.length && Date.now() < retryUntil) {
        await sleep(RETRY_DELAYS_MS[attempt]);
        continue;
      }
      console.error('push failed', status, (err as Error).message);
      return false;
    }
  }
}

// 보낼 것 하나: 어느 알림(표와 id)의 것인지 함께 둠. 시간 한도로 시작하지 못한 알림을 다시 대기시킬 때 씀
type ReminderTable = 'timeblocks' | 'todos' | 'schedules';
interface SendJob {
  table: ReminderTable;
  id: string;
  run: () => Promise<boolean>;
}

// 한꺼번에 너무 많이 보내지 않도록 동시에 보내는 수를 제한
const SEND_CONCURRENCY = 25;
// stopAt 이 지나면 남은 일은 시작하지 않고 끝냄: 실행 시간 한도에 걸려 중간에 끊기면 무엇을 못 보냈는지도 남지 않음.
// started = 시작한 일의 수 (jobs 의 앞에서부터 차례로 시작하므로, 그 뒤쪽은 시작하지 못한 것)
async function runPool(jobs: SendJob[], stopAt: number): Promise<{ sent: number; started: number }> {
  let next = 0;
  let sent = 0;
  async function worker() {
    while (next < jobs.length && Date.now() < stopAt) {
      const job = jobs[next++];
      if (await job.run()) sent++;
    }
  }
  await Promise.all(Array.from({ length: Math.min(SEND_CONCURRENCY, jobs.length) }, worker));
  return { sent, started: next };
}

// 시간 한도 때문에 한 기기에도 보내기를 시작하지 못한 알림은 "보냄" 표시를 지워 다음 실행(1분 뒤)이 다시 가져가게 함.
// 가져오는 순간 "보냄"으로 표시되므로, 그대로 두면 그 알림은 영영 가지 않음.
// 일부 기기에 이미 보내기 시작한 알림은 그대로 둠 (다시 대기시키면 받은 기기에 한 번 더 감).
// 알림 시각에서 10분이 지나면 대상에서 빠지므로 끝없이 되풀이되지는 않음
const REQUEUE_CHUNK = 100;
async function requeueUnstarted(jobs: SendJob[], started: number): Promise<number> {
  const key = (job: SendJob) => `${job.table}:${job.id}`;
  const begun = new Set(jobs.slice(0, started).map(key));
  const idsByTable = new Map<ReminderTable, Set<string>>();
  for (const job of jobs.slice(started)) {
    if (begun.has(key(job))) continue;
    const ids = idsByTable.get(job.table);
    if (ids) ids.add(job.id);
    else idsByTable.set(job.table, new Set([job.id]));
  }
  let requeued = 0;
  for (const [table, idSet] of idsByTable) {
    const ids = [...idSet];
    for (let i = 0; i < ids.length; i += REQUEUE_CHUNK) {
      const chunk = ids.slice(i, i + REQUEUE_CHUNK);
      const { error } = await admin.from(table).update({ notified_at: null }).in('id', chunk);
      if (error) console.error(`requeue failed (${table})`, error.message);
      else requeued += chunk.length;
    }
  }
  return requeued;
}

async function fetchSubscriptions(userIds: string[]): Promise<Subscription[]> {
  if (userIds.length === 0) return [];
  const { data, error } = await admin
    .from('push_subscriptions')
    .select('id, user_id, endpoint, p256dh, auth, time_zone')
    .in('user_id', userIds);
  if (error) throw error;
  return data ?? [];
}

// 알림을 가져오는 함수 부르기. 한 번에 CLAIM_BATCH 개까지만 달라고 하되,
// 028 마이그레이션 전의 함수는 개수를 받지 않으므로 그때는 예전처럼 인자 없이 부름
let claimTakesLimit = true;
async function claimRpc(fn: string) {
  if (claimTakesLimit) {
    const res = await admin.rpc(fn, { p_limit: CLAIM_BATCH });
    const missing = res.error && (res.error.code === 'PGRST202' || /could not find the function/i.test(res.error.message ?? ''));
    if (!missing) return res;
    claimTakesLimit = false;
  }
  return await admin.rpc(fn);
}

async function claimDueBlocks(): Promise<DueBlock[]> {
  const { data, error } = await claimRpc('claim_due_timeblock_reminders');
  if (error) throw error;
  return (data ?? []) as DueBlock[];
}

// 할 일·일정 알림 (025 마이그레이션 전이면 함수가 없으므로 타임박스 알림만 보내고 넘어감)
async function claimDueItems(): Promise<DueItem[]> {
  const { data, error } = await claimRpc('claim_due_item_reminders');
  if (error) {
    console.error('claim_due_item_reminders failed', error.message);
    return [];
  }
  return (data ?? []) as DueItem[];
}

// 한 번에 가져오는 묶음 크기와, 한 번 실행에서 쓰는 시간.
// 가져오는 순간 "보냄"으로 표시되므로, 가져온 묶음은 이 실행 안에 다 보내야 함. 그래서 묶음을 작게 잡고
// (알림 서비스가 느려도 묶음 하나는 실행 시간 한도 안에 끝나도록), 묶음 사이에서만 시간을 확인해 멈춤.
// 다음 실행(1분 뒤)과 겹치지 않게 40초가 지나면 새 묶음을 가져오지 않고, 남은 알림은 다음 실행이 이어서 보냄 (10분 안의 알림은 계속 대상)
const CLAIM_BATCH = 200;
const RUN_BUDGET_MS = 40_000;
// 그래도 이 시간을 넘기면 남은 것을 보내지 않고 끝냄 (Edge Function 실행 시간 한도 150초보다 앞). 못 보낸 수를 기록으로 남기고,
// 시작하지 못한 알림은 다음 실행이 다시 가져가도록 되돌려 놓음 (requeueUnstarted)
const HARD_STOP_MS = 100_000;

async function runDueReminders() {
  const startedAt = Date.now();
  const retryUntil = startedAt + RUN_BUDGET_MS;
  let due = 0;
  let sent = 0;
  let requeued = 0;
  for (;;) {
    const [blocks, items] = await Promise.all([claimDueBlocks(), claimDueItems()]);
    if (blocks.length === 0 && items.length === 0) break;
    due += blocks.length + items.length;

    const owners = [...new Set([...blocks.map(b => b.owner_id), ...items.map(i => i.owner_id)])];
    const byUser = new Map<string, Subscription[]>();
    for (const sub of await fetchSubscriptions(owners)) {
      const list = byUser.get(sub.user_id);
      if (list) list.push(sub);
      else byUser.set(sub.user_id, [sub]);
    }
    const jobs: SendJob[] = [];
    for (const block of blocks) {
      for (const sub of byUser.get(block.owner_id) ?? []) {
        jobs.push({ table: 'timeblocks', id: block.block_id, run: () => send(sub, buildPayload(block, sub.time_zone), retryUntil) });
      }
    }
    for (const item of items) {
      const payload = buildItemPayload(item);
      const table: ReminderTable = item.item_kind === 'schedule' ? 'schedules' : 'todos';
      for (const sub of byUser.get(item.owner_id) ?? []) jobs.push({ table, id: item.item_id, run: () => send(sub, payload, retryUntil) });
    }
    const result = await runPool(jobs, startedAt + HARD_STOP_MS);
    sent += result.sent;
    if (result.started < jobs.length) {
      const back = await requeueUnstarted(jobs, result.started);
      requeued += back;
      console.error(`push run stopped at the time limit: ${jobs.length - result.started} of ${jobs.length} sends in this batch were not attempted, ${back} reminders put back for the next run`);
      break;
    }

    // 묶음이 꽉 차지 않았으면 더 남은 것이 없음. 꽉 찼으면 시간이 남는 동안 이어서 가져옴
    const full = blocks.length >= CLAIM_BATCH || items.length >= CLAIM_BATCH;
    if (!full || Date.now() - startedAt > RUN_BUDGET_MS) break;
  }
  return { due, sent, requeued };
}

async function runTest(req: Request) {
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: { user }, error } = await admin.auth.getUser(jwt);
  if (error || !user) return json({ error: 'unauthorized' }, 401);

  // 테스트 알림은 10초에 한 번, 하루 30번까지 (028 마이그레이션 전이면 함수가 없으므로 제한 없이 보냄)
  const { data: allowed, error: limitError } = await admin.rpc('claim_push_test', { p_user_id: user.id });
  if (limitError) console.error('claim_push_test failed', limitError.message);
  else if (allowed === 'wait') return json({ error: 'too_soon' }, 429);
  else if (allowed === 'daily') return json({ error: 'daily_limit' }, 429);

  const subs = await fetchSubscriptions([user.id]);
  if (subs.length === 0) return json({ sent: 0, devices: 0 });
  const retryUntil = Date.now() + 5000;
  const results = await Promise.all(subs.map(sub => send(sub, {
    title: '모아 알림 테스트',
    body: '이렇게 할 일 · 일정 · 타임박스 시간에 맞춰 알려드려요.',
    tag: 'moa-test',
    url: '/?screen=timebox',
  }, retryUntil)));
  return json({ sent: results.filter(Boolean).length, devices: subs.length });
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);
  if (!SERVICE_KEY) return json({ error: 'service key not found (SUPABASE_SERVICE_ROLE_KEY / SUPABASE_SECRET_KEYS)' }, 500);
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) return json({ error: 'VAPID keys are not configured' }, 500);
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

  try {
    if (CRON_SECRET && req.headers.get('x-cron-secret') === CRON_SECRET) {
      return json(await runDueReminders());
    }
    return await runTest(req);
  } catch (err) {
    console.error(err);
    return json({ error: (err as Error).message }, 500);
  }
});
