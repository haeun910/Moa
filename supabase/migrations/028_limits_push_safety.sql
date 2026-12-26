-- ============================================================
-- 알림 서버 보호와 남은 칸의 제한 (2026-12 점검 6, 7, S3, S4)
-- 1) 알림 받을 주소는 알림 서비스(구글, 애플, 모질라, 마이크로소프트) 주소만, 한 사람당 기기 10대까지
-- 2) 테스트 알림은 10초에 한 번, 하루 30번까지
-- 3) 알림 발송: 한 번에 500개씩 나눠 가져가도록 (오전 9시처럼 몰릴 때 빠지지 않게)
-- 4) 길이 제한이 없던 칸(시간, 색, 월, 기기 정보, 설정)에 제한, 계정당 항목 수 상한
-- 여러 번 실행해도 안전합니다. 실행한 뒤 Edge Function send-timebox-push 를 다시 배포하세요.
--   (함수를 먼저 배포해도, SQL을 먼저 실행해도 알림은 계속 나갑니다)
-- ============================================================

-- ── 1) 알림 받을 주소 검사 ──
-- 알림 서비스(구글, 애플, 모질라, 마이크로소프트)의 주소만 허용.
-- 주소의 호스트 부분에는 영문 소문자·숫자·하이픈·점만 올 수 있고 바로 뒤에 /가 와야 하므로 '#', '@', '?'로 속일 수 없음
create or replace function public.is_push_endpoint_allowed(p_endpoint text)
returns boolean
language sql
immutable
set search_path = public
as $$
  select p_endpoint is not null
     and char_length(p_endpoint) <= 2048
     and p_endpoint ~ '^https://(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)+push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)/[^[:space:]]*$';
$$;

-- ── 4) 길이·개수 제한 (not valid: 이미 저장된 행은 검사하지 않고, 앞으로 넣거나 고치는 행부터 적용) ──
do $$
declare
  c record;
begin
  for c in select * from (values
    ('categories', 'categories_color_length', $c$char_length(color) <= 32$c$),
    ('todos', 'todos_start_time_length', $c$char_length(start_time) <= 8$c$),
    ('todos', 'todos_end_time_length', $c$char_length(end_time) <= 8$c$),
    ('schedules', 'schedules_start_time_length', $c$char_length(start_time) <= 8$c$),
    ('schedules', 'schedules_end_time_length', $c$char_length(end_time) <= 8$c$),
    ('monthly_goals', 'monthly_goals_month_length', $c$char_length(month) <= 10$c$),
    ('timeblocks', 'timeblocks_color_length', $c$char_length(color) <= 32$c$),
    ('feedback', 'feedback_app_version_length', $c$char_length(app_version) <= 32$c$),
    ('user_settings', 'user_settings_text_length', $c$char_length(theme) <= 20 and char_length(default_screen) <= 20 and char_length(list_sort_by) <= 20 and char_length(calendar_text_size) <= 20$c$),
    ('user_settings', 'user_settings_list_size', $c$cardinality(hidden_category_ids) <= 500 and cardinality(hidden_features) <= 20 and char_length(array_to_string(hidden_features, ',')) <= 200$c$),
    ('push_subscriptions', 'push_subscriptions_endpoint_allowed', $c$public.is_push_endpoint_allowed(endpoint)$c$),
    ('push_subscriptions', 'push_subscriptions_key_length', $c$char_length(p256dh) <= 200 and char_length(auth) <= 100$c$),
    ('push_subscriptions', 'push_subscriptions_meta_length', $c$char_length(time_zone) <= 64 and char_length(user_agent) <= 500$c$)
  ) as t(tbl, name, expr) loop
    begin
      execute format('alter table public.%I add constraint %I check (%s) not valid', c.tbl, c.name, c.expr);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

-- 웹 푸시 구독 등록: 같은 브라우저에서 다른 계정으로 로그인하면 기존 줄을 지우고 새로 등록
-- 알림 서비스가 아닌 주소는 받지 않고, 기기 정보는 길이를 잘라서 넣음
create or replace function public.register_push_subscription(
  p_endpoint text, p_p256dh text, p_auth text, p_time_zone text, p_user_agent text
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  if not public.is_push_endpoint_allowed(p_endpoint) then
    raise exception 'moa_push_endpoint: push endpoint is not an allowed push service' using errcode = '22023';
  end if;
  delete from public.push_subscriptions where endpoint = p_endpoint;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, time_zone, user_agent)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_time_zone, 64), left(p_user_agent, 500));
end;
$$;

revoke all on function public.register_push_subscription(text, text, text, text, text) from public, anon;
grant execute on function public.register_push_subscription(text, text, text, text, text) to authenticated;

-- 한 사람이 알림 받을 기기는 최근 10대까지 (넘으면 가장 오래된 것부터 지움)
create or replace function public.trim_push_subscriptions()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.push_subscriptions
   where id in (
     select p.id from public.push_subscriptions p
      where p.user_id = new.user_id
      order by (p.id = new.id) desc, p.created_at desc
      offset 10
   );
  return null;
end;
$$;

drop trigger if exists push_subscriptions_trim on public.push_subscriptions;
create trigger push_subscriptions_trim
  after insert on public.push_subscriptions
  for each row execute function public.trim_push_subscriptions();

-- ── 2) 테스트 알림 횟수 제한 ──
-- 테스트 알림 횟수 제한: 10초에 한 번, 하루 30번 (발송 함수만 읽고 씀. 정책이 없어서 사용자는 접근할 수 없음)
create table if not exists public.push_test_log (
  user_id  uuid primary key references auth.users(id) on delete cascade,
  day      date not null default current_date,
  sent     integer not null default 0,
  last_at  timestamptz not null default now()
);
alter table public.push_test_log enable row level security;

-- 'ok' = 보내도 됨, 'wait' = 방금 보냄(10초 안), 'daily' = 오늘 30번을 다 씀
create or replace function public.claim_push_test(p_user_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.push_test_log;
begin
  insert into public.push_test_log (user_id, day, sent, last_at)
  values (p_user_id, current_date, 0, clock_timestamp() - interval '1 hour')
  on conflict (user_id) do nothing;
  select * into r from public.push_test_log where user_id = p_user_id for update;
  if r.day <> current_date then
    r.day := current_date;
    r.sent := 0;
  end if;
  if r.last_at > clock_timestamp() - interval '10 seconds' then
    return 'wait';
  end if;
  if r.sent >= 30 then
    return 'daily';
  end if;
  update public.push_test_log set day = r.day, sent = r.sent + 1, last_at = clock_timestamp() where user_id = p_user_id;
  return 'ok';
end;
$$;

revoke all on function public.claim_push_test(uuid) from public, anon, authenticated;
grant execute on function public.claim_push_test(uuid) to service_role;

-- ── 4) 계정당 항목 수 상한 ──
-- 한 계정이 만들 수 있는 항목 수 상한 (프로그램으로 직접 요청해 DB를 채우는 것을 막음. 보통 사용자는 닿지 않는 넉넉한 값)
-- 한 번의 추가(여러 줄이어도)마다 한 번만 셈
create or replace function public.enforce_row_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  over_user uuid;
begin
  -- 같은 계정의 추가는 한 번에 하나씩만 세도록 줄을 세움 (거래가 끝날 때 풀림).
  -- 안 그러면 동시에 들어온 추가가 서로의 아직 확정되지 않은 줄을 못 보고 모두 통과해 상한을 넘김.
  -- 표와 상관없이 계정 하나에 잠금 하나라, 여러 표에 넣는 거래끼리 순서가 엇갈려 멈추는 일이 없음
  perform pg_advisory_xact_lock(hashtext('moa_row_limit'), hashtext(u::text))
    from (select distinct user_id as u from inserted_rows order by 1) s;
  execute format(
    'select t.user_id from public.%I t
      where t.user_id in (select distinct user_id from inserted_rows)
      group by t.user_id having count(*) > $1 limit 1', tg_table_name)
    into over_user using tg_argv[0]::integer;
  if over_user is not null then
    raise exception 'moa_row_limit: % rows per account are limited to %', tg_table_name, tg_argv[0] using errcode = 'P0001';
  end if;
  return null;
end;
$$;

revoke all on function public.enforce_row_limit() from public, anon, authenticated;

drop trigger if exists todos_row_limit on public.todos;
create trigger todos_row_limit
  after insert on public.todos
  referencing new table as inserted_rows
  for each statement execute function public.enforce_row_limit('30000');
drop trigger if exists schedules_row_limit on public.schedules;
create trigger schedules_row_limit
  after insert on public.schedules
  referencing new table as inserted_rows
  for each statement execute function public.enforce_row_limit('20000');
drop trigger if exists timeblocks_row_limit on public.timeblocks;
create trigger timeblocks_row_limit
  after insert on public.timeblocks
  referencing new table as inserted_rows
  for each statement execute function public.enforce_row_limit('30000');
drop trigger if exists notes_row_limit on public.notes;
create trigger notes_row_limit
  after insert on public.notes
  referencing new table as inserted_rows
  for each statement execute function public.enforce_row_limit('3000');
drop trigger if exists note_folders_row_limit on public.note_folders;
create trigger note_folders_row_limit
  after insert on public.note_folders
  referencing new table as inserted_rows
  for each statement execute function public.enforce_row_limit('200');
drop trigger if exists categories_row_limit on public.categories;
create trigger categories_row_limit
  after insert on public.categories
  referencing new table as inserted_rows
  for each statement execute function public.enforce_row_limit('200');
drop trigger if exists subcategories_row_limit on public.subcategories;
create trigger subcategories_row_limit
  after insert on public.subcategories
  referencing new table as inserted_rows
  for each statement execute function public.enforce_row_limit('1000');
drop trigger if exists monthly_goals_row_limit on public.monthly_goals;
create trigger monthly_goals_row_limit
  after insert on public.monthly_goals
  referencing new table as inserted_rows
  for each statement execute function public.enforce_row_limit('2000');
drop trigger if exists ddays_row_limit on public.ddays;
create trigger ddays_row_limit
  after insert on public.ddays
  referencing new table as inserted_rows
  for each statement execute function public.enforce_row_limit('2000');
drop trigger if exists feedback_row_limit on public.feedback;
create trigger feedback_row_limit
  after insert on public.feedback
  referencing new table as inserted_rows
  for each statement execute function public.enforce_row_limit('200');

-- ── 3) 알림을 나눠서 가져가기 ──
-- 인자가 생겨서 예전 함수(인자 없음)는 지우고 다시 만듦. 인자를 주지 않고 불러도 500개씩 동작함
drop function if exists public.claim_due_timeblock_reminders();
drop function if exists public.claim_due_item_reminders();

-- 지금 알려야 할 타임박스를 가져가면서 "보냄"으로 표시 (알림 발송 함수 전용)
-- 한 번에 p_limit개까지만 (오전 9시처럼 몰릴 때 발송 함수가 나눠서 보내도록)
create or replace function public.claim_due_timeblock_reminders(p_limit integer default 500)
returns table (
  block_id uuid, owner_id uuid, block_title text,
  block_start timestamptz, block_end timestamptz, block_remind integer
)
language sql
security definer
set search_path = public
as $$
  with due as (
    select b.id
      from public.timeblocks b
      left join public.todos t on t.id = b.todo_id and t.user_id = b.user_id
     where b.remind_minutes is not null
       and b.notified_at is null
       and not b.completed
       and not coalesce(t.completed, false)
       and not coalesce(t.skipped, false)
       -- 설정에서 타임박스를 끈 사람에게는 알림을 보내지 않음
       and not exists (
         select 1 from public.user_settings s
          where s.user_id = b.user_id and 'timebox' = any(s.hidden_features)
       )
       and b.start_at - make_interval(mins => b.remind_minutes) <= now()
       and b.start_at - make_interval(mins => b.remind_minutes) > now() - interval '10 minutes'
     order by b.start_at
     limit p_limit
     for update of b skip locked
  )
  update public.timeblocks b
     set notified_at = now()
    from due
   where b.id = due.id
  returning
    b.id,
    b.user_id,
    coalesce((select t.title from public.todos t where t.id = b.todo_id and t.user_id = b.user_id), nullif(b.title, ''), '타임박스'),
    b.start_at,
    b.end_at,
    b.remind_minutes;
$$;

revoke all on function public.claim_due_timeblock_reminders(integer) from public, anon, authenticated;
grant execute on function public.claim_due_timeblock_reminders(integer) to service_role;

-- 지금 알려야 할 할 일·일정을 가져가면서 "보냄"으로 표시 (알림 발송 함수 전용)
-- 끝낸 일, 안 하기로 한 일은 보내지 않음. 10분 넘게 지난 알림은 버림 (서버가 잠깐 멈췄다 돌아와도 한꺼번에 쏟아지지 않게)
create or replace function public.claim_due_item_reminders(p_limit integer default 500)
returns table (
  item_kind text, item_id uuid, owner_id uuid, item_title text,
  item_date date, item_start text, item_end text, item_remind integer
)
language sql
security definer
set search_path = public
as $$
  with due_todos as (
    select t.id
      from public.todos t
     where t.remind_at is not null
       and t.notified_at is null
       and t.remind_at <= now()
       and t.remind_at > now() - interval '10 minutes'
       and not t.completed
       and not t.skipped
     order by t.remind_at
     limit p_limit
     for update of t skip locked
  ),
  sent_todos as (
    update public.todos t
       set notified_at = now()
      from due_todos d
     where t.id = d.id
    returning 'todo'::text, t.id, t.user_id, t.title, t.date, t.start_time, t.end_time, t.remind_minutes
  ),
  due_schedules as (
    select s.id
      from public.schedules s
     where s.remind_at is not null
       and s.notified_at is null
       and s.remind_at <= now()
       and s.remind_at > now() - interval '10 minutes'
       and not s.completed
     order by s.remind_at
     limit p_limit
     for update of s skip locked
  ),
  sent_schedules as (
    update public.schedules s
       set notified_at = now()
      from due_schedules d
     where s.id = d.id
    returning 'schedule'::text, s.id, s.user_id, s.title, s.date, s.start_time, s.end_time, s.remind_minutes
  )
  select * from sent_todos
  union all
  select * from sent_schedules;
$$;

revoke all on function public.claim_due_item_reminders(integer) from public, anon, authenticated;
grant execute on function public.claim_due_item_reminders(integer) to service_role;

-- 바뀐 함수(인자가 생긴 claim_due_*)와 새 함수를 API 가 바로 알아보도록 스키마를 새로 읽게 함
notify pgrst, 'reload schema';
