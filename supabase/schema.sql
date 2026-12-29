-- ============================================================
-- 모아(Moa) - Supabase 전체 스키마 (새 프로젝트용)
--
-- 새 Supabase 프로젝트를 만들 때 SQL Editor에서 이 파일 하나만 실행하면
-- migrations/001 ~ 016, 018 ~ 025, 027, 028 을 모두 실행한 것과 같은 상태가 됩니다.
-- (예약 작업 두 개는 따로 실행: 017_timebox_push_cron.sql 은 알림 설정을 마친 뒤, 026_guest_cleanup_cron.sql 은 이 파일 다음에 - README 참고)
--
-- 이미 운영 중인 DB에는 이 파일을 실행하지 말고, 아직 실행하지 않은 migrations 파일만 번호 순서대로 실행하세요.
-- 이 파일과 마이그레이션 결과가 같은지는 supabase/tests/check_schema.sh 로 검사합니다.
--
-- ⚠️ 관리자 계정: 아래 '17478ff6-7e7a-419e-ba64-7bb9db8bbcea' (6곳)를 본인 계정의 auth.users.id로 바꾸세요.
--    src/lib/supabase.ts 의 ADMIN_USER_ID 와도 같아야 합니다.
-- ============================================================

-- ============================================================
-- 테이블
-- ============================================================

-- 카테고리
create table if not exists public.categories (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  name        text not null,
  color       text not null default '#6366f1',
  is_default  boolean not null default false,
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now(),
  description text,                          -- 저장소 화면에서만 보이는 카테고리 설명
  archived_at timestamptz,                   -- 보관한 시각 (비어 있으면 쓰는 중) (029)
  constraint categories_name_length        check (char_length(name) <= 100),
  constraint categories_description_length check (char_length(description) <= 20000),
  constraint categories_color_length check (char_length(color) <= 32)
);

-- 하위카테고리 (카테고리 하위의 그룹 - 예: "프로젝트" 카테고리 안의 "재가센터 관리앱")
create table if not exists public.subcategories (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  category_id uuid not null references public.categories(id) on delete cascade,
  name        text not null,
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now(),
  notes       text,                          -- 저장소 화면에서만 보이는 하위카테고리 메모
  archived_at timestamptz,                   -- 보관한 시각 (비어 있으면 쓰는 중) (030)
  constraint subcategories_name_length  check (char_length(name) <= 200),
  constraint subcategories_notes_length check (char_length(notes) <= 20000)
);

-- 할 일
create table if not exists public.todos (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users(id) on delete cascade,
  title          text not null,
  completed      boolean not null default false,
  category_id    uuid references public.categories(id) on delete set null,
  date           date,                       -- 작업할 날짜 (없으면 저장소에만 있음)
  start_time     text,
  notes          text,
  sort_order     integer not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  due_date       date,                       -- 작업할 날짜(date)와는 별개인 마감일
  is_dday        boolean not null default false, -- 체크하면 홈 화면 D-Day 목록에도 자동 노출
  subcategory_id uuid references public.subcategories(id) on delete set null,
  series_id      uuid,                       -- 같은 반복으로 만들어진 할 일 묶음
  end_time       text,                       -- 끝나는 시간 (없으면 시작부터 1시간)
  skipped        boolean not null default false, -- '안 하기'로 정리한 할 일 (흐리게 남고 밀린 일·진행률에서 빠짐)
  remind_minutes integer,                    -- 미리 알림: 몇 분 전 (시간이 없으면 그날 오전 9시 기준)
  time_zone      text,                       -- 알림 시각을 정한 기기의 시간대
  remind_at      timestamptz,                -- 실제로 알릴 시각 (트리거가 계산)
  notified_at    timestamptz,                -- 알림을 보낸 시각
  dday_id        uuid,                       -- 준비 계획(프로젝트 로드맵)으로 나눈 할 일이면 그 D-Day (027)
  constraint todos_title_length check (char_length(title) <= 500),
  constraint todos_notes_length check (char_length(notes) <= 20000),
  constraint todos_remind_minutes_range check (remind_minutes between 0 and 10080),
  constraint todos_time_zone_length check (char_length(time_zone) <= 64),
  constraint todos_start_time_length check (char_length(start_time) <= 8),
  constraint todos_end_time_length check (char_length(end_time) <= 8)
);

-- 메모 폴더
create table if not exists public.note_folders (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 50),
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now()
);

-- 메모
create table if not exists public.notes (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  title       text not null default '',
  content     text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  folder_id   uuid references public.note_folders(id) on delete set null, -- 폴더를 지우면 "폴더 없음"으로
  pinned      boolean not null default false,
  constraint notes_title_length   check (char_length(title) <= 500),
  constraint notes_content_length check (char_length(content) <= 200000)
);

-- 사용자 설정 (사용자당 1줄)
create table if not exists public.user_settings (
  user_id             uuid primary key references auth.users(id) on delete cascade,
  theme               text not null default 'system',
  default_screen      text not null default 'today',
  notifications       boolean not null default false,
  updated_at          timestamptz not null default now(),
  list_sort_by        text not null default 'manual',   -- 'manual' | 'date' | 'name'
  hide_completed      boolean not null default false,
  hidden_category_ids uuid[] not null default '{}',
  calendar_text_size  text not null default 'medium',   -- 'small' | 'medium' | 'large'
  show_holidays       boolean not null default true,    -- 한국 공휴일 표시
  hidden_features     text[] not null default '{}',  -- 메뉴에서 숨긴 기능 ('timebox' | 'all' | 'notes')
  constraint user_settings_text_length check (char_length(theme) <= 20 and char_length(default_screen) <= 20 and char_length(list_sort_by) <= 20 and char_length(calendar_text_size) <= 20),
  constraint user_settings_list_size check (cardinality(hidden_category_ids) <= 500 and cardinality(hidden_features) <= 20 and char_length(array_to_string(hidden_features, ',')) <= 200)
);

-- 이번 달 목표
create table if not exists public.monthly_goals (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  month       text not null, -- YYYY-MM
  title       text not null,
  completed   boolean not null default false,
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now(),
  constraint monthly_goals_title_length check (char_length(title) <= 500),
  constraint monthly_goals_month_length check (char_length(month) <= 10)
);

-- D-Day
create table if not exists public.ddays (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  title       text not null,
  target_date date not null,
  created_at  timestamptz not null default now(),
  plan        jsonb,       -- 준비 계획 설정 {categoryId, subcategoryId, restDays, maxPerDay} (027)
  constraint ddays_title_length check (char_length(title) <= 500),
  constraint ddays_plan_size check (octet_length(plan::text) <= 2000)
);

-- 준비 계획으로 나눈 할 일 → D-Day (D-Day를 지우면 연결만 끊김). todos가 먼저 만들어져서 여기서 연결
do $$ begin
  alter table public.todos add constraint todos_dday_id_fkey foreign key (dday_id) references public.ddays(id) on delete set null;
exception when duplicate_object then null;
end $$;

-- 일정 (날짜/시간이 정해진 이벤트 - 할 일과 별개)
create table if not exists public.schedules (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  title       text not null,
  date        date not null,
  start_time  text,
  notes       text,
  created_at  timestamptz not null default now(),
  series_id   uuid,                          -- 같은 반복으로 만들어진 일정 묶음
  end_time    text,                          -- 끝나는 시간 (없으면 시작부터 1시간)
  end_date    date,                          -- 여러 날에 걸친 일정의 마지막 날 (없으면 하루짜리)
  completed   boolean not null default false, -- 끝낸 일정
  remind_minutes integer,                     -- 미리 알림: 몇 분 전 (시간이 없으면 그날 오전 9시 기준)
  time_zone   text,                           -- 알림 시각을 정한 기기의 시간대
  remind_at   timestamptz,                    -- 실제로 알릴 시각 (트리거가 계산)
  notified_at timestamptz,                    -- 알림을 보낸 시각
  constraint schedules_title_length check (char_length(title) <= 500),
  constraint schedules_end_date_order check (end_date is null or end_date >= date),
  constraint schedules_notes_length check (char_length(notes) <= 20000),
  constraint schedules_remind_minutes_range check (remind_minutes between 0 and 10080),
  constraint schedules_time_zone_length check (char_length(time_zone) <= 64),
  constraint schedules_start_time_length check (char_length(start_time) <= 8),
  constraint schedules_end_time_length check (char_length(end_time) <= 8)
);

-- 공지사항 (관리자만 작성, 로그인한 모두가 읽음)
create table if not exists public.notices (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  content     text not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint notices_title_length   check (char_length(title) <= 500),
  constraint notices_content_length check (char_length(content) <= 20000)
);

-- 의견 보내기 (사용자는 보내기만, 읽기/삭제는 관리자만)
create table if not exists public.feedback (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  content      text not null check (char_length(content) between 1 and 2000),
  app_version  text,
  created_at   timestamptz not null default now(),
  constraint feedback_app_version_length check (char_length(app_version) <= 32)
);

-- 타임박스 ("언제 무엇을 하겠다"는 시간 블록)
-- 시간은 사용자 기기 시간대 기준 절대 시각(timestamptz)으로 저장해서, 알림 함수가 시간대를 몰라도 됨
create table if not exists public.timeblocks (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users(id) on delete cascade,
  todo_id         uuid references public.todos(id) on delete set null, -- 연결된 할 일 (지워지면 연결만 끊김)
  title           text not null default '',
  color           text,
  start_at        timestamptz not null,
  end_at          timestamptz not null,
  completed       boolean not null default false,
  remind_minutes  integer default 0 check (remind_minutes is null or remind_minutes between 0 and 120), -- null = 알림 없음
  notified_at     timestamptz,               -- 알림을 보낸 시각 (시간을 바꾸면 앱이 null로 돌림)
  created_at      timestamptz not null default now(),
  series_id       uuid,                      -- 같은 반복(매주 고정 등)으로 만들어진 블록 묶음
  constraint timeblocks_time_order check (end_at > start_at),
  constraint timeblocks_title_length check (char_length(title) <= 500),
  constraint timeblocks_color_length check (char_length(color) <= 32)
);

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

-- 웹 푸시 구독 (기기/브라우저마다 한 줄)
create table if not exists public.push_subscriptions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  endpoint    text not null unique,
  p256dh      text not null,
  auth        text not null,
  time_zone   text,
  user_agent  text,
  created_at  timestamptz not null default now(),
  constraint push_subscriptions_endpoint_allowed check (public.is_push_endpoint_allowed(endpoint)),
  constraint push_subscriptions_key_length check (char_length(p256dh) <= 200 and char_length(auth) <= 100),
  constraint push_subscriptions_meta_length check (char_length(time_zone) <= 64 and char_length(user_agent) <= 500)
);

-- 테스트 알림 횟수 제한: 10초에 한 번, 하루 30번 (발송 함수만 읽고 씀. 정책이 없어서 사용자는 접근할 수 없음)
create table if not exists public.push_test_log (
  user_id  uuid primary key references auth.users(id) on delete cascade,
  day      date not null default current_date,
  sent     integer not null default 0,
  last_at  timestamptz not null default now()
);

-- ============================================================
-- 인덱스
-- ============================================================
create index if not exists idx_categories_user            on public.categories(user_id, sort_order);
create index if not exists idx_subcategories_category     on public.subcategories(category_id, sort_order);
create index if not exists idx_todos_user_date            on public.todos(user_id, date);
create index if not exists idx_todos_user_category        on public.todos(user_id, category_id);
create index if not exists idx_todos_subcategory          on public.todos(subcategory_id);
create index if not exists idx_todos_series               on public.todos(series_id) where series_id is not null;
create index if not exists idx_todos_dday                 on public.todos(dday_id) where dday_id is not null;
create index if not exists idx_notes_user                 on public.notes(user_id, updated_at desc);
create index if not exists idx_notes_folder               on public.notes(folder_id) where folder_id is not null;
create index if not exists idx_note_folders_user          on public.note_folders(user_id, sort_order);
create index if not exists idx_monthly_goals_user_month   on public.monthly_goals(user_id, month);
create index if not exists idx_ddays_user                 on public.ddays(user_id, target_date);
create index if not exists idx_schedules_user_date        on public.schedules(user_id, date);
create index if not exists idx_schedules_series           on public.schedules(series_id) where series_id is not null;
create index if not exists idx_feedback_created           on public.feedback(created_at desc);
create index if not exists idx_timeblocks_user_start      on public.timeblocks(user_id, start_at);
create index if not exists idx_timeblocks_todo            on public.timeblocks(todo_id);
create index if not exists idx_timeblocks_series          on public.timeblocks(series_id, start_at) where series_id is not null;
create index if not exists idx_timeblocks_pending_reminder on public.timeblocks(start_at)
  where notified_at is null and remind_minutes is not null;
create index if not exists idx_push_subscriptions_user    on public.push_subscriptions(user_id);
create index if not exists idx_todos_pending_reminder     on public.todos(remind_at)
  where remind_at is not null and notified_at is null;
create index if not exists idx_schedules_pending_reminder on public.schedules(remind_at)
  where remind_at is not null and notified_at is null;

-- ============================================================
-- updated_at 자동 갱신
-- ============================================================
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace trigger todos_updated_at
  before update on public.todos
  for each row execute function public.set_updated_at();

create or replace trigger notes_updated_at
  before update on public.notes
  for each row execute function public.set_updated_at();

create or replace trigger user_settings_updated_at
  before update on public.user_settings
  for each row execute function public.set_updated_at();

create or replace trigger notices_updated_at
  before update on public.notices
  for each row execute function public.set_updated_at();

-- 날짜·시간·알림을 바꿀 때마다 알릴 시각을 다시 계산 (시각이 바뀌면 다시 보낼 수 있게 notified_at도 비움)
create or replace function public.set_item_remind_at()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  base_time time;
begin
  if new.remind_minutes is null or new.date is null then
    new.remind_at := null;
  else
    base_time := case when new.start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then new.start_time::time else time '09:00' end;
    begin
      new.remind_at := ((new.date + base_time) at time zone coalesce(nullif(new.time_zone, ''), 'Asia/Seoul'))
                       - make_interval(mins => new.remind_minutes);
    exception when invalid_parameter_value then
      -- 모르는 시간대 이름이면 한국 시간으로
      new.remind_at := ((new.date + base_time) at time zone 'Asia/Seoul') - make_interval(mins => new.remind_minutes);
    end;
  end if;
  if tg_op = 'INSERT' then
    new.notified_at := null;
  elsif new.remind_at is distinct from old.remind_at then
    new.notified_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists todos_set_remind_at on public.todos;
create trigger todos_set_remind_at
  before insert or update of date, start_time, remind_minutes, time_zone on public.todos
  for each row execute function public.set_item_remind_at();

drop trigger if exists schedules_set_remind_at on public.schedules;
create trigger schedules_set_remind_at
  before insert or update of date, start_time, remind_minutes, time_zone on public.schedules
  for each row execute function public.set_item_remind_at();

-- ============================================================
-- 신규 가입 시 기본 카테고리 + 설정 자동 생성
-- ============================================================
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.user_settings (user_id) values (new.id);

  insert into public.categories (user_id, name, color, is_default, sort_order) values
    (new.id, '개인',   '#7B7FE0', true, 0),
    (new.id, '업무',   '#C99A3A', true, 1),
    (new.id, '건강',   '#5FB98A', true, 2),
    (new.id, '쇼핑',   '#DB7FAE', true, 3);

  return new;
end;
$$;

create or replace trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================
-- 연결 대상이 같은 사용자 것인지 확인 (018)
-- 외래키 검사는 RLS를 거치지 않아서, 이게 없으면 남의 id를 내 데이터에 연결할 수 있음
-- ============================================================
create or replace function public.check_owned_references()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_table_name = 'todos' then
    if new.category_id is not null
       and (tg_op = 'INSERT' or new.category_id is distinct from old.category_id)
       and not exists (select 1 from public.categories c where c.id = new.category_id and c.user_id = new.user_id) then
      raise exception 'category does not belong to this user' using errcode = '42501';
    end if;
    if new.subcategory_id is not null
       and (tg_op = 'INSERT' or new.subcategory_id is distinct from old.subcategory_id)
       and not exists (select 1 from public.subcategories s where s.id = new.subcategory_id and s.user_id = new.user_id) then
      raise exception 'subcategory does not belong to this user' using errcode = '42501';
    end if;
    if new.dday_id is not null
       and (tg_op = 'INSERT' or new.dday_id is distinct from old.dday_id)
       and not exists (select 1 from public.ddays d where d.id = new.dday_id and d.user_id = new.user_id) then
      raise exception 'dday does not belong to this user' using errcode = '42501';
    end if;

  elsif tg_table_name = 'subcategories' then
    if (tg_op = 'INSERT' or new.category_id is distinct from old.category_id)
       and not exists (select 1 from public.categories c where c.id = new.category_id and c.user_id = new.user_id) then
      raise exception 'category does not belong to this user' using errcode = '42501';
    end if;

  elsif tg_table_name = 'timeblocks' then
    if new.todo_id is not null
       and (tg_op = 'INSERT' or new.todo_id is distinct from old.todo_id)
       and not exists (select 1 from public.todos t where t.id = new.todo_id and t.user_id = new.user_id) then
      raise exception 'todo does not belong to this user' using errcode = '42501';
    end if;

  elsif tg_table_name = 'notes' then
    if new.folder_id is not null
       and (tg_op = 'INSERT' or new.folder_id is distinct from old.folder_id)
       and not exists (select 1 from public.note_folders f where f.id = new.folder_id and f.user_id = new.user_id) then
      raise exception 'folder does not belong to this user' using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists todos_check_owned_references on public.todos;
create trigger todos_check_owned_references
  before insert or update of category_id, subcategory_id, dday_id, user_id on public.todos
  for each row execute function public.check_owned_references();

drop trigger if exists subcategories_check_owned_references on public.subcategories;
create trigger subcategories_check_owned_references
  before insert or update of category_id, user_id on public.subcategories
  for each row execute function public.check_owned_references();

drop trigger if exists timeblocks_check_owned_references on public.timeblocks;
create trigger timeblocks_check_owned_references
  before insert or update of todo_id, user_id on public.timeblocks
  for each row execute function public.check_owned_references();

drop trigger if exists notes_check_owned_references on public.notes;
create trigger notes_check_owned_references
  before insert or update of folder_id, user_id on public.notes
  for each row execute function public.check_owned_references();

-- ============================================================
-- Row Level Security - 본인 데이터만 접근 가능
-- ============================================================
alter table public.categories         enable row level security;
alter table public.subcategories      enable row level security;
alter table public.todos              enable row level security;
alter table public.note_folders       enable row level security;
alter table public.notes              enable row level security;
alter table public.user_settings      enable row level security;
alter table public.monthly_goals      enable row level security;
alter table public.ddays              enable row level security;
alter table public.schedules          enable row level security;
alter table public.notices            enable row level security;
alter table public.feedback           enable row level security;
alter table public.timeblocks         enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.push_test_log     enable row level security; -- 정책 없음: 발송 함수(관리자 키)만 접근

drop policy if exists "categories: own data" on public.categories;
create policy "categories: own data" on public.categories
  for all using (auth.uid() = user_id);

drop policy if exists "subcategories: own data" on public.subcategories;
create policy "subcategories: own data" on public.subcategories
  for all using (auth.uid() = user_id);

drop policy if exists "todos: own data" on public.todos;
create policy "todos: own data" on public.todos
  for all using (auth.uid() = user_id);

drop policy if exists "note_folders: own data" on public.note_folders;
create policy "note_folders: own data" on public.note_folders
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "notes: own data" on public.notes;
create policy "notes: own data" on public.notes
  for all using (auth.uid() = user_id);

drop policy if exists "user_settings: own data" on public.user_settings;
create policy "user_settings: own data" on public.user_settings
  for all using (auth.uid() = user_id);

drop policy if exists "monthly_goals: own data" on public.monthly_goals;
create policy "monthly_goals: own data" on public.monthly_goals
  for all using (auth.uid() = user_id);

drop policy if exists "ddays: own data" on public.ddays;
create policy "ddays: own data" on public.ddays
  for all using (auth.uid() = user_id);

drop policy if exists "schedules: own data" on public.schedules;
create policy "schedules: own data" on public.schedules
  for all using (auth.uid() = user_id);

drop policy if exists "timeblocks: own data" on public.timeblocks;
create policy "timeblocks: own data" on public.timeblocks
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "push_subscriptions: own data" on public.push_subscriptions;
create policy "push_subscriptions: own data" on public.push_subscriptions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 공지사항: 로그인한 모두가 읽고, 관리자만 작성/수정/삭제
drop policy if exists "notices: everyone can read" on public.notices;
create policy "notices: everyone can read" on public.notices
  for select using (auth.uid() is not null);

drop policy if exists "notices: admin can write" on public.notices;
create policy "notices: admin can write" on public.notices
  for insert with check (auth.uid() = '17478ff6-7e7a-419e-ba64-7bb9db8bbcea');

drop policy if exists "notices: admin can update" on public.notices;
create policy "notices: admin can update" on public.notices
  for update using (auth.uid() = '17478ff6-7e7a-419e-ba64-7bb9db8bbcea');

drop policy if exists "notices: admin can delete" on public.notices;
create policy "notices: admin can delete" on public.notices
  for delete using (auth.uid() = '17478ff6-7e7a-419e-ba64-7bb9db8bbcea');

-- 의견: 본인 것 보내기만, 읽기/삭제는 관리자만
drop policy if exists "feedback: insert own" on public.feedback;
create policy "feedback: insert own" on public.feedback
  for insert with check (auth.uid() = user_id);

drop policy if exists "feedback: admin can read" on public.feedback;
create policy "feedback: admin can read" on public.feedback
  for select using (auth.uid() = '17478ff6-7e7a-419e-ba64-7bb9db8bbcea');

drop policy if exists "feedback: admin can delete" on public.feedback;
create policy "feedback: admin can delete" on public.feedback
  for delete using (auth.uid() = '17478ff6-7e7a-419e-ba64-7bb9db8bbcea');

-- ============================================================
-- 함수 (앱에서 rpc로 호출)
-- ============================================================

-- 관리자 통계: 집계 숫자만 반환 (회원/체험 구분, 한국 날짜 기준, 최근 14일 추이, 기능별 사용자 수)
-- SECURITY DEFINER라 함수 안의 관리자 확인이 유일한 방어선
create or replace function public.get_admin_stats()
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  result json;
  today date := (now() at time zone 'Asia/Seoul')::date;
begin
  if auth.uid() is null or auth.uid() <> '17478ff6-7e7a-419e-ba64-7bb9db8bbcea' then
    raise exception 'not authorized';
  end if;

  with
  -- 계정: 체험(익명) 여부, 가입일(한국 날짜), 구글 연결 여부
  u as (
    select id,
           coalesce(is_anonymous, false) as guest,
           (created_at at time zone 'Asia/Seoul')::date as joined,
           coalesce(raw_app_meta_data -> 'providers' ? 'google', false) as google
    from auth.users
  ),
  -- 최근 31일 동안 기록을 만들거나 고친 흔적 (어느 기능인지 + 한국 날짜).
  -- 할 일·메모는 만든 날과 마지막으로 고친 날을 둘 다 셈 (고칠 때마다 updated_at이 덮어써져서
  -- 고친 날만 세면 예전 날의 사용자가 빠짐). 그 사이에 고친 날은 기록이 없어 세지 못함
  act as (
    select user_id, src, (ts at time zone 'Asia/Seoul')::date as day
    from (
      select user_id, 'todos' as src, created_at as ts from public.todos
      union all select user_id, 'todos', updated_at from public.todos
      union all select user_id, 'notes', created_at from public.notes
      union all select user_id, 'notes', updated_at from public.notes
      union all select user_id, 'schedules', created_at from public.schedules
      union all select user_id, 'timeblocks', created_at from public.timeblocks
      union all select user_id, 'ddays', created_at from public.ddays
      union all select user_id, 'goals', created_at from public.monthly_goals
    ) a
    where ts >= now() - interval '31 days'
  ),
  -- 최근 14일 (오늘 포함)
  days as (
    select today - 13 + i as day from generate_series(0, 13) i
  ),
  -- 지난주(8~14일 전)에 가입한 회원
  cohort as (
    select id from u where not guest and joined between today - 13 and today - 7
  )
  select json_build_object(
    'version',            2,
    -- 예전 키 (v1 화면용)
    'totalUsers',         (select count(*) from u),
    'newUsersToday',      (select count(*) from u where not guest and joined = today),
    'newUsersThisWeek',   (select count(*) from u where not guest and joined > today - 7),
    'activeUsers7d',      (select count(distinct user_id) from act where day > today - 7),
    'activeUsers30d',     (select count(distinct user_id) from act where day > today - 30),
    'totalTodos',         (select count(*) from public.todos),
    'completedTodos',     (select count(*) from public.todos where completed),
    'totalNotes',         (select count(*) from public.notes),
    'totalCategories',    (select count(*) from public.categories),
    -- 계정
    'registeredUsers',    (select count(*) from u where not guest),
    'guestUsers',         (select count(*) from u where guest),
    'googleUsers',        (select count(*) from u where not guest and google),
    'newUsers30d',        (select count(*) from u where not guest and joined > today - 30),
    'newGuestsToday',     (select count(*) from u where guest and joined = today),
    'newGuests7d',        (select count(*) from u where guest and joined > today - 7),
    -- 사용
    'activeUsersToday',   (select count(distinct user_id) from act where day = today),
    'cohortSize',         (select count(*) from cohort),
    'cohortRetained',     (select count(distinct a.user_id) from act a join cohort c on c.id = a.user_id where a.day > today - 7),
    'features',           (
      select json_build_object(
        'todos',      count(distinct user_id) filter (where src = 'todos'),
        'schedules',  count(distinct user_id) filter (where src = 'schedules'),
        'timeblocks', count(distinct user_id) filter (where src = 'timeblocks'),
        'notes',      count(distinct user_id) filter (where src = 'notes'),
        'ddays',      count(distinct user_id) filter (where src = 'ddays'),
        'goals',      count(distinct user_id) filter (where src = 'goals')
      ) from act where day > today - 30
    ),
    'daily',              (
      select json_agg(json_build_object(
        'day',     to_char(d.day, 'YYYY-MM-DD'),
        'signups', (select count(*) from u where not guest and joined = d.day),
        'guests',  (select count(*) from u where guest and joined = d.day),
        'active',  (select count(distinct user_id) from act where act.day = d.day)
      ) order by d.day) from days d
    ),
    -- 누적 기록
    'totalSchedules',     (select count(*) from public.schedules),
    'totalTimeblocks',    (select count(*) from public.timeblocks),
    'totalDdays',         (select count(*) from public.ddays),
    -- 기타
    'feedbackTotal',      (select count(*) from public.feedback),
    'feedback7d',         (select count(*) from public.feedback where created_at >= now() - interval '7 days'),
    'pushUsers',          (select count(distinct user_id) from public.push_subscriptions),
    'hiddenFeatures',     (
      select json_build_object(
        'timebox', count(*) filter (where 'timebox' = any(hidden_features)),
        'all',     count(*) filter (where 'all' = any(hidden_features)),
        'notes',   count(*) filter (where 'notes' = any(hidden_features))
      ) from public.user_settings
    )
  ) into result;

  return result;
end;
$$;

grant execute on function public.get_admin_stats() to authenticated;

-- 회원 탈퇴: 로그인 계정(auth.users)까지 삭제. 모든 테이블이 on delete cascade라 데이터도 함께 삭제됨
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;

  delete from auth.users where id = uid;
end;
$$;

revoke all on function public.delete_my_account() from public;
revoke all on function public.delete_my_account() from anon;
grant execute on function public.delete_my_account() to authenticated;

-- 체험(익명) 계정만 지움: 지금 로그인한 계정이 그 체험 계정이고 익명일 때만 (회원 계정은 절대 안 지워짐)
create or replace function public.delete_guest_account(p_guest_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or auth.uid() <> p_guest_id then
    raise exception 'not this guest account';
  end if;

  delete from auth.users where id = p_guest_id and is_anonymous;
  if not found then
    raise exception 'not a guest account';
  end if;
end;
$$;

revoke all on function public.delete_guest_account(uuid) from public;
revoke all on function public.delete_guest_account(uuid) from anon;
grant execute on function public.delete_guest_account(uuid) to authenticated;

-- 30일 넘게 쓰지 않은 체험(익명) 계정 정리 (매일 pg_cron이 부름 → 026_guest_cleanup_cron.sql)
-- 마지막으로 쓴 때 = 가입·로그인·로그인 유지(토큰 갱신) 중 가장 최근. 앱을 열어 두기만 해도 토큰이 갱신되므로 "쓴 것"으로 봄.
-- 계정을 지우면 할 일·메모 등 그 사람 데이터도 함께 지워짐 (모든 표가 on delete cascade).
-- 정식 계정(이메일·구글 연결)은 절대 지우지 않음. 한 번에 최대 500개씩.
create or replace function public.cleanup_inactive_guests(p_days integer default 30)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  removed integer;
begin
  if p_days is null or p_days < 7 then
    raise exception 'p_days must be 7 or more';
  end if;

  with stale as (
    select u.id
      from auth.users u
     where u.is_anonymous
       and greatest(
             u.created_at,
             u.last_sign_in_at,
             u.updated_at,
             (select max(s.updated_at) from auth.sessions s where s.user_id = u.id),
             (select max(r.updated_at) from auth.refresh_tokens r where r.user_id = u.id::text)
           ) < now() - make_interval(days => p_days)
     order by u.created_at
     limit 500
  ),
  gone as (
    delete from auth.users u
     using stale
     where u.id = stale.id
       and u.is_anonymous
    returning 1
  )
  select count(*) into removed from gone;
  return removed;
end;
$$;

revoke all on function public.cleanup_inactive_guests(integer) from public, anon, authenticated;
grant execute on function public.cleanup_inactive_guests(integer) to service_role;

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

-- 순서 바꾸기를 요청 한 번으로 저장 (RLS 그대로 적용 → 본인 행만 바뀜)
create or replace function public.reorder_items(p_table text, p_ids uuid[])
returns void
language plpgsql
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  if p_table not in ('todos', 'categories', 'subcategories') then
    raise exception 'unsupported table: %', p_table;
  end if;

  execute format(
    'update public.%I t
        set sort_order = o.ord - 1
       from unnest($1) with ordinality as o(id, ord)
      where t.id = o.id
        and t.user_id = auth.uid()
        and t.sort_order is distinct from o.ord - 1',
    p_table
  ) using p_ids;
end;
$$;

revoke all on function public.reorder_items(text, uuid[]) from public, anon;
grant execute on function public.reorder_items(text, uuid[]) to authenticated;

-- ============================================================
-- 실시간 동기화 (여러 기기)
-- ============================================================
do $$
declare
  t text;
begin
  foreach t in array array['todos', 'categories', 'subcategories', 'notes', 'note_folders', 'user_settings',
                           'monthly_goals', 'ddays', 'schedules', 'notices', 'timeblocks']
  loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then
      null;
    end;
  end loop;
end $$;

notify pgrst, 'reload schema';
