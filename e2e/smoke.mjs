// ============================================================
// 화면 스모크 테스트 (Playwright, 실제 Supabase 없이)
//
// 1) 로그인 전: 소개(랜딩) 화면과 로그인 화면이 오류 없이 뜨는지
// 2) 로그인 후: 할 일이 1,000개를 넘어도 끝까지 불러오는지 (Supabase API를 흉내 내서 2,345개를 돌려줌)
// 3) 타임박스 반복: 매주 고정 블록을 만들면 회차마다 블록이 같은 묶음(series_id)으로 저장되는지
// 4) 타임박스 연동: 시간이 정해진 오늘 할 일·일정(끝 시간 길이대로), 여러 날 일정, D-Day가 타임박스에 보이는지
// 5) 홈: 오늘 요약(카테고리별 할 일·일정·D-Day)이 보이고, "달력" 메뉴로 월 달력이 열리는지
// 6) 설정: 끈 기능(타임박스)은 메뉴·홈에서 빠지고, 공휴일(한글날)이 홈과 달력에 보이는지
// 7~8) 폰 하단 메뉴·핵심만 남긴 홈·달력(요일 줄 고정)·날짜 팝업, 태블릿 타임박스 끌어 옮기기
// 9) 검색(Ctrl+K, 초성)으로 메모를 찾아 열고, 마크다운 링크·체크리스트가 동작하는지
// 10) 오프라인: 끊긴 상태에서 체크·추가해도 화면에 남고, 다시 연결되면 순서대로 저장되는지
// 11) 밀린 할 일: 반복 할 일은 가장 최근 한 번만 보이고 '안 하기'가 저장되는지
// 12) 월 달력 칸: 칸이 넉넉하면 4줄보다 많이 보이고, 숨긴 카테고리 할 일은 칸에서도 빠지며, 묶음에 끝낸 개수가 보이는지
// 13) PC 미니 창: 사이드바 "미니 창"으로 오늘 할 일 창이 뜨고, 거기서 체크·추가하면 본 창과 저장에 같이 반영되는지, 눌러서 미니 창 안에서 편집되는지
// 14) 달력 할 일 배치: 저장소 할 일을 날짜 칸으로 끌어다 놓기·눌러서 놓기·되돌리기가 저장되는지, 반복은 빠지는지, 좁은 화면에서는 숨는지
// 16) 미니 창: '안 하기'로 정리한 할 일의 체크 칸을 누르면 완료가 아니라 다시 할 일로 돌아오는지
// 18) 저장소: 입력칸은 + 누른 곳에만, 빈 하위 카테고리·카테고리는 칩 한 줄, 칩으로 추가·끌어 옮기기, 묶음 안 순서 바꾸기
// 22) 비밀번호: 이메일로 전환해 비밀번호가 없는 계정은 현재 비밀번호 없이 처음 정하고, 보통 계정은 재설정 메일을 받을 수 있는지. 빠른 추가는 닫았다 열어도 고르던 종류가 남는지
// 19) 폰: 뒤로 가기가 전 화면으로 가는지, 긴 메모가 쓰는 중에 스크롤되고 쓰자마자 새로 고쳐도 저장되는지
// 20) 설정 > 데이터 가져오기: 백업 파일에서 지금 계정에 없는 항목만 미리 보여주고 넣는지, 두 번째에는 넣을 것이 없는지
// 21) 타임박스: 자정을 넘는 블록(23:00 ~ 다음 날 00:30)을 만들 수 있고, 어제 시작한 블록이 오늘 칸에도 이어서 보이는지
//
// 실행: npm run test:e2e   (먼저 테스트용 빌드를 만들고 미리보기 서버를 띄움)
// ============================================================
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const PORT = 4179;
const BASE = `http://127.0.0.1:${PORT}`;
const SUPABASE = 'http://127.0.0.1:54321'; // 빌드할 때 넣은 가짜 주소 (package.json의 test:e2e)
const USER_ID = '00000000-0000-0000-0000-0000000000aa';
const TOTAL_TODOS = 2345;

function fail(msg) {
  console.error(`❌ ${msg}`);
  process.exitCode = 1;
}

function fakeJwt(payload) {
  const b64 = obj => Buffer.from(JSON.stringify(obj)).toString('base64url');
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(payload)}.signature`;
}

async function waitForServer(url, ms = 20000) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    try { if ((await fetch(url)).ok) return; } catch { /* 아직 안 뜸 */ }
    await new Promise(r => setTimeout(r, 200));
  }
  throw new Error(`server did not start: ${url}`);
}

// 가짜 Supabase REST API: todos는 TOTAL_TODOS개, 나머지는 빈 목록
async function mockSupabase(page, seen, settingsOverride = {}) {
  // 브라우저는 한국 시간으로 띄우므로 오늘 날짜도 한국 시간 기준 (UTC로 하면 오후 3시~자정 사이에 하루 어긋남)
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
  const todos = Array.from({ length: TOTAL_TODOS }, (_, i) => ({
    id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
    user_id: USER_ID, title: `할 일 ${i + 1}`, completed: false, category_id: i === TOTAL_TODOS - 1 ? 'cat-1' : null, subcategory_id: null,
    date: i === TOTAL_TODOS - 1 ? today : null, due_date: null, is_dday: false, start_time: i === TOTAL_TODOS - 1 ? '10:00' : null, notes: null,
    sort_order: i, series_id: null, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
  }));
  const categories = [{ id: 'cat-1', user_id: USER_ID, name: '공부', color: '#4F73A8', description: null, is_default: false, sort_order: 0, created_at: '2026-01-01T00:00:00Z' }];
  const notes = [{ id: 'note-1', user_id: USER_ID, title: '장보기 목록', content: '우유, 계란', folder_id: null, pinned: false, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-02T00:00:00Z' }];
  const shift = (days) => { const d = new Date(`${today}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };
  const schedules = [
    { id: 'sch-1', user_id: USER_ID, title: '치과 예약', date: today, start_time: '14:00', end_time: '15:30', notes: null, series_id: null, created_at: '2026-01-01T00:00:00Z' },
    { id: 'sch-2', user_id: USER_ID, title: '워크숍', date: shift(-1), end_date: shift(1), start_time: null, notes: null, series_id: null, created_at: '2026-01-01T00:00:00Z' },
  ];
  const ddays = [{ id: 'dd-1', user_id: USER_ID, title: '시험날', target_date: today, created_at: '2026-01-01T00:00:00Z' }];
  const settings = {
    user_id: USER_ID, theme: 'light', default_screen: 'today', notifications: false, list_sort_by: 'manual',
    hide_completed: false, hidden_category_ids: [], calendar_text_size: 'medium', updated_at: '2026-01-01T00:00:00Z',
    ...settingsOverride,
  };

  await page.route(`${SUPABASE}/**`, async route => {
    const url = new URL(route.request().url());
    const table = url.pathname.replace('/rest/v1/', '');
    const wantsObject = (route.request().headers()['accept'] ?? '').includes('vnd.pgrst.object');
    if (table === 'todos') {
      const offset = Number(url.searchParams.get('offset') ?? 0);
      const limit = Number(url.searchParams.get('limit') ?? 1000);
      seen.todoPages.push(offset);
      return route.fulfill({ json: todos.slice(offset, offset + limit) });
    }
    if (table === 'schedules' && route.request().method() === 'PATCH') {
      seen.scheduleUpdates?.push(`${url.searchParams.get('id')} ${route.request().postData()}`);
      return route.fulfill({ json: [] });
    }
    if (table === 'timeblocks' && route.request().method() === 'POST') {
      seen.timeblockInserts.push(JSON.parse(route.request().postData() ?? '[]'));
      return route.fulfill({ json: [] });
    }
    if (table === 'categories' && route.request().method() === 'GET') return route.fulfill({ json: categories });
    if (table === 'notes' && route.request().method() === 'GET') return route.fulfill({ json: notes });
    if (table === 'schedules' && route.request().method() === 'GET') return route.fulfill({ json: schedules });
    if (table === 'ddays' && route.request().method() === 'GET') return route.fulfill({ json: ddays });
    if (table === 'user_settings') return route.fulfill({ json: wantsObject ? settings : [settings] });
    if (url.pathname.startsWith('/rest/v1/')) return route.fulfill({ json: wantsObject ? {} : [] });
    return route.fulfill({ status: 404, body: '' });
  });
}

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore' });
try {
  await waitForServer(BASE);
  // 설치된 크롬을 쓰려면 CHROMIUM_PATH로 실행 파일 위치를 넘김 (없으면 Playwright가 받은 브라우저)
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});

  // 1) 로그인 전
  {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(BASE);
    try {
      await page.getByRole('heading', { level: 1, name: /한 곳에 모아/ }).waitFor({ timeout: 10000 });
      await page.getByRole('button', { name: 'Google로 시작하기' }).first().waitFor({ timeout: 2000 });
      await page.getByRole('button', { name: '가입 없이 둘러보기' }).first().waitFor({ timeout: 2000 });
      console.log('✅ 로그인 전 첫 화면은 소개 화면 (Google로 시작하기 / 가입 없이 둘러보기)');
    } catch {
      fail('로그인 전 첫 화면에 소개와 시작 버튼이 보여야 함');
    }
    // 머리글의 "로그인" → 이메일 로그인 화면, 뒤로 가기 → 다시 소개 화면
    await page.getByRole('button', { name: '로그인', exact: true }).first().click();
    try {
      await page.getByRole('heading', { name: '다시 만나서 반가워요' }).waitFor({ timeout: 10000 });
      await page.goBack();
      await page.getByRole('heading', { level: 1, name: /한 곳에 모아/ }).waitFor({ timeout: 5000 });
      console.log('✅ 소개 → 로그인 화면 → 뒤로 가기로 소개 화면');
    } catch {
      fail('소개 화면에서 로그인 화면으로 갔다가 뒤로 가기로 돌아와야 함');
    }
    if (errors.length) fail(`로그인 전 화면에서 오류: ${errors.join(' / ')}`);
    else console.log('✅ 로그인 전 화면이 오류 없이 뜸');

    // 알림 링크(?screen=timebox)로 로그아웃 상태에서 들어오면 소개 없이 로그인 화면, 주소는 그대로 (로그인 뒤 그 화면을 열려고)
    await page.goto(`${BASE}/?screen=timebox`);
    try {
      await page.getByRole('heading', { name: '다시 만나서 반가워요' }).waitFor({ timeout: 10000 });
      if (!page.url().includes('screen=timebox')) throw new Error('url changed');
      console.log('✅ 로그아웃 상태로 앱 화면 주소를 열면 로그인 화면이 뜨고 주소가 유지됨');
    } catch {
      fail('?screen=timebox로 들어오면 소개 대신 로그인 화면이 뜨고 주소가 남아 있어야 함');
    }

    // Google 동의 화면에 넣는 개인정보처리방침 주소는 로그인 없이 열려야 함
    await page.goto(`${BASE}/?screen=privacy`);
    try {
      await page.getByRole('heading', { name: '개인정보처리방침' }).waitFor({ timeout: 10000 });
      console.log('✅ 로그인하지 않아도 개인정보처리방침이 열림 (?screen=privacy)');
    } catch {
      fail('로그인 전에 ?screen=privacy로 개인정보처리방침이 보여야 함');
    }
    // 구글 로그인을 취소하고 돌아오면 안내 문구가 보여야 함
    await page.goto(`${BASE}/?error=access_denied&error_description=cancelled`);
    try {
      await page.getByText('Google 로그인이 취소되었습니다.').waitFor({ timeout: 10000 });
      console.log('✅ 구글 로그인 취소 후 돌아오면 안내가 보임');
    } catch {
      fail('구글 로그인 취소 안내가 보여야 함');
    }
    await page.close();
  }

  // 1-2) 가입 없이 둘러보기: 익명 계정이 만들어지고 앱이 열리며 "체험 중" 안내가 보임
  {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Seoul' });
    await context.addInitScript(() => localStorage.setItem('onboarding-done-00000000-0000-0000-0000-0000000000aa', '1'));
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await mockSupabase(page, { todoPages: [], timeblockInserts: [] });
    let anonymousSignup = false;
    await page.route(`${SUPABASE}/auth/v1/signup`, async route => {
      anonymousSignup = !JSON.parse(route.request().postData() ?? '{}').email;
      const exp = Math.floor(Date.now() / 1000) + 3600;
      const user = { id: USER_ID, aud: 'authenticated', role: 'authenticated', is_anonymous: true, app_metadata: { providers: [] }, user_metadata: { display_name: '게스트' } };
      return route.fulfill({ json: {
        access_token: fakeJwt({ sub: USER_ID, role: 'authenticated', exp, aud: 'authenticated', is_anonymous: true }),
        refresh_token: 'fake-refresh', token_type: 'bearer', expires_in: 3600, expires_at: exp, user,
      } });
    });
    await page.goto(BASE);
    await page.getByRole('button', { name: '가입 없이 둘러보기' }).first().click({ timeout: 10000 });
    try {
      await page.getByText('체험 중이에요. 계정을 만들면', { exact: false }).waitFor({ timeout: 15000 });
      if (!anonymousSignup) fail('둘러보기는 이메일 없는 익명 계정으로 시작해야 함');
      else console.log('✅ 가입 없이 둘러보기: 체험 계정으로 앱이 열리고 계정 만들기 안내가 보임');
    } catch {
      fail('가입 없이 둘러보기를 누르면 앱이 열리고 체험 안내가 보여야 함');
    }
    // 로그인(체험)한 상태에서도 개인정보처리방침 주소는 그 화면으로 열려야 함 (Google 동의 화면 링크)
    await page.goto(`${BASE}/?screen=privacy`);
    try {
      await page.getByRole('heading', { name: '개인정보처리방침' }).waitFor({ timeout: 10000 });
      console.log('✅ 로그인한 상태에서도 ?screen=privacy로 개인정보처리방침이 열림');
    } catch {
      fail('로그인한 상태에서 ?screen=privacy로 개인정보처리방침이 보여야 함');
    }
    if (errors.length) fail(`둘러보기 화면에서 오류: ${errors.join(' / ')}`);
    await context.close();
  }

  // 로그인한 상태의 새 브라우저 창
  async function loggedInContext({ settings, fixedTime, viewport = { width: 1280, height: 900 } } = {}) {
    const context = await browser.newContext({ viewport, timezoneId: 'Asia/Seoul', hasTouch: viewport.width < 1024 });
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const session = {
      access_token: fakeJwt({ sub: USER_ID, role: 'authenticated', exp, aud: 'authenticated' }),
      refresh_token: 'fake-refresh', token_type: 'bearer', expires_in: 3600, expires_at: exp,
      user: { id: USER_ID, aud: 'authenticated', role: 'authenticated', email: 'e2e@test.local', app_metadata: { providers: ['email'] }, user_metadata: {} },
    };
    // supabase-js가 세션을 저장하는 키: sb-<주소 첫 부분>-auth-token
    await context.addInitScript(([key, value]) => {
      localStorage.setItem(key, value);
      localStorage.setItem('onboarding-done-00000000-0000-0000-0000-0000000000aa', '1'); // 사용 가이드 창 건너뛰기
    }, ['sb-127-auth-token', JSON.stringify(session)]);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const seen = { todoPages: [], timeblockInserts: [], scheduleUpdates: [] };
    if (fixedTime) await page.clock.setFixedTime(fixedTime);
    await mockSupabase(page, seen, settings);
    return { context, page, errors, seen };
  }

  // 2) 로그인 후 - 1,000개가 넘는 할 일
  {
    const { context, page, errors, seen } = await loggedInContext();
    await page.goto(BASE);
    // 화면 크기에 따라 숨겨진 쪽 목록에 있을 수 있어서 "화면에 그려졌는지"만 확인
    await page.getByText(`할 일 ${TOTAL_TODOS}`, { exact: true }).first().waitFor({ state: 'attached', timeout: 15000 });

    const firstLoad = [...new Set(seen.todoPages)].sort((a, b) => a - b);
    if (firstLoad.join(',') !== '0,1000,2000') fail(`할 일을 1,000개씩 나눠 끝까지 받아야 함 (받은 위치: ${firstLoad.join(',')})`);
    else console.log(`✅ 할 일 ${TOTAL_TODOS}개를 3번에 나눠 끝까지 불러옴 (마지막 할 일까지 화면에 그려짐)`);
    if (errors.length) fail(`로그인 후 화면에서 오류: ${errors.join(' / ')}`);
    await context.close();
  }

  // 3) 타임박스 매주 고정 블록
  {
    const { context, page, errors, seen } = await loggedInContext();
    await page.goto(`${BASE}/?screen=timebox`);
    await page.getByRole('button', { name: /^추가$|타임박스 추가/ }).first().click({ timeout: 15000 });
    await page.getByPlaceholder('무엇을 할까요?').fill('운동');
    await page.getByRole('button', { name: '매주', exact: true }).click();
    const save = page.getByRole('button', { name: /^\d+개 추가$/ });
    const label = await save.textContent();
    const expected = Number(label.match(/\d+/)[0]);
    await save.click();
    await page.waitForTimeout(500);
    const rows = seen.timeblockInserts.flat();
    const seriesIds = new Set(rows.map(r => r.series_id));
    if (rows.length !== expected || expected < 50) fail(`매주 반복 블록 ${expected}개가 저장돼야 함 (저장된 개수: ${rows.length})`);
    else if (seriesIds.size !== 1 || !rows[0].series_id) fail('반복 블록은 같은 series_id로 묶여야 함');
    else if (new Set(rows.map(r => new Date(r.start_at).getDay())).size !== 1) fail('매주 반복은 같은 요일에만 만들어져야 함');
    else console.log(`✅ 타임박스 매주 반복: 1년치 ${rows.length}개 블록이 한 묶음으로 저장됨`);
    if (errors.length) fail(`타임박스 화면에서 오류: ${errors.join(' / ')}`);
    await context.close();
  }

  // 4) 시간이 정해진 할 일·일정, D-Day가 타임박스에 같이 보임
  {
    const { context, page, errors } = await loggedInContext();
    await page.goto(`${BASE}/?screen=timebox`);
    const todoItem = page.locator('[data-agenda="todo"]', { hasText: `할 일 ${TOTAL_TODOS}` });
    const scheduleItem = page.locator('[data-agenda="schedule"]', { hasText: '치과 예약' });
    try {
      await todoItem.first().waitFor({ timeout: 15000 });
      await scheduleItem.first().waitFor({ timeout: 5000 });
      await page.getByRole('button', { name: '시험날' }).first().waitFor({ timeout: 5000 });
      // 끝 시간이 있는 일정(14:00~15:30)은 끝 시간 없는 할 일(1시간)보다 1.5배 길게
      const ratio = (await scheduleItem.first().boundingBox()).height / (await todoItem.first().boundingBox()).height;
      if (ratio < 1.3 || ratio > 1.7) throw new Error(`일정 길이 비율 ${ratio.toFixed(2)}`);
      await page.getByText('워크숍').first().waitFor({ timeout: 5000 }); // 어제~내일 일정이 오늘 하루 종일 칸에
      console.log('✅ 타임박스 연동: 10시 할 일, 14~15:30 일정(끝 시간대로), 여러 날 일정, 오늘 D-Day가 타임박스에 보임');
    } catch (e) {
      fail(`시간이 정해진 할 일·일정과 D-Day가 타임박스에 보여야 함 (${e.message})`);
    }
    if (errors.length) fail(`타임박스 연동 화면에서 오류: ${errors.join(' / ')}`);
    await context.close();
  }

  // 5) 홈 요약 화면 + 달력 메뉴
  {
    const { context, page, errors } = await loggedInContext();
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(BASE);
    try {
      await page.getByRole('heading', { name: '오늘 할 일' }).waitFor({ timeout: 15000 });
      await page.getByText(`할 일 ${TOTAL_TODOS}`, { exact: true }).first().waitFor({ timeout: 5000 });
      await page.getByRole('button', { name: /치과 예약/ }).first().waitFor({ timeout: 5000 });
      await page.getByText('오늘 진행률').waitFor({ timeout: 5000 });
      await page.getByText('공부', { exact: true }).first().waitFor({ timeout: 5000 }); // 오늘 할 일이 카테고리별로 묶여 보임
      await page.getByText('~15:30').first().waitFor({ timeout: 5000 }); // 일정 끝 시간
      await page.getByRole('button', { name: /기간\s*워크숍/ }).first().waitFor({ timeout: 5000 }); // 어제~내일 일정이 오늘에도
      await page.getByRole('button', { name: '오늘 일정 도움말' }).click();
      await page.getByText('정해진 날짜와 시간에 있는 약속이에요.', { exact: false }).waitFor({ timeout: 5000 }); // 물음표 안내
      if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/home-desktop.png`, fullPage: true });
      await page.mouse.click(5, 5);
      if (process.env.SHOT_DIR) {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.screenshot({ path: `${process.env.SHOT_DIR}/home-mobile.png` });
        await page.setViewportSize({ width: 1280, height: 900 });
      }
      await page.getByRole('textbox', { name: '빠른 메모' }).waitFor({ timeout: 5000 });
      await page.getByRole('button', { name: /장보기 목록/ }).click(); // 홈 메모를 누르면 메모 화면에서 그 메모가 열림
      await page.waitForFunction(() => [...document.querySelectorAll('input')].some(i => i.value === '장보기 목록'), null, { timeout: 10000 });
      await page.getByRole('button', { name: '달력', exact: true }).first().click();
      await page.getByRole('tablist', { name: '달력 보기' }).waitFor({ timeout: 10000 });
      console.log('✅ 홈: 오늘 요약·메모가 보이고, 메모를 누르면 메모 화면에서 열리고, 달력 메뉴로 월 달력이 열림');
    } catch {
      fail('홈에 오늘 요약이 보이고 달력 메뉴로 월 달력이 열려야 함');
    }
    if (errors.length) fail(`홈 화면에서 오류: ${errors.join(' / ')}`);
    await context.close();
  }

  // 6) 기능 끄기 + 공휴일 (2026-10-09 한글날로 시계를 고정)
  {
    const { context, page, errors } = await loggedInContext({
      settings: { hidden_features: ['timebox'], show_holidays: true },
      fixedTime: new Date('2026-10-09T10:00:00+09:00'),
    });
    await page.goto(BASE);
    try {
      await page.getByRole('heading', { name: '오늘 할 일' }).waitFor({ timeout: 15000 });
      await page.getByRole('heading', { level: 1 }).getByText('한글날').waitFor({ timeout: 10000 }); // 홈 날짜 옆 공휴일
      if (await page.getByRole('button', { name: '타임박스', exact: true }).count()) throw new Error('타임박스 메뉴가 남아 있음');
      if (await page.getByText('오늘 타임박스').count()) throw new Error('홈에 타임박스가 남아 있음');
      await page.getByRole('button', { name: '달력', exact: true }).first().click();
      await page.getByRole('button', { name: /10월 3일 토요일 개천절/ }).waitFor({ timeout: 10000 }); // 월 달력 칸에 공휴일
      if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/calendar-holidays.png` });
      console.log('✅ 설정: 끈 타임박스는 메뉴·홈에서 빠지고, 한글날·개천절이 홈과 달력에 보임');
    } catch (e) {
      fail(`끈 기능은 숨겨지고 공휴일이 보여야 함 (${e.message})`);
    }
    if (errors.length) fail(`설정 테스트 화면에서 오류: ${errors.join(' / ')}`);
    await context.close();
  }

  // 7) 폰: 하단 메뉴 4칸, 앱처럼 짠 홈(이번 주 띠·D-Day 칩·납작한 목록), 달력 머리글과 날짜 시트, 뒤로 가기로 시트 닫기, 글자 크기 '크게'
  {
    const { context, page, errors, seen } = await loggedInContext({ settings: { calendar_text_size: 'large' }, viewport: { width: 390, height: 844 } });
    await page.goto(BASE);
    try {
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
      const todayLabel = `${Number(today.slice(5, 7))}월 ${Number(today.slice(8, 10))}일`;
      await page.getByRole('heading', { level: 1, name: new RegExp(`^${todayLabel}`) }).waitFor({ timeout: 15000 });
      const fs = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--fs').trim());
      if (fs !== '1.15') throw new Error(`글자 크기 배율이 1.15가 아님: ${fs}`);
      const bottomNav = page.locator('nav[aria-label="주요 메뉴"]').last();
      const labels = (await bottomNav.getByRole('button').allTextContents()).map(t => t.trim());
      if (labels.join(',') !== '홈,달력,메모,설정') throw new Error(`하단 메뉴: ${labels.join(',')}`);
      // 폰 홈은 핵심만: 통계 칸·타임박스·메모 카드가 없고, 인사말 대신 날짜 한 줄 + 진행 상황
      for (const gone of ['오늘 타임박스', '성취 리포트', '오늘 할 일']) if (await page.getByText(gone, { exact: true }).first().isVisible().catch(() => false)) throw new Error(`폰 홈에 ${gone}이 보임`);
      await page.getByText('할 일 1개 중 0개 끝냈어요').waitFor({ timeout: 3000 });
      // 이번 주 띠: 7칸, 오늘이 골라져 있고, 다른 날을 누르면 그날 목록으로 바뀜
      const strip = page.getByRole('group', { name: /^날짜 고르기/ });
      if (await strip.getByRole('button').count() !== 7) throw new Error('이번 주 띠가 7칸이 아님');
      if (await strip.getByRole('button', { name: new RegExp(`^${todayLabel} `), pressed: true }).count() !== 1) throw new Error('이번 주 띠에서 오늘이 골라져 있지 않음');
      // D-Day는 위쪽 칩으로, 일정이 할 일보다 위
      await page.getByRole('group', { name: '다가오는 D-Day' }).getByRole('button', { name: /시험날/ }).waitFor({ timeout: 3000 });
      const schedTop = (await page.locator('section[aria-label="일정"]').boundingBox())?.y ?? 0;
      const todoTop = (await page.locator('section[aria-label="할 일"]').boundingBox())?.y ?? 0;
      if (!(schedTop > 0 && schedTop < todoTop)) throw new Error(`폰 홈 순서: 일정 ${schedTop}, 할 일 ${todoTop}`);
      // 누르는 곳은 44px 이상 (검색·저장소·완료 체크·+ 버튼)
      for (const name of ['검색', '저장소', '추가', `할 일 ${TOTAL_TODOS} 자세히 보기`]) {
        const box = await page.getByRole('button', { name, exact: true }).first().boundingBox();
        if (!box || box.width < 44 || box.height < 44) throw new Error(`'${name}' 버튼이 44px보다 작음: ${JSON.stringify(box)}`);
      }
      const checkBox = await page.getByRole('button', { name: '완료 처리' }).first().boundingBox();
      if (!checkBox || checkBox.width < 44 || checkBox.height < 44) throw new Error(`완료 체크가 44px보다 작음: ${JSON.stringify(checkBox)}`);
      // 달력 위 목표 칸이 없으므로 폰은 홈에서 바로 추가. 뜬 창은 뒤로 가기로 닫히고 앱은 그대로
      await page.getByRole('button', { name: '이번 달 목표 추가' }).click();
      await page.getByPlaceholder('이번 달 목표를 입력하세요').waitFor({ timeout: 3000 });
      await page.goBack();
      await page.getByPlaceholder('이번 달 목표를 입력하세요').waitFor({ state: 'detached', timeout: 3000 });
      await page.getByRole('button', { name: 'D-Day 추가' }).click();
      const quick = page.getByRole('dialog', { name: '빠른 추가' });
      await quick.getByRole('tab', { name: 'D-Day', selected: true }).waitFor({ timeout: 3000 });
      await page.keyboard.press('Escape');
      await quick.waitFor({ state: 'detached', timeout: 3000 });
      if (!page.url().startsWith(BASE)) throw new Error(`뒤로 가기·Esc 뒤 주소: ${page.url()}`);
      await bottomNav.getByRole('button', { name: '달력' }).click();
      // 폰 달력: 큰 제목 한 줄, 위쪽 요약 카드 없음, 밀린 할 일이 없으면 느낌표도 없음, 아래로 내려도 요일 줄이 화면 맨 위에 붙어 있음
      await page.getByRole('button', { name: /월 \d+일/ }).first().waitFor({ timeout: 5000 });
      await page.getByRole('heading', { level: 1, name: `${Number(today.slice(5, 7))}월` }).waitFor({ timeout: 3000 });
      if (await page.getByLabel('이번 달 요약').count()) throw new Error('폰 달력에 이번 달 요약 카드가 남아 있음');
      if (await page.getByRole('button', { name: '밀린 할 일' }).count()) throw new Error('밀린 할 일이 없는데 느낌표가 보임');
      await page.setViewportSize({ width: 390, height: 480 }); // 테스트 할 일이 적어서 화면을 낮춰 달력이 넘치게 함
      await page.mouse.move(200, 300);
      await page.mouse.wheel(0, 900);
      await page.waitForTimeout(300);
      const weekdayTop = await page.evaluate(() => document.querySelector('[data-calendar-root] .sticky')?.getBoundingClientRect().top ?? -1);
      const scrolled = await page.evaluate(() => window.scrollY);
      if (scrolled <= 0 || Math.abs(weekdayTop) > 1) throw new Error(`스크롤 ${scrolled}px 후 요일 줄 위치 ${weekdayTop}px (0이어야 함)`);
      await page.mouse.wheel(0, -2000);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(200);
      // 보기 바꾸기: 주 목록으로 갔다가 월 달력으로
      await page.getByRole('button', { name: '보기 바꾸기' }).click();
      const viewMenu = page.getByRole('dialog', { name: '보기 바꾸기' });
      await viewMenu.getByRole('button', { name: '주 목록' }).click();
      await page.getByLabel('이번 주 목록').waitFor({ timeout: 3000 });
      await page.getByRole('button', { name: '보기 바꾸기' }).click();
      await viewMenu.getByRole('button', { name: '월 달력' }).click();
      await page.getByRole('button', { name: new RegExp(`^${todayLabel}`) }).first().click();
      const sheet = page.getByRole('dialog', { name: new RegExp(`^${todayLabel} 할 일과 일정`) });
      await sheet.getByText('치과 예약').waitFor({ timeout: 5000 });
      await sheet.getByText(`할 일 ${TOTAL_TODOS}`, { exact: true }).waitFor({ timeout: 5000 });
      await sheet.getByRole('button', { name: '일정 완료', exact: true }).first().click();
      for (let i = 0; i < 20 && seen.scheduleUpdates.length === 0; i++) await page.waitForTimeout(100);
      if (!seen.scheduleUpdates.some(w => w.includes('"completed":true'))) throw new Error(`일정 완료가 저장되지 않음: ${seen.scheduleUpdates.join(' / ')}`);
      await sheet.getByRole('button', { name: '일정 완료 취소' }).first().waitFor({ timeout: 5000 });
      if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/calendar-day-sheet-mobile.png` });
      // 날짜 시트의 추가 칸은 그 날짜로 빠른 추가를 엶. 뒤로 가기 한 번에 빠른 추가만, 한 번 더 누르면 날짜 시트가 닫힘
      await sheet.getByRole('button', { name: `${todayLabel}에 추가` }).first().click();
      await quick.getByRole('button', { name: '오늘', pressed: true }).waitFor({ timeout: 3000 });
      await page.goBack();
      await quick.waitFor({ state: 'detached', timeout: 3000 });
      if (!await sheet.isVisible()) throw new Error('뒤로 가기 한 번에 날짜 시트까지 닫힘');
      await page.goBack();
      await sheet.waitFor({ state: 'detached', timeout: 3000 });
      if (!page.url().startsWith(BASE)) throw new Error(`뒤로 가기 뒤 주소: ${page.url()}`);
      console.log('✅ 폰: 하단 메뉴 4칸, 새 홈(이번 주 띠·D-Day 칩·일정이 할 일 위·44px 버튼), 달력 큰 제목·보기 바꾸기·요일 줄 고정, 날짜 시트에서 일정 완료 저장, 뒤로 가기는 맨 위 창만 닫음, 글자 크기 크게 적용');
    } catch (e) {
      fail(`폰 홈·달력·날짜 시트·뒤로 가기 (${e.message})`);
    }
    if (errors.length) fail(`폰 화면에서 오류: ${errors.join(' / ')}`);
    await context.close();
  }

  // 8) 태블릿 타임박스: 블록을 꾹 눌러 다른 요일 칸으로 끌어도 놓으면 저장됨
  //    (다른 칸으로 옮겨 그려지면서 처음 누른 요소가 화면에서 떨어져도 손을 뗀 것을 놓치지 않아야 함)
  {
    // 수요일로 시계를 고정: 실제 날짜를 쓰면 토요일(주의 마지막 칸)에는 오른쪽으로 끌 칸이 없어서 실패함
    const { context, page, errors } = await loggedInContext({ viewport: { width: 810, height: 1080 }, fixedTime: '2026-11-18T10:00:00+09:00' });
    const today = '2026-11-18';
    const block = {
      id: 'tb-drag', user_id: USER_ID, title: '집중 작업', todo_id: null, color: null,
      start_at: new Date(`${today}T09:00:00+09:00`).toISOString(), end_at: new Date(`${today}T10:30:00+09:00`).toISOString(),
      completed: false, remind_minutes: null, notified_at: null, series_id: null, created_at: '2026-01-01T00:00:00Z',
    };
    const patches = [];
    await page.route(`${SUPABASE}/rest/v1/timeblocks**`, route => {
      const m = route.request().method();
      if (m === 'GET') return route.fulfill({ json: [block] });
      if (m === 'PATCH') patches.push(route.request().postData() ?? '');
      return route.fulfill({ json: [] });
    });
    await page.goto(`${BASE}/?screen=timebox`);
    try {
      const el = page.locator('[data-block]').filter({ hasText: '집중 작업' }).first();
      await el.waitFor({ timeout: 15000 });
      await el.scrollIntoViewIfNeeded();
      const box = await el.boundingBox();
      const cdp = await context.newCDPSession(page);
      const x = box.x + box.width / 2, y = box.y + 20;
      // 오늘이 주의 맨 오른쪽 칸(토요일)이면 오른쪽에는 요일이 없으므로 왼쪽으로 끎
      const dir = x > page.viewportSize().width / 2 ? -1 : 1;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await page.waitForTimeout(600); // 꾹 누르기
      for (let i = 1; i <= 12; i++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dir * i * 9, y }] });
        await page.waitForTimeout(30);
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      for (let i = 0; i < 20 && patches.length === 0; i++) await page.waitForTimeout(100);
      const moved = patches.map(p => JSON.parse(p)).find(p => p.start_at && p.start_at !== block.start_at);
      if (!moved) throw new Error(`옮긴 위치가 저장되지 않음 (${patches.join(' / ') || '요청 없음'})`);
      if (Math.abs(new Date(moved.start_at).getTime() - new Date(block.start_at).getTime()) < 20 * 3600 * 1000) throw new Error(`다른 날로 옮겨지지 않음: ${moved.start_at}`);
      console.log('✅ 태블릿 타임박스: 꾹 눌러 다른 요일로 끌어 놓으면 저장됨');
    } catch (e) {
      fail(`태블릿 타임박스 요일 넘겨 끌기 (${e.message})`);
    }
    if (errors.length) fail(`태블릿 타임박스 화면에서 오류: ${errors.join(' / ')}`);
    await context.close();
  }

  // 9) 검색 → 메모 열기 → 마크다운 (링크는 새 창, 주소 뒤 한글은 링크에서 빠짐, 체크리스트는 눌러서 체크)
  {
    const { context, page, errors } = await loggedInContext();
    const note = {
      id: 'note-md', user_id: USER_ID, title: '회의 준비', folder_id: null, pinned: false,
      content: '## 안건\n- [ ] 자료 공유\n- 참고 https://example.com에서 확인',
      created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-03T00:00:00Z',
    };
    const notePatches = [];
    await page.route(`${SUPABASE}/rest/v1/notes**`, route => {
      const m = route.request().method();
      if (m === 'GET') return route.fulfill({ json: [note] });
      if (m === 'PATCH') notePatches.push(route.request().postData() ?? '');
      return route.fulfill({ json: [] });
    });
    await page.goto(BASE);
    try {
      await page.getByRole('heading', { name: '오늘 할 일' }).waitFor({ timeout: 15000 });
      await page.keyboard.press('Control+k');
      const box = page.getByRole('dialog', { name: '검색' });
      await box.getByRole('searchbox', { name: '검색어' }).fill('ㅎㅇ ㅈㅂ');
      await box.getByRole('option').filter({ hasText: '회의 준비' }).waitFor({ timeout: 5000 });
      await page.keyboard.press('Enter');
      await page.getByRole('heading', { name: '안건' }).waitFor({ timeout: 10000 });
      const link = page.locator('.md a').first();
      if (!/^https:\/\/example\.com\/?$/.test(await link.getAttribute('href') ?? '') || await link.getAttribute('target') !== '_blank') throw new Error(`링크: ${await link.getAttribute('href')} ${await link.textContent()}`);
      await page.locator('.md').getByRole('checkbox').first().click();
      for (let i = 0; i < 30 && !notePatches.some(p => p.includes('[x] 자료 공유')); i++) await page.waitForTimeout(100);
      if (!notePatches.some(p => p.includes('[x] 자료 공유'))) throw new Error(`체크가 저장되지 않음: ${notePatches.join(' / ') || '요청 없음'}`);
      console.log('✅ 검색: Ctrl+K·초성으로 메모를 찾아 열고, 마크다운 링크(새 창)·체크리스트 체크가 저장됨');
    } catch (e) {
      fail(`검색·마크다운 메모 (${e.message})`);
    }
    if (errors.length) fail(`검색·메모 화면에서 오류: ${errors.join(' / ')}`);
    await context.close();
  }

  // 10) 오프라인 저장
  {
    const { context, page, errors } = await loggedInContext();
    const writes = [];
    await page.route(`${SUPABASE}/rest/v1/todos**`, route => {
      const m = route.request().method();
      if (m === 'GET') return route.fallback();
      writes.push(`${m} ${route.request().postData() ?? ''}`);
      const body = JSON.parse(route.request().postData() ?? '{}');
      return route.fulfill({ status: 201, json: Array.isArray(body) ? body : [body] });
    });
    await page.goto(BASE);
    try {
      await page.getByRole('heading', { name: '오늘 할 일' }).waitFor({ timeout: 15000 });
      await page.getByText(`할 일 ${TOTAL_TODOS}`, { exact: true }).first().waitFor({ timeout: 15000 });
      await context.setOffline(true);
      await page.getByRole('button', { name: '완료 처리' }).first().click();
      await page.getByRole('button', { name: /에 할 일 추가/ }).first().click();
      const sheet = page.getByRole('dialog', { name: '할 일 추가' });
      const pick = sheet.getByRole('button', { name: /공부/ });
      if (await pick.count()) await pick.first().click();
      await sheet.getByPlaceholder('할 일을 적어주세요').fill('비행기에서 적은 일');
      await sheet.getByPlaceholder('할 일을 적어주세요').press('Enter');
      await page.keyboard.press('Escape');
      await page.getByText('비행기에서 적은 일').first().waitFor({ timeout: 5000 });
      await page.getByText('(2개 대기)', { exact: false }).first().waitFor({ timeout: 5000 });
      if (writes.length) throw new Error(`끊긴 동안 요청이 나감: ${writes.join(' / ')}`);
      await context.setOffline(false);
      for (let i = 0; i < 50 && writes.length < 2; i++) await page.waitForTimeout(100);
      if (writes.length !== 2 || !writes[0].startsWith('PATCH') || !writes[0].includes('"completed":true') || !writes[1].startsWith('POST') || !writes[1].includes('"id":')) {
        throw new Error(`다시 연결된 뒤 저장 순서/내용이 다름: ${writes.join(' / ')}`);
      }
      await page.getByText('오프라인에서 바꾼 내용을 모두 저장했어요').waitFor({ timeout: 5000 });
      console.log('✅ 오프라인: 끊긴 동안 체크·추가가 화면에 남고, 다시 연결되면 순서대로 저장됨');
    } catch (e) {
      fail(`오프라인 저장 (${e.message})`);
    }
    if (errors.filter(e => !/ERR_INTERNET_DISCONNECTED|Failed to load resource|WebSocket/.test(e)).length) fail(`오프라인 화면에서 오류: ${errors.join(' / ')}`);
    await context.close();
  }

  // 11) 밀린 할 일: 매일 반복은 가장 최근에 놓친 한 번만, '안 하기' 저장
  {
    const { context, page, errors } = await loggedInContext();
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
    const shift = (days) => { const d = new Date(`${today}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };
    const base = { user_id: USER_ID, completed: false, category_id: null, subcategory_id: null, due_date: null, is_dday: false, start_time: null, notes: null, sort_order: 0, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' };
    const rows = [
      { ...base, id: 'r1', title: '스트레칭', date: shift(-3), series_id: 's-daily' },
      { ...base, id: 'r2', title: '스트레칭', date: shift(-2), series_id: 's-daily' },
      { ...base, id: 'r3', title: '스트레칭', date: shift(-1), series_id: 's-daily' },
      { ...base, id: 'o1', title: '서류 제출', date: shift(-2), series_id: null },
    ];
    const patches = [];
    await page.route(`${SUPABASE}/rest/v1/todos**`, route => {
      const m = route.request().method();
      if (m === 'GET') return route.fulfill({ json: new URL(route.request().url()).searchParams.get('offset') === '0' || !new URL(route.request().url()).searchParams.get('offset') ? rows : [] });
      if (m === 'PATCH') patches.push(`${new URL(route.request().url()).searchParams.get('id')} ${route.request().postData()}`);
      return route.fulfill({ status: 204, body: '' });
    });
    await page.goto(BASE);
    try {
      await page.getByRole('heading', { name: '오늘 할 일' }).waitFor({ timeout: 15000 });
      await page.getByRole('button', { name: /밀린 할 일/ }).first().click();
      const dlg = page.getByRole('dialog', { name: '밀린 할 일' });
      await dlg.getByText('서류 제출').waitFor({ timeout: 5000 });
      const repeats = await dlg.getByText('스트레칭').count();
      if (repeats !== 1) throw new Error(`반복 할 일이 ${repeats}번 보임 (1번이어야 함)`);
      await dlg.locator('li').filter({ hasText: '서류 제출' }).getByRole('button', { name: /안 하기/ }).click();
      for (let i = 0; i < 20 && patches.length === 0; i++) await page.waitForTimeout(100);
      if (!patches.some(p => p.startsWith('eq.o1') && p.includes('"skipped":true'))) throw new Error(`안 하기가 저장되지 않음: ${patches.join(' / ')}`);
      console.log('✅ 밀린 할 일: 반복은 가장 최근 한 번만 보이고, 안 하기가 저장됨');
    } catch (e) {
      fail(`밀린 할 일 정리 (${e.message})`);
    }
    if (errors.length) fail(`밀린 할 일 화면에서 오류: ${errors.join(' / ')}`);
    await context.close();
  }

  // 12) 월 달력 칸: 할 일이 많은 날도 줄이지 않고 전부 보여주고(칸이 길어짐), 숨긴 카테고리 할 일은 칸에서도 빼서 날짜 창과 같게 셈
  {
    const { context, page, errors } = await loggedInContext({
      viewport: { width: 1920, height: 1200 }, fixedTime: '2026-11-20T10:00:00+09:00',
      settings: { hidden_category_ids: ['c-hidden'] },
    });
    const base = { user_id: USER_ID, completed: false, due_date: null, is_dday: false, start_time: null, notes: null, sort_order: 0, series_id: null, skipped: false, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' };
    const cats = ['c-school', 'c-work', 'c-hidden'].map((id, i) => ({ id, user_id: USER_ID, name: ['학교', '회사', '숨긴 것'][i], color: '#A7A3D9', description: null, is_default: false, sort_order: i, created_at: '2026-01-01T00:00:00Z' }));
    const subNames = ['논문', '수업', '과제', '동아리', '회의', '보고서', '출장'];
    const subs = subNames.map((name, i) => ({ id: `s${i}`, user_id: USER_ID, category_id: i < 4 ? 'c-school' : 'c-work', name, sort_order: i, created_at: '2026-01-01T00:00:00Z', notes: null }));
    const rows = [
      // 11/18: 하위 카테고리 7개 = 7줄 → 7줄 모두 보여야 함 ("+N개 더" 없음). 맨 앞 논문은 끝냄 → 맨 아래로
      ...subs.map((sc, i) => ({ ...base, id: `m${i}`, title: `할 일 ${i}`, date: '2026-11-18', category_id: sc.category_id, subcategory_id: sc.id, completed: i === 0 })),
      // 11/3: 논문 할 일은 끝냄 + 숨긴 카테고리에 있는(하위 카테고리가 논문으로 남은) 안 끝낸 할 일
      { ...base, id: 'p1', title: '서론', date: '2026-11-03', category_id: 'c-school', subcategory_id: 's0', completed: true },
      { ...base, id: 'p2', title: '숨긴 일', date: '2026-11-03', category_id: 'c-hidden', subcategory_id: 's0' },
      // 11/4: 수업 2개 중 1개 끝냄 → "1/2"
      { ...base, id: 'q1', title: '출석', date: '2026-11-04', category_id: 'c-school', subcategory_id: 's1', completed: true },
      { ...base, id: 'q2', title: '발표', date: '2026-11-04', category_id: 'c-school', subcategory_id: 's1' },
    ];
    // 11/13(금)~11/16(월) 여러 날 일정: 두 주에 걸쳐 이어진 막대 두 조각으로
    const trips = [{ id: 'trip', user_id: USER_ID, title: '제주 여행', date: '2026-11-13', end_date: '2026-11-16', start_time: null, end_time: null, notes: null, series_id: null, completed: false, created_at: '2026-01-01T00:00:00Z' }];
    await page.route(`${SUPABASE}/rest/v1/**`, route => {
      const req = route.request();
      if (req.method() !== 'GET') return route.fallback();
      const url = new URL(req.url());
      const table = url.pathname.replace('/rest/v1/', '');
      const first = !Number(url.searchParams.get('offset') ?? 0);
      if (table === 'todos') return route.fulfill({ json: first ? rows : [] });
      if (table === 'categories') return route.fulfill({ json: cats });
      if (table === 'subcategories') return route.fulfill({ json: subs });
      if (table === 'schedules') return route.fulfill({ json: first ? trips : [] });
      return route.fallback();
    });
    await page.goto(BASE);
    try {
      await page.getByRole('button', { name: '달력', exact: true }).first().click({ timeout: 15000 });
      const cell18 = page.getByRole('button', { name: /^11월 18일 수요일/ });
      await cell18.locator('div[title="출장"]').waitFor({ timeout: 10000 });
      const shown = await cell18.locator('[data-chip-list] > div').count();
      const more = await page.locator('[data-day-cell]', { hasText: /개 더/ }).count();
      const clipped = await cell18.evaluate(btn => {
        const last = btn.querySelector('[data-chip-list]')?.lastElementChild;
        return last ? last.getBoundingClientRect().bottom > btn.getBoundingClientRect().bottom : false;
      });
      if (shown !== subs.length) throw new Error(`7줄이어야 하는데 ${shown}줄 보임`);
      if (more) throw new Error(`"+N개 더"가 ${more}칸에 남아 있음`);
      const lastTitle = await cell18.locator('[data-chip-list] > div').last().getAttribute('title');
      if (lastTitle !== '논문') throw new Error(`다 끝낸 묶음(논문)이 맨 아래가 아님 (맨 아래: ${lastTitle})`);
      if (clipped) throw new Error('마지막 줄이 칸 밖으로 잘림');
      const paper = page.getByRole('button', { name: /^11월 3일 화요일/ }).locator('div[title="논문"] .line-through');
      if (await paper.count() === 0) throw new Error('숨긴 카테고리 할 일 때문에 논문에 줄이 안 그어짐');
      // 여러 날 일정은 칸마다 따로가 아니라 이어진 막대 (11/13~14, 11/15~16 두 조각, 각각 두 칸 너비)
      const bars = page.locator('[data-bar]', { hasText: '제주 여행' });
      if (await bars.count() !== 2) throw new Error(`여러 날 일정 막대가 ${await bars.count()}조각 (2조각이어야 함)`);
      const cellW = (await page.getByRole('button', { name: /^11월 13일 금요일/ }).boundingBox()).width;
      for (const b of await bars.all()) {
        const w = (await b.boundingBox()).width;
        if (w < cellW * 1.8) throw new Error(`막대가 두 칸에 이어지지 않음 (너비 ${Math.round(w)}px, 칸 ${Math.round(cellW)}px)`);
      }
      await page.getByRole('button', { name: /^11월 4일 수요일/ }).locator('div[title="수업"]').getByText('1/2').waitFor({ timeout: 3000 });
      console.log(`✅ 월 달력: 할 일이 많은 날도 ${shown}줄 모두 보이고 끝낸 묶음은 맨 아래로, 숨긴 카테고리는 칸에서도 빠지며, 묶음에 끝낸 개수(1/2)와 여러 날 일정 막대가 보임`);
    } catch (e) {
      fail(`월 달력 칸 (${e.message})`);
    }
    if (errors.length) fail(`월 달력 화면에서 오류: ${errors.join(' / ')}`);
    await context.close();
  }

  // 13) PC 미니 창 (Document Picture-in-Picture: 크롬은 지원, 테스트 브라우저도 지원)
  {
    const { context, page, errors } = await loggedInContext({ viewport: { width: 1440, height: 900 } });
    const writes = [];
    await page.route(`${SUPABASE}/rest/v1/todos**`, route => {
      const req = route.request();
      if (req.method() === 'GET') return route.fallback();
      writes.push(`${req.method()} ${req.postData() ?? ''}`);
      if (req.method() === 'POST') {
        const row = { created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z', ...JSON.parse(req.postData() ?? '{}') };
        return route.fulfill({ json: (req.headers()['accept'] ?? '').includes('vnd.pgrst.object') ? row : [row] });
      }
      return route.fulfill({ status: 204, body: '' });
    });
    await page.goto(BASE);
    try {
      const btn = page.getByRole('button', { name: '미니 창 띄우기' }).first();
      await btn.waitFor({ timeout: 15000 });
      const [pip] = await Promise.all([context.waitForEvent('page', { timeout: 5000 }), btn.click()]);
      const last = `할 일 ${TOTAL_TODOS}`; // 오늘 날짜인 할 일 (mockSupabase)
      await pip.getByText(last, { exact: true }).waitFor({ timeout: 5000 });
      await pip.getByRole('button', { name: `${last} 완료 처리` }).click();
      for (let i = 0; i < 20 && !writes.some(w => w.startsWith('PATCH')); i++) await page.waitForTimeout(100);
      if (!writes.some(w => w.startsWith('PATCH') && w.includes('"completed":true'))) throw new Error(`체크가 저장되지 않음: ${writes.join(' / ')}`);
      if (!/1\s*\/\s*1/.test(await page.locator('aside').innerText())) throw new Error('본 창 사이드바 숫자가 1/1로 바뀌지 않음');
      const input = pip.getByRole('textbox', { name: '오늘 할 일 추가' });
      await input.fill('미니 창에서 추가');
      await input.press('Enter');
      await page.getByText('미니 창에서 추가').first().waitFor({ state: 'attached', timeout: 5000 });
      if (!writes.some(w => w.startsWith('POST') && w.includes('미니 창에서 추가'))) throw new Error('추가가 저장되지 않음');
      // 이미 떠 있으면 다시 눌러도 창이 하나 더 생기지 않음
      await btn.click();
      await page.waitForTimeout(300);
      if (context.pages().length !== 2) throw new Error(`창 개수 ${context.pages().length}`);
      // 제목을 누르면 미니 창 안에서 편집 창이 열리고 Esc로 닫힘 (본 창에는 안 뜸)
      await pip.getByTitle('눌러서 편집').filter({ hasText: last }).click();
      await pip.locator('.modal-panel').waitFor({ timeout: 3000 });
      if (await page.locator('.modal-panel').count()) throw new Error('편집 창이 본 창에 열림');
      // 본 창에서 누른 Esc는 미니 창 편집 창을 닫지 않음 (쓰던 내용이 사라지지 않게)
      await page.keyboard.press('Escape');
      await page.waitForTimeout(200);
      if (!(await pip.locator('.modal-panel').count())) throw new Error('본 창 Esc에 미니 창 편집 창이 닫힘');
      await pip.keyboard.press('Escape');
      await pip.locator('.modal-panel').waitFor({ state: 'detached', timeout: 3000 });
      console.log('✅ 미니 창: 오늘 할 일이 뜨고, 체크·추가가 본 창과 저장에 같이 반영되며, 눌러서 그 자리에서 편집됨');
    } catch (e) {
      fail(`미니 창 (${e.message})`);
    }
    if (errors.length) fail(`미니 창에서 오류: ${errors.join(' / ')}`);
    await context.close();
  }

  // 14) 달력 할 일 배치: 저장소 할 일을 날짜 칸으로 끌어다 놓기 · 눌러서 놓기 · 되돌리기, 1024px 미만에서는 버튼 없음
  {
    const { context, page, errors } = await loggedInContext({ viewport: { width: 1440, height: 900 }, fixedTime: '2026-11-20T10:00:00+09:00' });
    const base = { user_id: USER_ID, completed: false, due_date: null, is_dday: false, start_time: null, notes: null, sort_order: 0, series_id: null, skipped: false, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z', category_id: null, subcategory_id: null };
    const rows = [
      { ...base, id: 'st1', title: '보고서 초안', date: null },
      { ...base, id: 'st2', title: '세탁소 맡기기', date: null },
      { ...base, id: 'od1', title: '병원 예약', date: '2026-11-12' },
      { ...base, id: 'od2', title: '아침 운동', date: '2026-11-19', series_id: 'ser' },
    ];
    const patches = [];
    await page.route(`${SUPABASE}/rest/v1/**`, route => {
      const req = route.request();
      const url = new URL(req.url());
      const table = url.pathname.replace('/rest/v1/', '');
      if (table !== 'todos') return route.fallback();
      if (req.method() === 'PATCH') { patches.push(`${url.searchParams.get('id')} ${req.postData()}`); return route.fulfill({ status: 204, body: '' }); }
      if (req.method() !== 'GET') return route.fallback();
      return route.fulfill({ json: Number(url.searchParams.get('offset') ?? 0) ? [] : rows });
    });
    await page.goto(BASE);
    try {
      await page.getByRole('button', { name: '달력', exact: true }).first().click({ timeout: 15000 });
      await page.getByRole('button', { name: '할 일 배치' }).click();
      const panel = page.getByLabel('할 일 배치', { exact: true });
      await panel.getByText('보고서 초안').waitFor({ timeout: 5000 });
      await page.waitForTimeout(400); // 패널이 밀려 들어오는 동안은 위치가 바뀜
      // 마우스로 끌어 11/24 칸에 놓기
      const box = async loc => { const b = await loc.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
      const from = await box(panel.getByRole('button', { name: /보고서 초안/ }));
      const to = await box(page.getByRole('button', { name: /^11월 24일 화요일/ }));
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps: 10 });
      await page.mouse.up();
      for (let i = 0; i < 20 && !patches.length; i++) await page.waitForTimeout(100);
      if (!patches.some(p => p.startsWith('eq.st1') && p.includes('"date":"2026-11-24"'))) throw new Error(`끌어다 놓기가 저장되지 않음: ${patches.join(' / ')}`);
      if (await panel.getByText('보고서 초안').count()) throw new Error('옮긴 할 일이 저장소 목록에 남아 있음');
      // 되돌리기 → 다시 날짜 없음
      await page.getByRole('button', { name: '되돌리기' }).first().click();
      await panel.getByText('보고서 초안').waitFor({ timeout: 3000 });
      if (!patches.some(p => p.startsWith('eq.st1') && p.includes('"date":null'))) throw new Error('되돌리기가 저장되지 않음');
      // 한 번 더 누르면 고르기가 풀림
      await panel.getByRole('button', { name: /세탁소 맡기기/ }).click();
      await panel.getByRole('status').waitFor({ timeout: 3000 });
      await panel.getByRole('button', { name: /세탁소 맡기기/ }).click();
      await panel.getByRole('status').waitFor({ state: 'detached', timeout: 3000 });
      // 눌러서 고른 다음 11/26 칸 누르기
      await panel.getByRole('button', { name: /세탁소 맡기기/ }).click();
      await page.getByRole('button', { name: /^11월 26일 목요일/ }).click();
      for (let i = 0; i < 20 && !patches.some(p => p.startsWith('eq.st2')); i++) await page.waitForTimeout(100);
      if (!patches.some(p => p.startsWith('eq.st2') && p.includes('"date":"2026-11-26"'))) throw new Error('눌러서 놓기가 저장되지 않음');
      // 밀린 할 일 탭: 반복 할 일은 빠지고 안내만
      await panel.getByRole('tab', { name: /밀린 할 일/ }).click();
      await panel.getByText('병원 예약').waitFor({ timeout: 3000 });
      if (await panel.getByText('아침 운동').count()) throw new Error('반복 할 일이 배치 목록에 보임');
      await panel.getByText(/반복 할 일 1개/).waitFor({ timeout: 3000 });
      // 좁은 화면(1024px 미만)에서는 버튼이 없음
      await page.setViewportSize({ width: 1000, height: 800 });
      await page.waitForTimeout(300);
      if (await page.getByRole('button', { name: '할 일 배치' }).count()) throw new Error('1024px 미만인데 할 일 배치 버튼이 보임');
      console.log('✅ 할 일 배치: 끌어다 놓기·되돌리기·눌러서 놓기가 저장되고, 반복은 빠지며, 좁은 화면에서는 숨김');
    } catch (e) {
      fail(`할 일 배치 (${e.message})`);
    }
    if (errors.length) fail(`할 일 배치 화면에서 오류: ${errors.join(' / ')}`);
    await context.close();
  }

  // 15) 프로젝트 로드맵: D-Day를 고르고 적은 일을 날짜에 나누면 그 D-Day에 연결된 할 일로 저장됨
  {
    const { context, page, errors } = await loggedInContext();
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
    const inserts = [];
    const ddayPatches = [];
    await page.route(`${SUPABASE}/rest/v1/todos**`, route => {
      if (route.request().method() !== 'POST') return route.fallback();
      const rows = JSON.parse(route.request().postData() ?? '[]');
      inserts.push(rows);
      return route.fulfill({ json: rows.map(r => ({ completed: false, created_at: new Date().toISOString(), ...r })) });
    });
    await page.route(`${SUPABASE}/rest/v1/ddays**`, route => {
      if (route.request().method() !== 'PATCH') return route.fallback();
      ddayPatches.push(route.request().postData() ?? '');
      return route.fulfill({ status: 204, body: '' });
    });
    await page.goto(BASE);
    try {
      await page.getByRole('heading', { name: '오늘 할 일' }).waitFor({ timeout: 15000 });
      await page.getByRole('button', { name: '설정', exact: true }).first().click();
      await page.getByRole('button', { name: '할 일 정리' }).first().click(); // 컴퓨터 설정은 왼쪽에서 칸을 고름
      await page.getByRole('button', { name: /프로젝트 로드맵/ }).click();
      await page.getByRole('heading', { name: '프로젝트 로드맵' }).waitFor({ timeout: 5000 });
      await page.getByRole('tab', { name: /시험날/, selected: true }).waitFor({ timeout: 5000 });
      await page.getByRole('textbox', { name: /준비할 일/ }).fill('단어 외우기\n- 모의고사 풀기\n\n');
      await page.getByRole('button', { name: '2개 날짜에 나누기' }).click();
      await page.getByRole('button', { name: '모의고사 풀기', exact: true }).waitFor({ timeout: 5000 });
      const rows = inserts.flat();
      if (rows.length !== 2 || !rows.every(r => r.dday_id === 'dd-1' && r.date === today)) throw new Error(`저장된 할 일: ${JSON.stringify(rows)}`);
      if (rows.map(r => r.title).join('|') !== '단어 외우기|모의고사 풀기') throw new Error(`제목: ${rows.map(r => r.title).join('|')}`);
      for (let i = 0; i < 20 && ddayPatches.length === 0; i++) await page.waitForTimeout(100);
      if (!ddayPatches.some(p => p.includes('"plan"'))) throw new Error('나누는 방법이 D-Day에 저장되지 않음');
      await page.getByRole('button', { name: '뒤로 가기' }).click();
      await page.getByRole('button', { name: /프로젝트 로드맵/ }).waitFor({ timeout: 5000 }); // 설정에서 열었으면 설정으로 돌아감
      console.log('✅ 프로젝트 로드맵: 적은 일 2개가 D-Day에 연결된 할 일로 저장되고, 뒤로 가기는 설정으로');
    } catch (e) {
      fail(`프로젝트 로드맵 (${e.message})`);
    }
    if (errors.length) fail(`프로젝트 로드맵 화면에서 오류: ${errors.join(' / ')}`);
    await context.close();
  }


  // 17) 폰: 빠른 추가(할 일·일정), 밀어서 완료·내일로·되돌리기·삭제, 길게 눌러 여러 개 고르기, 달력 느낌표는 개수 없이
  {
    const { context, page, errors } = await loggedInContext({ viewport: { width: 390, height: 844 } });
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
    const shift = (days) => { const d = new Date(`${today}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };
    const row = (i, title, date) => ({
      id: `00000000-0000-4000-8000-00000000010${i}`, user_id: USER_ID, title, completed: false, category_id: 'cat-1', subcategory_id: null,
      date, due_date: null, is_dday: false, start_time: null, notes: null, sort_order: i, series_id: null, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
    });
    const rows = [row(1, '보고서 쓰기', today), row(2, '운동하기', today), row(3, '장보기', today), row(4, '책 읽기', today), row(5, '어제 못 한 일', shift(-1))];
    const writes = [];
    const echo = (req) => {
      const body = JSON.parse(req.postData() ?? '{}');
      const made = (Array.isArray(body) ? body : [body]).map(b => ({ created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z', completed: false, ...b }));
      return { json: (req.headers()['accept'] ?? '').includes('vnd.pgrst.object') ? made[0] : made };
    };
    await page.route(`${SUPABASE}/rest/v1/todos**`, route => {
      const req = route.request();
      const url = new URL(req.url());
      if (req.method() === 'GET') return route.fulfill({ json: Number(url.searchParams.get('offset') ?? 0) === 0 ? rows : [] });
      writes.push(`${req.method()} todos ${url.searchParams.get('id') ?? ''} ${req.postData() ?? ''}`);
      if (req.method() === 'POST') return route.fulfill(echo(req));
      return route.fulfill({ status: 204, body: '' });
    });
    await page.route(`${SUPABASE}/rest/v1/schedules**`, route => {
      const req = route.request();
      if (req.method() !== 'POST') return route.fallback();
      writes.push(`POST schedules ${req.postData() ?? ''}`);
      return route.fulfill(echo(req));
    });
    await page.goto(BASE);
    const cdp = await context.newCDPSession(page);
    // 손가락으로 밀기 (hold를 주면 그만큼 누르고 있다가 움직임)
    const swipe = async (locator, dx, { hold = 0 } = {}) => {
      const box = await locator.boundingBox();
      const x = box.x + box.width / 2 - dx / 2, y = box.y + box.height / 2;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      if (hold) await page.waitForTimeout(hold);
      for (let i = 1; i <= 10 && dx; i++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * i / 10, y }] });
        await page.waitForTimeout(16);
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.waitForTimeout(350);
    };
    const wrote = async (test, what) => {
      for (let i = 0; i < 30 && !writes.some(test); i++) await page.waitForTimeout(100);
      if (!writes.some(test)) throw new Error(`${what}이(가) 저장되지 않음: ${writes.join(' / ') || '요청 없음'}`);
    };
    const item = title => page.getByRole('listitem').filter({ hasText: title }).first();
    try {
      await page.getByText('할 일 4개 중 0개 끝냈어요').waitFor({ timeout: 15000 });
      // 빠른 추가: 이름만 쓰고 Enter. 시트는 닫히지 않고 방금 추가한 것을 보여 줌
      await page.getByRole('button', { name: '추가', exact: true }).click();
      const quick = page.getByRole('dialog', { name: '빠른 추가' });
      await quick.getByLabel('할 일 이름').fill('새로 적은 일');
      await quick.getByRole('button', { name: /^내일/ }).click();
      await quick.getByLabel('할 일 이름').press('Enter');
      await wrote(w => w.startsWith('POST todos') && w.includes('"title":"새로 적은 일"') && w.includes(`"date":"${shift(1)}"`), '내일 날짜로 추가한 할 일');
      await quick.getByText('방금 추가한 할 일 1개').waitFor({ timeout: 3000 });
      if (await quick.getByLabel('할 일 이름').inputValue() !== '') throw new Error('추가한 뒤 이름 칸이 비워지지 않음');
      // 일정 탭: 시간을 넣어 추가
      await quick.getByRole('tab', { name: '일정' }).click();
      await quick.getByLabel('일정 이름').fill('팀 회의');
      await quick.getByLabel('시작 시간').fill('15:00');
      await quick.getByRole('button', { name: '추가', exact: true }).click();
      await wrote(w => w.startsWith('POST schedules') && w.includes('"title":"팀 회의"') && w.includes('"start_time":"15:00"') && w.includes(`"date":"${shift(1)}"`), '일정');
      await page.goBack();
      await quick.waitFor({ state: 'detached', timeout: 3000 });
      // 오른쪽으로 밀면 완료
      await swipe(item('보고서 쓰기'), 170);
      await wrote(w => w.startsWith('PATCH todos') && w.includes('0101') && w.includes('"completed":true'), '밀어서 완료');
      await page.getByText('할 일 4개 중 1개 끝냈어요').waitFor({ timeout: 3000 });
      // 왼쪽으로 밀면 내일로·삭제가 나오고, 내일로는 되돌릴 수 있음
      await swipe(item('운동하기'), -160);
      await page.getByRole('button', { name: '내일로', exact: true }).click();
      await wrote(w => w.startsWith('PATCH todos') && w.includes('0102') && w.includes(`"date":"${shift(1)}"`), '내일로 미루기');
      await page.getByRole('button', { name: '되돌리기' }).click();
      await wrote(w => w.startsWith('PATCH todos') && w.includes('0102') && w.includes(`"date":"${today}"`), '미루기 되돌리기');
      await item('운동하기').waitFor({ timeout: 3000 });
      // 삭제는 화면에서 바로 사라지고, 되돌리면 서버에는 아무것도 지워지지 않음
      await swipe(item('장보기'), -160);
      await page.getByRole('button', { name: '삭제', exact: true }).click();
      await item('장보기').waitFor({ state: 'detached', timeout: 3000 });
      await page.getByRole('button', { name: '되돌리기' }).click();
      await item('장보기').waitFor({ timeout: 3000 });
      await page.waitForTimeout(5600); // 삭제를 미뤄 두는 5초가 지나도
      if (writes.some(w => w.startsWith('DELETE'))) throw new Error(`되돌린 삭제가 서버로 나감: ${writes.filter(w => w.startsWith('DELETE')).join(' / ')}`);
      // 지운 직후 다른 앱으로 넘어가면 기다리지 않고 바로 지우고, 눌러도 소용없는 되돌리기 알림은 같이 닫음
      await swipe(item('장보기'), -160);
      await page.getByRole('button', { name: '삭제', exact: true }).click();
      await page.getByRole('button', { name: '되돌리기' }).waitFor({ timeout: 3000 });
      await page.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
        delete document.visibilityState;
      });
      await wrote(w => w.startsWith('DELETE todos') && w.includes('0103'), '다른 앱으로 넘어갈 때의 삭제');
      await page.getByRole('button', { name: '되돌리기' }).waitFor({ state: 'detached', timeout: 2000 });
      // 길게 누르면 여러 개 고르기: 누른 줄이 골라지고, 모두 골라 저장소로 보내기
      await swipe(item('책 읽기'), 0, { hold: 650 });
      await page.getByRole('heading', { name: '1개 선택' }).waitFor({ timeout: 3000 });
      await page.getByRole('checkbox', { name: /운동하기/ }).click();
      await page.getByRole('heading', { name: '2개 선택' }).waitFor({ timeout: 3000 });
      await page.goBack(); // 뒤로 가기는 고르기 모드만 끝냄
      await page.getByRole('heading', { name: '2개 선택' }).waitFor({ state: 'detached', timeout: 3000 });
      await swipe(item('책 읽기'), 0, { hold: 650 });
      await page.getByRole('checkbox', { name: /운동하기/ }).click();
      await page.getByRole('toolbar', { name: '고른 할 일에 할 동작' }).getByRole('button', { name: '저장소' }).click();
      await wrote(w => w.startsWith('PATCH todos') && w.includes('0104') && w.includes('"date":null'), '고른 할 일 저장소로 보내기');
      await wrote(w => w.startsWith('PATCH todos') && w.includes('0102') && w.includes('"date":null'), '고른 할 일 저장소로 보내기');
      await page.getByText('2개를 저장소로 옮겼어요').waitFor({ timeout: 3000 });
      // 달력: 밀린 할 일이 있으면 느낌표만 (개수는 붙이지 않음)
      await page.locator('nav[aria-label="주요 메뉴"]').last().getByRole('button', { name: '달력' }).click();
      const overdue = page.getByRole('button', { name: '밀린 할 일', exact: true });
      await overdue.waitFor({ timeout: 5000 });
      if ((await overdue.textContent())?.trim()) throw new Error(`느낌표 옆에 글자가 있음: ${await overdue.textContent()}`);
      if (!page.url().startsWith(BASE)) throw new Error(`주소: ${page.url()}`);
      console.log('✅ 폰: 빠른 추가(할 일·일정)가 저장되고 시트가 이어짐, 밀어서 완료·내일로·삭제와 되돌리기, 길게 눌러 여러 개 고르기·저장소로, 달력 느낌표는 개수 없이');
    } catch (e) {
      fail(`폰 빠른 추가·밀기·여러 개 고르기 (${e.message})`);
    }
    if (errors.length) fail(`폰 빠른 추가 화면에서 오류: ${errors.join(' / ')}`);
    await context.close();
  }


  // 16) 미니 창: '안 하기'로 정리한 할 일의 체크 칸을 누르면 완료가 아니라 다시 할 일로
  {
    const { context, page, errors } = await loggedInContext({ viewport: { width: 1440, height: 900 } });
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
    const base = { user_id: USER_ID, completed: false, category_id: null, subcategory_id: null, date: today, due_date: null, is_dday: false, start_time: null, notes: null, series_id: null, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' };
    const rows = [
      { ...base, id: 'sk-1', title: '안 할 일', skipped: true, sort_order: 0 },
      { ...base, id: 'sk-2', title: '할 일 하나', sort_order: 1 },
    ];
    const patches = [];
    await page.route(`${SUPABASE}/rest/v1/todos**`, route => {
      const req = route.request();
      if (req.method() === 'GET') return route.fulfill({ json: Number(new URL(req.url()).searchParams.get('offset') ?? 0) ? [] : rows });
      if (req.method() === 'PATCH') patches.push(`${new URL(req.url()).searchParams.get('id')} ${req.postData() ?? ''}`);
      return route.fulfill({ status: 204, body: '' });
    });
    await page.goto(BASE);
    try {
      const btn = page.getByRole('button', { name: '미니 창 띄우기' }).first();
      await btn.waitFor({ timeout: 15000 });
      const [pip] = await Promise.all([context.waitForEvent('page', { timeout: 5000 }), btn.click()]);
      await pip.getByRole('button', { name: '안 할 일 안 하기 취소' }).click();
      for (let i = 0; i < 20 && patches.length === 0; i++) await page.waitForTimeout(100);
      const p = patches.find(x => x.startsWith('eq.sk-1')) ?? '';
      if (!p.includes('"skipped":false') || p.includes('"completed":true')) throw new Error(`저장된 내용: ${patches.join(' / ') || '없음'}`);
      await pip.getByRole('button', { name: '안 할 일 완료 처리' }).waitFor({ timeout: 3000 });
      console.log('✅ 미니 창: 안 하기로 정리한 할 일은 체크 칸을 누르면 완료가 아니라 다시 할 일로 돌아옴');
    } catch (e) {
      fail(`미니 창 안 하기 취소 (${e.message})`);
    }
    if (errors.length) fail(`미니 창(안 하기)에서 오류: ${errors.join(' / ')}`);
    await context.close();
  }

  // 22) 비밀번호 처음 정하기 / 재설정 메일, 빠른 추가를 닫았다 열어도 고르던 종류가 남음
  {
    // (가) 체험에서 이메일로 전환해 아직 비밀번호가 없는 계정
    const first = await loggedInContext();
    await first.context.addInitScript(() => {
      const session = JSON.parse(localStorage.getItem('sb-127-auth-token'));
      session.user.user_metadata = { needs_password: true };
      localStorage.setItem('sb-127-auth-token', JSON.stringify(session));
    });
    const userPuts = [];
    await first.page.route(`${SUPABASE}/auth/v1/user**`, route => {
      const req = route.request();
      if (req.method() !== 'PUT') return route.fallback();
      const body = JSON.parse(req.postData() ?? '{}');
      userPuts.push(body);
      return route.fulfill({ json: { id: USER_ID, aud: 'authenticated', role: 'authenticated', email: 'e2e@test.local', app_metadata: { providers: ['email'] }, user_metadata: {} } });
    });
    await first.page.goto(BASE);
    try {
      const page = first.page;
      await page.getByRole('button', { name: '설정', exact: true }).first().click({ timeout: 15000 });
      await page.getByRole('button', { name: '계정 · 데이터' }).first().click();
      await page.getByRole('button', { name: /비밀번호 정하기/ }).first().click();
      const dialog = page.getByRole('dialog', { name: '비밀번호 정하기' });
      await dialog.getByLabel('새 비밀번호', { exact: true }).waitFor({ timeout: 5000 });
      if (await dialog.getByLabel('현재 비밀번호').count()) throw new Error('비밀번호가 없는 계정인데 현재 비밀번호를 물음');
      await dialog.getByLabel('새 비밀번호', { exact: true }).fill('new-password-1');
      await dialog.getByLabel('새 비밀번호 확인').fill('new-password-1');
      await dialog.getByRole('button', { name: '비밀번호 정하기' }).click();
      await dialog.getByText('비밀번호를 정했어요').waitFor({ timeout: 5000 });
      const put = userPuts.find(b => b.password);
      if (!put || put.password !== 'new-password-1' || put.data?.needs_password !== null) throw new Error(`보낸 내용: ${JSON.stringify(userPuts)}`);
    } catch (e) {
      fail(`비밀번호 처음 정하기 (${e.message})`);
    }
    if (first.errors.length) fail(`비밀번호 처음 정하기에서 오류: ${first.errors.join(' / ')}`);
    await first.context.close();

    // (나) 보통 계정: 현재 비밀번호를 묻고, 없거나 잊었으면 재설정 메일을 받을 수 있음
    const normal = await loggedInContext();
    const recovers = [];
    await normal.page.route(`${SUPABASE}/auth/v1/recover**`, route => {
      recovers.push(JSON.parse(route.request().postData() ?? '{}'));
      return route.fulfill({ json: {} });
    });
    await normal.page.goto(BASE);
    try {
      const page = normal.page;
      await page.getByRole('button', { name: '설정', exact: true }).first().click({ timeout: 15000 });
      await page.getByRole('button', { name: '계정 · 데이터' }).first().click();
      await page.getByRole('button', { name: /비밀번호 변경/ }).first().click();
      const dialog = page.getByRole('dialog', { name: '비밀번호 변경' });
      await dialog.getByLabel('현재 비밀번호').waitFor({ timeout: 5000 });
      await dialog.getByRole('button', { name: /재설정 메일 받기/ }).click();
      await dialog.getByText('재설정 메일을 보냈어요').waitFor({ timeout: 5000 });
      if (recovers.length !== 1 || recovers[0].email !== 'e2e@test.local') throw new Error(`재설정 요청: ${JSON.stringify(recovers)}`);
    } catch (e) {
      fail(`비밀번호 재설정 메일 (${e.message})`);
    }
    if (normal.errors.length) fail(`비밀번호 변경에서 오류: ${normal.errors.join(' / ')}`);
    await normal.context.close();

    // (다) 폰 빠른 추가: D-Day 로 바꾸고 쓰다가 닫아도, + 로 다시 열면 종류와 글이 그대로
    const phone = await loggedInContext({ viewport: { width: 390, height: 844 } });
    const ddayPosts = [];
    await phone.page.route(`${SUPABASE}/rest/v1/ddays**`, route => {
      if (route.request().method() !== 'POST') return route.fallback();
      const row = { id: 'dd-new', user_id: USER_ID, plan: null, created_at: new Date().toISOString(), ...JSON.parse(route.request().postData() ?? '{}') };
      ddayPosts.push(row);
      return route.fulfill({ json: (route.request().headers()['accept'] ?? '').includes('vnd.pgrst.object') ? row : [row] });
    });
    await phone.page.goto(BASE);
    try {
      const page = phone.page;
      const fab = page.getByRole('button', { name: '추가', exact: true }).first();
      await fab.click({ timeout: 15000 });
      await page.getByRole('tab', { name: 'D-Day' }).click();
      await page.getByPlaceholder('어떤 날인가요?').fill('자격증 시험');
      await page.keyboard.press('Escape');
      await page.getByPlaceholder('어떤 날인가요?').waitFor({ state: 'detached', timeout: 3000 });
      await fab.click();
      const input = page.getByPlaceholder('어떤 날인가요?');
      await input.waitFor({ timeout: 3000 });
      if (await input.inputValue() !== '자격증 시험') throw new Error(`다시 열었을 때 글: ${await input.inputValue()}`);
      if (await page.getByRole('tab', { name: 'D-Day' }).getAttribute('aria-selected') !== 'true') throw new Error('다시 열었을 때 종류가 D-Day 가 아님');

      // 준비 계획과 함께 추가하면 준비 계획 화면으로 넘어가며 닫힘. 방금 추가한 글이 남아 다음에 또 채워지면 안 됨
      await page.getByText('준비 계획도 같이 세우기').click();
      await page.getByRole('dialog', { name: '빠른 추가' }).getByRole('button', { name: '추가', exact: true }).click();
      await input.waitFor({ state: 'detached', timeout: 5000 });
      if (ddayPosts.length !== 1) throw new Error(`D-Day 추가 요청: ${ddayPosts.length}번`);
      // 준비 계획 화면에는 + 버튼이 없으므로 홈으로 돌아가서 다시 엶
      await page.getByRole('navigation', { name: '주요 메뉴' }).last().getByRole('button', { name: '홈', exact: true }).click();
      await fab.click({ timeout: 5000 });
      const reopened = page.getByRole('dialog', { name: '빠른 추가' }).locator('input[type="text"], input:not([type])').first();
      await reopened.waitFor({ timeout: 3000 });
      if (await reopened.inputValue() !== '') throw new Error(`추가를 마친 뒤 다시 열었는데 글이 남아 있음: ${await reopened.inputValue()}`);
      console.log('✅ 비밀번호가 없는 계정은 현재 비밀번호 없이 처음 정하고, 보통 계정은 재설정 메일을 받을 수 있음. 빠른 추가는 닫았다 열어도 고르던 종류와 글이 남고, 추가를 마치면 비워짐');
    } catch (e) {
      fail(`빠른 추가 이어 쓰기 (${e.message})`);
    }
    if (phone.errors.length) fail(`빠른 추가 이어 쓰기에서 오류: ${phone.errors.join(' / ')}`);
    await phone.context.close();
  }

  // 19) 폰: 화면을 옮겨 다닌 뒤 뒤로 가기는 전 화면으로, 긴 메모는 쓰는 중에도 스크롤되고, 쓰자마자 새로 고쳐도 남음
  {
    const { context, page, errors } = await loggedInContext({ viewport: { width: 390, height: 844 } });
    const noteWrites = [];
    const savedNotes = []; // 새로 고친 뒤에도 만든 메모가 서버에 있는 것처럼 돌려줌
    await page.route(`${SUPABASE}/rest/v1/notes**`, route => {
      const req = route.request();
      if (req.method() === 'GET') return route.fulfill({ json: Number(new URL(req.url()).searchParams.get('offset') ?? 0) ? [] : savedNotes });
      noteWrites.push(`${req.method()} ${req.postData() ?? ''}`);
      if (req.method() !== 'POST') return route.fulfill({ status: 204, body: '' });
      const made = { created_at: new Date().toISOString(), updated_at: new Date().toISOString(), folder_id: null, pinned: false, ...JSON.parse(req.postData() ?? '{}') };
      savedNotes.push(made);
      return route.fulfill({ json: (req.headers()['accept'] ?? '').includes('vnd.pgrst.object') ? made : [made] });
    });
    await page.goto(BASE);
    try {
      const nav = page.getByRole('navigation', { name: '주요 메뉴' }).last();
      await nav.getByRole('button', { name: '달력', exact: true }).click({ timeout: 15000 });
      await nav.getByRole('button', { name: '메모', exact: true }).click();
      await page.getByRole('button', { name: '새 메모' }).first().waitFor({ timeout: 5000 });
      await nav.getByRole('button', { name: '설정', exact: true }).click();
      await page.getByRole('heading', { name: '설정' }).first().waitFor({ timeout: 5000 });
      await page.goBack();
      await page.getByRole('button', { name: '새 메모' }).first().waitFor({ timeout: 3000 });
      if (!page.url().startsWith(BASE)) throw new Error('뒤로 가기에 앱 밖으로 나감');

      // 앞으로 가기는 화면을 바꾸지 않고, 쓰고 남은 기록 칸에 올라서지도 않음 (올라서면 다음 뒤로 가기 한 번이 헛돎)
      await page.goForward().catch(() => {});
      await page.waitForTimeout(300);
      await page.getByRole('button', { name: '새 메모' }).first().waitFor({ timeout: 3000 });
      await page.goBack(); // 달력
      await page.waitForTimeout(300); // 남은 화면 기록의 문지기 칸이 다시 끼워진 뒤에 누름 (사람이 누르는 속도)
      await page.goBack(); // 홈 (더 돌아갈 화면이 없음)
      await page.waitForTimeout(300);
      await page.goForward().catch(() => {});
      await page.waitForTimeout(400);
      if (await page.evaluate(() => !!window.history.state?.moaLayer)) throw new Error('앞으로 가기를 누른 뒤 쓰고 남은 기록 칸에 올라서 있음');
      if (!page.url().startsWith(BASE)) throw new Error('앞으로 가기에 앱 밖으로 나감');
      await nav.getByRole('button', { name: '메모', exact: true }).click();
      await page.getByRole('button', { name: '새 메모' }).first().waitFor({ timeout: 5000 });

      await page.getByRole('button', { name: '새 메모' }).first().click();
      const area = page.locator('textarea').last();
      await area.fill(Array.from({ length: 70 }, (_, i) => `줄 ${i + 1} 긴 메모 테스트`).join('\n'));
      const size = await area.evaluate(el => { const box = el.closest('.overflow-y-auto'); return { area: el.clientHeight, text: el.scrollHeight, box: box.clientHeight, all: box.scrollHeight }; });
      if (size.area < size.text - 2 || size.all <= size.box) throw new Error(`입력칸이 글 길이만큼 커지지 않음 (${JSON.stringify(size)})`);
      await page.mouse.move(195, 500);
      await page.mouse.wheel(0, 500);
      await page.waitForTimeout(300);
      if (await area.evaluate(el => el.closest('.overflow-y-auto').scrollTop) < 100) throw new Error('쓰는 중에 스크롤되지 않음');

      for (let i = 0; i < 30 && !noteWrites.some(w => w.startsWith('POST')); i++) await page.waitForTimeout(100);
      await area.press('Control+End');
      await page.keyboard.type(' 마지막 글자');
      await page.reload(); // 자동 저장(0.6초)을 기다리지 않고 바로 새로 고침
      for (let i = 0; i < 50 && !noteWrites.some(w => w.includes('마지막 글자')); i++) await page.waitForTimeout(100);
      if (!noteWrites.some(w => w.includes('마지막 글자'))) throw new Error('새로 고치기 직전에 쓴 글이 저장되지 않음');
      console.log('✅ 폰: 뒤로 가기는 전 화면으로, 긴 메모는 쓰는 중에도 스크롤되고, 쓰자마자 새로 고쳐도 저장됨');
    } catch (e) {
      fail(`폰 뒤로 가기·긴 메모 (${e.message})`);
    }
    if (errors.length) fail(`폰 메모 화면에서 오류: ${errors.join(' / ')}`);
    await context.close();
  }

  // 20) 설정 > 데이터 가져오기: 없는 항목만 추가(덮어쓰지 않음), 다시 가져오면 추가할 것이 없음
  {
    const { context, page, errors } = await loggedInContext();
    const uid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
    const stored = []; // 가져오기로 서버에 들어간 D-Day (다시 읽을 때 돌려줌)
    const posts = [];
    await page.route(`${SUPABASE}/rest/v1/ddays**`, route => {
      const req = route.request();
      if (req.method() === 'GET') return route.fulfill({ json: stored });
      const rows = JSON.parse(req.postData() ?? '[]');
      posts.push({ table: 'ddays', prefer: req.headers()['prefer'] ?? '', rows });
      stored.push(...rows.map(r => ({ created_at: '2026-01-01T00:00:00Z', plan: null, ...r })));
      return route.fulfill({ json: rows.map(r => ({ id: r.id })) });
    });
    await page.route(`${SUPABASE}/rest/v1/todos**`, (route, req) => {
      if (req.method() !== 'POST') return route.fallback();
      const rows = JSON.parse(req.postData() ?? '[]');
      posts.push({ table: 'todos', prefer: req.headers()['prefer'] ?? '', rows });
      return route.fulfill({ json: rows.map(r => ({ id: r.id })) });
    });
    const file = {
      exportedAt: '2026-12-01T00:00:00.000Z', format: 'moa-db-rows-v1',
      todos: [
        { id: uid(0), user_id: USER_ID, title: '이미 있는 할 일 (바뀐 제목)', completed: true, sort_order: 0 }, // 지금 계정에 같은 id 가 있음 → 건드리지 않음
        { id: uid(900001), user_id: USER_ID, title: '백업에만 있는 할 일', completed: false, date: '2026-12-02', remind_at: '2026-12-02T00:00:00Z', sort_order: 1 },
        { id: 'not-an-id', user_id: USER_ID, title: '형식이 틀린 줄' },
      ],
      ddays: [{ id: uid(900002), user_id: USER_ID, title: '백업에만 있는 디데이', target_date: '2027-03-01', created_at: '2026-01-01T00:00:00Z' }],
      settings: { user_id: USER_ID, theme: 'dark' },
    };
    const upload = name => ({ name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
    await page.goto(BASE);
    try {
      await page.getByRole('button', { name: '설정', exact: true }).first().click({ timeout: 15000 });
      await page.getByRole('button', { name: '계정 · 데이터' }).first().click();
      await page.getByRole('button', { name: /데이터 가져오기/ }).first().click();
      const dialog = page.getByRole('dialog', { name: '데이터 가져오기' });
      await dialog.getByLabel('백업 파일').setInputFiles({ name: 'wrong.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"other"}') });
      await dialog.getByText('모아에서 내보낸 백업 파일이 아니에요').waitFor({ timeout: 5000 });
      await dialog.getByLabel('백업 파일').setInputFiles(upload('moa-backup.json'));
      await dialog.getByRole('button', { name: '2개 가져오기' }).waitFor({ timeout: 15000 });
      const cells = await dialog.locator('tbody tr').evaluateAll(trs => trs.map(tr => [...tr.children].map(td => td.textContent.trim()).join('|')));
      if (!cells.includes('할 일|1|1') || !cells.includes('D-Day|1|0')) throw new Error(`미리 보기 표: ${cells.join(' / ')}`);
      if (posts.length) throw new Error('가져오기를 누르기 전에 저장이 일어남');
      await dialog.getByRole('button', { name: '2개 가져오기' }).click();
      await dialog.getByRole('button', { name: '확인' }).waitFor({ timeout: 10000 });
      const sent = Object.fromEntries(posts.map(p => [p.table, p]));
      if (posts.length !== 2 || sent.todos?.rows.length !== 1 || sent.ddays?.rows.length !== 1) throw new Error(`보낸 것: ${JSON.stringify(posts.map(p => [p.table, p.rows.length]))}`);
      const todo = sent.todos.rows[0];
      if (todo.id !== uid(900001) || todo.user_id !== USER_ID || 'remind_at' in todo) throw new Error(`할 일 줄: ${JSON.stringify(todo)}`);
      if (!posts.every(p => p.prefer.includes('resolution=ignore-duplicates'))) throw new Error(`덮어쓰지 않는 방식이어야 함 (${posts.map(p => p.prefer).join(' / ')})`);
      await dialog.getByRole('button', { name: '확인' }).click();

      // 같은 파일을 다시: D-Day 는 서버에 들어가 있으니 이미 있음으로 셈
      await page.getByRole('button', { name: /데이터 가져오기/ }).first().click();
      await dialog.getByLabel('백업 파일').setInputFiles(upload('moa-backup.json'));
      await dialog.locator('tbody tr').first().waitFor({ timeout: 15000 });
      const again = await dialog.locator('tbody tr').evaluateAll(trs => trs.map(tr => [...tr.children].map(td => td.textContent.trim()).join('|')));
      if (!again.includes('D-Day|0|1')) throw new Error(`두 번째 미리 보기 표: ${again.join(' / ')}`);
      console.log('✅ 데이터 가져오기: 백업에서 없는 항목만 미리 보여주고 넣음 (이미 있는 것은 그대로, 다시 가져오면 늘지 않음)');
    } catch (e) {
      fail(`데이터 가져오기 (${e.message})`);
    }
    if (errors.length) fail(`데이터 가져오기에서 오류: ${errors.join(' / ')}`);
    await context.close();
  }

  // 21) 타임박스: 자정을 넘는 블록 만들기, 어제 시작한 블록이 오늘 칸에 이어서 보임 (수요일 낮으로 시계를 고정)
  {
    const { context, page, errors, seen } = await loggedInContext({ fixedTime: '2026-11-18T10:00:00+09:00' });
    const block = {
      id: 'tb-night', user_id: USER_ID, todo_id: null, title: '밤샘 공부', color: null, completed: false, series_id: null,
      start_at: '2026-11-17T22:00:00+09:00', end_at: '2026-11-18T01:30:00+09:00', remind_minutes: null, notified_at: null, created_at: '2026-01-01T00:00:00Z',
    };
    await page.route(`${SUPABASE}/rest/v1/timeblocks**`, (route, req) => (req.method() === 'GET' ? route.fulfill({ json: [block] }) : route.fallback()));
    await page.goto(`${BASE}/?screen=timebox`);
    try {
      // 화요일 22:00 에 시작한 블록이 화요일 칸과 수요일 칸 두 곳에 같은 시간으로 보임
      const parts = page.getByText('밤샘 공부');
      await parts.first().waitFor({ timeout: 15000 });
      for (let i = 0; i < 20 && await parts.count() < 2; i++) await page.waitForTimeout(100);
      if (await parts.count() !== 2) throw new Error(`자정을 넘는 블록이 ${await parts.count()}곳에 보임 (2곳이어야 함)`);

      await page.getByRole('button', { name: /^추가$|타임박스 추가/ }).first().click();
      await page.getByPlaceholder('무엇을 할까요?').fill('야간 근무');
      const modal = page.getByRole('dialog', { name: '타임박스 추가' });
      await modal.getByLabel('시작 시간').fill('23:00');
      await modal.getByLabel('끝 시간').fill('00:30');
      await modal.getByText(/다음 날 00:30까지/).waitFor({ timeout: 3000 });
      await modal.getByRole('button', { name: '추가', exact: true }).click();
      for (let i = 0; i < 30 && seen.timeblockInserts.length === 0; i++) await page.waitForTimeout(100);
      const row = seen.timeblockInserts.flat()[0];
      const minutes = row ? (new Date(row.end_at) - new Date(row.start_at)) / 60000 : 0;
      if (minutes !== 90) throw new Error(`저장된 길이: ${minutes}분 (${JSON.stringify(row)})`);
      console.log('✅ 타임박스: 23:00 ~ 다음 날 00:30 블록이 90분으로 저장되고, 자정을 넘는 블록이 두 날짜 칸에 이어서 보임');
    } catch (e) {
      fail(`자정을 넘는 타임박스 (${e.message})`);
    }
    if (errors.length) fail(`자정을 넘는 타임박스에서 오류: ${errors.join(' / ')}`);
    await context.close();
  }

  // 18) 저장소: 입력칸은 + 누른 곳에만 열리고, 빈 하위 카테고리·카테고리는 칩 한 줄, 칩으로 추가·끌어 옮기기, 묶음 안 순서 바꾸기
  {
    const { context, page, errors } = await loggedInContext({ viewport: { width: 1440, height: 2000 } });
    const base = { user_id: USER_ID, completed: false, date: null, due_date: null, is_dday: false, start_time: null, notes: null, series_id: null, skipped: false, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' };
    const cats = [['c-school', '학교'], ['c-home', '집안일']].map(([id, name], i) => ({ id, user_id: USER_ID, name, color: '#4F73A8', description: null, is_default: false, sort_order: i, created_at: '2026-01-01T00:00:00Z' }));
    const subs = [['s-paper', '논문'], ['s-class', '수업'], ['s-club', '동아리']].map(([id, name], i) => ({ id, user_id: USER_ID, category_id: 'c-school', name, sort_order: i, notes: null, created_at: '2026-01-01T00:00:00Z' }));
    const rows = [
      { ...base, id: 'r1', title: '관련 연구 정리', category_id: 'c-school', subcategory_id: 's-paper', sort_order: 1 },
      { ...base, id: 'r2', title: '그래프 다시 그리기', category_id: 'c-school', subcategory_id: 's-paper', sort_order: 2 },
      { ...base, id: 'r3', title: '초록 쓰기', category_id: 'c-school', subcategory_id: 's-paper', sort_order: 3 },
      { ...base, id: 'r4', title: '학생증 재발급', category_id: 'c-school', subcategory_id: null, sort_order: 4 },
    ];
    const writes = [];
    await page.route(`${SUPABASE}/rest/v1/**`, route => {
      const req = route.request();
      const url = new URL(req.url());
      const table = url.pathname.replace('/rest/v1/', '');
      if (req.method() !== 'GET') {
        writes.push(`${req.method()} ${table} ${url.search} ${req.postData() ?? ''}`);
        const body = JSON.parse(req.postData() || 'null');
        return route.fulfill({ json: Array.isArray(body) ? body : body ? [body] : [] });
      }
      const first = !Number(url.searchParams.get('offset') ?? 0);
      if (table === 'todos') return route.fulfill({ json: first ? rows : [] });
      if (table === 'categories') return route.fulfill({ json: cats });
      if (table === 'subcategories') return route.fulfill({ json: subs });
      return route.fallback();
    });
    const wrote = async (test, what) => {
      for (let i = 0; i < 30 && !writes.some(test); i++) await page.waitForTimeout(100);
      if (!writes.some(test)) throw new Error(`${what} 저장 안 됨: ${writes.join(' | ')}`);
    };
    const dragTo = async (from, x, y) => {
      const b = await from.boundingBox();
      const left = (await page.locator('main h1', { hasText: '저장소' }).boundingBox()).x + 10; // 줄 왼쪽 끝 끌기 손잡이
      await page.mouse.move(left, b.y + b.height / 2);
      await page.mouse.down();
      await page.mouse.move(left + 5, b.y + b.height / 2 + 10, { steps: 5 });
      await page.mouse.move(x, y, { steps: 20 });
      await page.waitForTimeout(150);
      await page.mouse.up();
    };
    try {
      await page.goto(BASE);
      await page.getByRole('button', { name: '저장소', exact: true }).first().click({ timeout: 15000 });
      await page.getByText('관련 연구 정리').waitFor({ timeout: 10000 });
      // 항상 떠 있는 입력칸은 화면 아래 하나뿐
      if (await page.getByRole('textbox').count() !== 1) throw new Error(`입력칸 ${await page.getByRole('textbox').count()}개 (아래 입력창 하나여야 함)`);
      // 빈 하위 카테고리(수업·동아리)와 빈 카테고리(집안일)는 칩으로
      for (const t of ['수업에 추가', '동아리에 추가', '집안일만 보기']) await page.locator(`button[title="${t}"]`).waitFor({ timeout: 3000 });
      // 하위 카테고리 + → 입력칸 → Enter로 저장, 입력칸은 이어서 열려 있음, Esc로 닫힘
      await page.getByRole('button', { name: '논문에 추가' }).click();
      const input = page.getByRole('textbox', { name: '논문에 추가' });
      await input.fill('참고문헌 정리');
      await input.press('Enter');
      await wrote(w => w.startsWith('POST todos') && w.includes('참고문헌 정리') && w.includes('"subcategory_id":"s-paper"'), '논문에 추가');
      // 저장 요청이 나간 뒤 저장이 끝나야 입력칸이 비워지므로 잠깐 기다림 (CI가 느리면 바로 보면 아직 글자가 남아 있음)
      for (let i = 0; i < 30 && (await input.inputValue()); i++) await page.waitForTimeout(100);
      if (!(await input.isVisible()) || await input.inputValue()) throw new Error('추가한 뒤 입력칸이 비어서 열려 있어야 함');
      await input.press('Escape');
      if (await input.isVisible()) throw new Error('Esc로 입력칸이 닫혀야 함');
      // 쓰던 글이 있는 채로 다른 칩을 누르면 글자가 새 입력칸으로 따라감 (사라지지 않음)
      await page.getByRole('button', { name: '논문에 추가' }).click();
      await input.fill('쓰던 글');
      await page.locator('button[title="수업에 추가"]').click();
      if (await page.getByRole('textbox', { name: '수업에 추가' }).inputValue() !== '쓰던 글') throw new Error('다른 곳 + 를 누르니 쓰던 글이 사라짐');
      // 빈 칩을 누르면 그 자리에서 추가
      await page.locator('button[title="수업에 추가"]').click();
      await page.getByRole('textbox', { name: '수업에 추가' }).fill('중간고사 범위');
      await page.getByRole('textbox', { name: '수업에 추가' }).press('Enter');
      await wrote(w => w.startsWith('POST todos') && w.includes('중간고사 범위') && w.includes('"subcategory_id":"s-class"'), '빈 칩으로 수업에 추가');
      await page.getByRole('textbox', { name: '수업에 추가' }).press('Escape');
      // 할 일을 빈 칩(동아리) 위로 끌어 놓으면 그 하위 카테고리로 옮겨짐
      const club = await page.locator('button[title="동아리에 추가"]').boundingBox();
      await dragTo(page.getByText('학생증 재발급'), club.x + club.width / 2, club.y + club.height / 2);
      await wrote(w => w.startsWith('PATCH todos') && w.includes('r4') && w.includes('"subcategory_id":"s-club"'), '동아리 칩으로 옮기기');
      // 같은 묶음 안에서 한 줄 아래로 끌면 순서가 바뀜 (줄이 여러 개인 묶음)
      const second = await page.getByText('그래프 다시 그리기').boundingBox();
      await dragTo(page.getByText('관련 연구 정리'), (await page.locator('main h1', { hasText: '저장소' }).boundingBox()).x + 15, second.y + second.height / 2 + 15);
      await wrote(w => w.includes('reorder_items') && w.indexOf('"r2"') < w.indexOf('"r1"') && w.includes('"r1"'), '묶음 안 순서 바꾸기');
      console.log('✅ 저장소: 입력칸은 + 누른 곳에만, 빈 분류는 칩 한 줄, 칩으로 추가·끌어 옮기기, 묶음 안 순서 바꾸기가 저장됨');
    } catch (e) {
      fail(`저장소 (${e.message})`);
    }
    if (errors.length) fail(`저장소 화면에서 오류: ${errors.join(' / ')}`);
    await context.close();
  }

  // 23) 끝난 카테고리 보관하기: 고르는 칸·홈·저장소에서 빠지고 달력에는 남음, 다시 꺼내면 돌아옴
  {
    const { context, page, errors } = await loggedInContext({ viewport: { width: 1440, height: 1000 } });
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
    const yesterday = (() => { const d = new Date(`${today}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); })();
    const base = { user_id: USER_ID, completed: false, due_date: null, is_dday: false, start_time: null, notes: null, series_id: null, skipped: false, subcategory_id: null, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' };
    const cats = [['c-school', '학교'], ['c-toeic', '토익']].map(([id, name], i) => ({ id, user_id: USER_ID, name, color: '#4F73A8', description: null, is_default: false, sort_order: i, created_at: '2026-01-01T00:00:00Z' }));
    const rows = [
      { ...base, id: 'a1', title: '과제 내기', category_id: 'c-school', date: today, sort_order: 1 },
      { ...base, id: 'a2', title: '토익 모의고사', category_id: 'c-toeic', date: today, sort_order: 2 },
      { ...base, id: 'a3', title: '토익 오답 정리', category_id: 'c-toeic', date: yesterday, sort_order: 3 },
      { ...base, id: 'a4', title: '토익 단어장 사기', category_id: 'c-toeic', date: null, sort_order: 4 },
      { ...base, id: 'a5', title: '학생증 재발급', category_id: 'c-school', date: null, sort_order: 5 },
    ];
    const writes = [];
    await page.route(`${SUPABASE}/rest/v1/**`, route => {
      const req = route.request();
      const url = new URL(req.url());
      const table = url.pathname.replace('/rest/v1/', '');
      if (req.method() !== 'GET') {
        writes.push(`${req.method()} ${table} ${url.search} ${req.postData() ?? ''}`);
        return route.fulfill({ json: [] });
      }
      const first = !Number(url.searchParams.get('offset') ?? 0);
      if (table === 'todos') return route.fulfill({ json: first ? rows : [] });
      if (table === 'categories') return route.fulfill({ json: cats });
      if (table === 'subcategories') return route.fulfill({ json: [] });
      return route.fallback();
    });
    const wrote = async (test, what) => {
      for (let i = 0; i < 30 && !writes.some(test); i++) await page.waitForTimeout(100);
      if (!writes.some(test)) throw new Error(`${what} 저장 안 됨: ${writes.join(' | ')}`);
    };
    const nav = name => page.getByRole('button', { name, exact: true }).first().click();
    const main = page.locator('main');
    try {
      await page.goto(BASE);
      await main.getByText('토익 모의고사').waitFor({ timeout: 15000 }); // 보관 전에는 홈 오늘 할 일에 보임
      if (!(await main.getByText(/밀린 할 일 1개/).count())) throw new Error('보관 전에는 어제 못 끝낸 토익 할 일이 밀린 할 일로 셈해져야 함');
      await nav('설정');
      await page.getByRole('button', { name: '할 일 정리' }).first().click(); // 컴퓨터 설정은 왼쪽 분류에서 고름
      await page.getByRole('button', { name: /카테고리 관리/ }).first().click();
      await page.getByRole('heading', { name: '카테고리 관리' }).waitFor({ timeout: 5000 });
      // 보관 버튼 → 무슨 일이 생기는지 안내 → 보관
      await page.getByRole('button', { name: '토익 보관' }).click();
      const note = page.getByRole('status').filter({ hasText: '보관하면' });
      await note.waitFor({ timeout: 3000 });
      if (!/할 일 3개는 지워지지 않고/.test(await note.innerText()) || !/끝내지 않은 할 일 3개/.test(await note.innerText())) throw new Error(`안내 문구: ${await note.innerText()}`);
      await page.getByRole('button', { name: '보관', exact: true }).click();
      await wrote(w => w.startsWith('PATCH categories') && w.includes('c-toeic') && /"archived_at":"20/.test(w), '보관');
      await page.getByText('토익을 보관했어요').waitFor({ timeout: 3000 });
      if (await page.getByRole('button', { name: '토익 보관' }).count()) throw new Error('보관한 카테고리가 쓰는 중 목록에 남아 있음');
      await page.getByRole('button', { name: /보관한 카테고리 1개/ }).click();
      await page.getByRole('button', { name: '토익 다시 꺼내기' }).waitFor({ timeout: 3000 });
      // 같은 이름으로 새로 만들면 보관함에 있다고 알려줌
      await page.getByRole('button', { name: '카테고리 추가' }).click();
      await page.getByPlaceholder('카테고리 이름').fill('토익');
      await page.getByRole('button', { name: '추가', exact: true }).click();
      await page.getByText(/'토익'은 보관한 카테고리에 있어요/).waitFor({ timeout: 3000 });
      if (writes.some(w => w.startsWith('POST categories'))) throw new Error('같은 이름의 카테고리가 새로 만들어짐');
      await page.getByRole('button', { name: '취소' }).first().click();

      // 홈: 오늘 할 일과 밀린 할 일에서 빠짐
      await nav('홈');
      await main.getByText('과제 내기').waitFor({ timeout: 5000 });
      if (await main.getByText('토익 모의고사').count()) throw new Error('홈 오늘 할 일에 보관한 카테고리의 할 일이 보임');
      if (await main.getByText(/밀린 할 일 \d+개/).count()) throw new Error('보관한 카테고리의 할 일이 밀린 할 일로 셈해짐');
      // 저장소: 보관한 카테고리와 그 할 일이 안 보임
      await nav('저장소');
      await main.getByText('학생증 재발급').waitFor({ timeout: 5000 });
      if (await main.getByText('토익 단어장 사기').count()) throw new Error('저장소에 보관한 카테고리의 할 일이 보임');
      if (await main.getByRole('button', { name: /토익/ }).count()) throw new Error('저장소에 보관한 카테고리 칩·필터가 보임');
      // 달력: 지난 기록으로 남음 (월 달력은 카테고리 이름으로 묶어 보여줌)
      await nav('달력');
      await main.getByText('토익').first().waitFor({ timeout: 5000 });
      console.log('✅ 카테고리 보관: 홈·밀린 할 일·저장소에서 빠지고 달력에는 남음, 같은 이름은 보관함 안내');

      // 다시 꺼내기 → 목록 맨 아래로, 홈에 다시 보임
      await nav('설정');
      await page.getByRole('button', { name: '할 일 정리' }).first().click(); // 컴퓨터 설정은 왼쪽 분류에서 고름
      await page.getByRole('button', { name: /카테고리 관리/ }).first().click();
      await page.getByRole('button', { name: /보관한 카테고리 1개/ }).click();
      await page.getByRole('button', { name: '토익 다시 꺼내기' }).click();
      await wrote(w => w.startsWith('PATCH categories') && w.includes('c-toeic') && w.includes('"archived_at":null') && w.includes('"sort_order":2'), '다시 꺼내기');
      await page.getByRole('button', { name: '토익 보관' }).waitFor({ timeout: 3000 });
      if (await page.getByRole('button', { name: /보관한 카테고리/ }).count()) throw new Error('다 꺼냈는데 보관한 카테고리 칸이 남아 있음');
      await nav('홈');
      await main.getByText('토익 모의고사').waitFor({ timeout: 5000 });
      console.log('✅ 카테고리 다시 꺼내기: 쓰는 중 목록 맨 아래로 돌아오고 홈에 다시 보임');
    } catch (e) {
      fail(`카테고리 보관 (${e.message})`);
    }
    if (errors.length) fail(`카테고리 보관 화면에서 오류: ${errors.join(' / ')}`);
    await context.close();
  }

  // 24) 끝난 하위카테고리 보관하기: 카테고리는 그대로 두고 그 하위카테고리만 홈·밀린 할 일·저장소에서 빠짐, 되돌리기·다시 꺼내기
  {
    const { context, page, errors } = await loggedInContext({ viewport: { width: 1440, height: 1000 } });
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
    const yesterday = (() => { const d = new Date(`${today}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); })();
    const base = { user_id: USER_ID, completed: false, due_date: null, is_dday: false, start_time: null, notes: null, series_id: null, skipped: false, category_id: 'c-school', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' };
    const cats = [{ id: 'c-school', user_id: USER_ID, name: '학교', color: '#4F73A8', description: null, is_default: false, sort_order: 0, created_at: '2026-01-01T00:00:00Z' }];
    const subs = [['s-1', '1학기'], ['s-2', '2학기']].map(([id, name], i) => ({ id, user_id: USER_ID, category_id: 'c-school', name, notes: null, sort_order: i, created_at: '2026-01-01T00:00:00Z' }));
    const rows = [
      { ...base, id: 'b1', title: '기말 과제 내기', subcategory_id: 's-1', date: today, sort_order: 1 },
      { ...base, id: 'b2', title: '기말 오답 정리', subcategory_id: 's-1', date: yesterday, sort_order: 2 },
      { ...base, id: 'b3', title: '노트 스캔하기', subcategory_id: 's-1', date: null, sort_order: 3 },
      { ...base, id: 'b4', title: '수강신청 하기', subcategory_id: 's-2', date: today, sort_order: 4 },
      { ...base, id: 'b5', title: '학생증 재발급', subcategory_id: null, date: null, sort_order: 5 },
    ];
    const writes = [];
    await page.route(`${SUPABASE}/rest/v1/**`, route => {
      const req = route.request();
      const url = new URL(req.url());
      const table = url.pathname.replace('/rest/v1/', '');
      if (req.method() !== 'GET') {
        writes.push(`${req.method()} ${table} ${url.search} ${req.postData() ?? ''}`);
        return route.fulfill({ json: [] });
      }
      const first = !Number(url.searchParams.get('offset') ?? 0);
      if (table === 'todos') return route.fulfill({ json: first ? rows : [] });
      if (table === 'categories') return route.fulfill({ json: cats });
      if (table === 'subcategories') return route.fulfill({ json: first ? subs : [] });
      return route.fallback();
    });
    const wrote = async (test, what) => {
      for (let i = 0; i < 30 && !writes.some(test); i++) await page.waitForTimeout(100);
      if (!writes.some(test)) throw new Error(`${what} 저장 안 됨: ${writes.join(' | ')}`);
    };
    const nav = name => page.getByRole('button', { name, exact: true }).first().click();
    const main = page.locator('main');
    const openSubcats = async () => {
      await nav('설정');
      await page.getByRole('button', { name: '할 일 정리' }).first().click(); // 컴퓨터 설정은 왼쪽 분류에서 고름
      await page.getByRole('button', { name: /카테고리 관리/ }).first().click();
      await page.getByRole('heading', { name: '카테고리 관리' }).waitFor({ timeout: 5000 });
      await page.getByRole('button', { name: '하위카테고리 관리' }).first().click();
    };
    try {
      await page.goto(BASE);
      await main.getByText('기말 과제 내기').waitFor({ timeout: 15000 });
      if (!(await main.getByText(/밀린 할 일 1개/).count())) throw new Error('보관 전에는 어제 못 끝낸 1학기 할 일이 밀린 할 일로 셈해져야 함');
      await openSubcats();
      // 보관 → 안내 → 보관 → 되돌리기 (원래 자리 그대로)
      await page.getByRole('button', { name: '1학기 보관' }).click();
      const note = page.getByRole('status').filter({ hasText: '보관하면' });
      await note.waitFor({ timeout: 3000 });
      if (!/할 일 3개는 지워지지 않고/.test(await note.innerText()) || !/끝내지 않은 할 일 3개/.test(await note.innerText())) throw new Error(`안내 문구: ${await note.innerText()}`);
      await page.getByRole('button', { name: '보관', exact: true }).click();
      await wrote(w => w.startsWith('PATCH subcategories') && w.includes('s-1') && /"archived_at":"20/.test(w), '하위카테고리 보관');
      if (writes.some(w => w.startsWith('PATCH categories'))) throw new Error('하위카테고리를 보관했는데 카테고리가 바뀜');
      await page.getByText('1학기를 보관했어요').waitFor({ timeout: 3000 });
      await page.getByRole('button', { name: '되돌리기' }).click();
      await wrote(w => w.startsWith('PATCH subcategories') && w.includes('s-1') && w.includes('"archived_at":null') && !w.includes('sort_order'), '되돌리기');
      await page.getByRole('button', { name: '1학기 보관' }).waitFor({ timeout: 3000 });
      // 다시 보관
      await page.getByRole('button', { name: '1학기 보관' }).click();
      await page.getByRole('button', { name: '보관', exact: true }).click();
      await page.getByRole('button', { name: /보관한 하위카테고리 1개/ }).waitFor({ timeout: 3000 });
      if (await page.getByRole('button', { name: '1학기 보관' }).count()) throw new Error('보관한 하위카테고리가 쓰는 중 목록에 남아 있음');
      if (!(await page.getByRole('button', { name: '학교 보관' }).count())) throw new Error('카테고리는 그대로 쓰는 중이어야 함');
      if ((await page.getByRole('button', { name: '하위카테고리 관리' }).first().innerText()).trim() !== '1') throw new Error('카테고리 줄의 하위카테고리 수는 쓰는 중인 것만 세야 함');
      await page.getByRole('button', { name: /보관한 하위카테고리 1개/ }).click();
      await page.getByRole('button', { name: '1학기 다시 꺼내기' }).waitFor({ timeout: 3000 });
      // 같은 이름으로 새로 만들면 보관함에 있다고 알려줌
      await page.getByRole('button', { name: '하위카테고리 추가' }).click();
      await page.getByPlaceholder('하위카테고리 이름').fill('1학기');
      await page.getByPlaceholder('하위카테고리 이름').press('Enter');
      await page.getByText(/'1학기'는 보관한 하위카테고리에 있어요/).waitFor({ timeout: 3000 });
      if (writes.some(w => w.startsWith('POST subcategories'))) throw new Error('같은 이름의 하위카테고리가 새로 만들어짐');

      // 홈: 그 하위카테고리의 할 일만 빠지고 같은 카테고리의 다른 할 일은 그대로
      await nav('홈');
      await main.getByText('수강신청 하기').waitFor({ timeout: 5000 });
      if (await main.getByText('기말 과제 내기').count()) throw new Error('홈 오늘 할 일에 보관한 하위카테고리의 할 일이 보임');
      if (await main.getByText(/밀린 할 일 \d+개/).count()) throw new Error('보관한 하위카테고리의 할 일이 밀린 할 일로 셈해짐');
      // 저장소: 그 하위카테고리 묶음·칩과 할 일이 안 보임
      await nav('저장소');
      await main.getByText('학생증 재발급').waitFor({ timeout: 5000 });
      if (await main.getByText('노트 스캔하기').count()) throw new Error('저장소에 보관한 하위카테고리의 할 일이 보임');
      if (await main.getByText('1학기', { exact: true }).count()) throw new Error('저장소에 보관한 하위카테고리 묶음·칩이 보임');
      if (!(await main.getByText('2학기', { exact: true }).count())) throw new Error('저장소에 쓰는 중인 하위카테고리 칩이 안 보임');
      // 달력: 지난 기록으로 남음 (월 달력은 하위카테고리 이름으로 묶어 보여줌)
      await nav('달력');
      await main.getByText('1학기').first().waitFor({ timeout: 5000 });
      console.log('✅ 하위카테고리 보관: 카테고리는 그대로, 그 할 일만 홈·밀린 할 일·저장소에서 빠지고 달력에는 남음, 되돌리기, 같은 이름 안내');

      // 다시 꺼내기 → 그 카테고리 하위 목록 맨 아래로, 홈에 다시 보임
      await openSubcats();
      await page.getByRole('button', { name: /보관한 하위카테고리 1개/ }).click();
      await page.getByRole('button', { name: '1학기 다시 꺼내기' }).click();
      await wrote(w => w.startsWith('PATCH subcategories') && w.includes('s-1') && w.includes('"archived_at":null') && w.includes('"sort_order":2'), '다시 꺼내기');
      await page.getByRole('button', { name: '1학기 보관' }).waitFor({ timeout: 3000 });
      if (await page.getByRole('button', { name: /보관한 하위카테고리/ }).count()) throw new Error('다 꺼냈는데 보관한 하위카테고리 칸이 남아 있음');
      await nav('홈');
      await main.getByText('기말 과제 내기').waitFor({ timeout: 5000 });
      console.log('✅ 하위카테고리 다시 꺼내기: 하위 목록 맨 아래로 돌아오고 홈에 다시 보임');
    } catch (e) {
      fail(`하위카테고리 보관 (${e.message})`);
    }
    if (errors.length) fail(`하위카테고리 보관 화면에서 오류: ${errors.join(' / ')}`);
    await context.close();
  }

  await browser.close();
} finally {
  server.kill();
}
