-- ═══════════════════════════════════════════════════════════════
-- GócHọc AI — cài CHUNG vào dự án Supabase của OPEN-EDU, trong ngăn (schema) riêng "gochoc".
-- Giống cách app viết văn dùng ngăn "banviet". Tài khoản gochoc_app:
--   • là chủ ngăn gochoc, chỉ thấy ngăn này (search_path = gochoc)
--   • KHÔNG có quyền gì trên v2 (OPEN-EDU), banviet, auth, storage…
-- Tạo tài khoản trước (chạy riêng, KHÔNG lưu mật khẩu vào tệp):
--   create role gochoc_app login password '…' nobypassrls;
--   grant gochoc_app to postgres;
--   alter role gochoc_app set search_path = gochoc;
-- ═══════════════════════════════════════════════════════════════
create schema if not exists gochoc authorization gochoc_app;
revoke all on schema gochoc from public;
set role gochoc_app;
set search_path = gochoc;

-- ── Giáo viên ───────────────────────────────────────────────────
create table if not exists teachers (
  id            uuid primary key default gen_random_uuid(),
  email         text unique,                -- null nếu chỉ vào qua LTI
  full_name     text not null,
  password_hash text,                       -- scrypt; null nếu chỉ vào qua LTI
  school_name   text,
  lti_iss       text,
  lti_sub       text,
  created_at    timestamptz not null default now(),
  unique (lti_iss, lti_sub)
);

-- ── Lớp (tự tạo, hoặc tự sinh từ context của nền tảng LTI) ─────
create table if not exists classes (
  id             uuid primary key default gen_random_uuid(),
  teacher_id     uuid not null references teachers on delete cascade,
  name           text not null,
  grade          int  default 5,
  lti_iss        text,
  lti_context_id text,
  created_at     timestamptz not null default now(),
  unique (lti_iss, lti_context_id)
);

-- Thầy/cô cùng dạy một lớp (tự thêm khi mở lớp đó từ OPEN-EDU với vai trò giáo viên)
create table if not exists class_teachers (
  class_id   uuid references classes on delete cascade,
  teacher_id uuid references teachers on delete cascade,
  created_at timestamptz not null default now(),
  primary key (class_id, teacher_id)
);

-- ── Học sinh ─────────────────────────────────────────────────────
create table if not exists students (
  id           uuid primary key default gen_random_uuid(),
  class_id     uuid not null references classes on delete cascade,
  display_name text not null,
  gender       text check (gender in ('male','female','other')) default 'other',
  lti_iss      text,
  lti_sub      text,                        -- "sub" của OPEN-EDU: khóa người dùng
  total_xp     int  not null default 0,
  badges       jsonb not null default '[]',
  created_at   timestamptz not null default now(),
  unique (class_id, lti_iss, lti_sub)
);
create index if not exists students_class_idx on students(class_id);

-- ── Phiên học ────────────────────────────────────────────────────
create table if not exists sessions (
  id                uuid primary key default gen_random_uuid(),
  teacher_id        uuid not null references teachers on delete cascade,
  class_id          uuid references classes on delete set null,
  title             text not null,
  subject           text,
  grade_level       int default 5,
  join_code         char(4) not null,
  observer_code     char(6) not null,
  device_mode       text not null default 'shared' check (device_mode in ('individual','shared')),
  rotation_mode     text not null default 'teacher_directed' check (rotation_mode in ('fixed','teacher_directed')),
  rotation_minutes  int  not null default 10 check (rotation_minutes between 1 and 90),
  grouping_mode     text not null default 'gender_balanced' check (grouping_mode in ('random','gender_balanced','manual')),
  group_count       int  not null default 4 check (group_count between 1 and 12),
  status            text not null default 'draft' check (status in ('draft','lobby','running','ended')),
  current_round     int  not null default 0,
  round_started_at  timestamptz,
  started_at        timestamptz,
  ended_at          timestamptz,
  created_at        timestamptz not null default now()
);
-- Mã 4 số chỉ cần duy nhất trong các phiên đang mở
create unique index if not exists sessions_join_code_open
  on sessions(join_code) where status <> 'ended';

create table if not exists session_collaborators (
  session_id uuid references sessions on delete cascade,
  teacher_id uuid references teachers on delete cascade,
  role       text not null default 'co_teacher' check (role in ('co_teacher','assistant')),
  primary key (session_id, teacher_id)
);

-- ── Góc (2–10) ───────────────────────────────────────────────────
create table if not exists stations (
  id                uuid primary key default gen_random_uuid(),
  session_id        uuid not null references sessions on delete cascade,
  name              text not null,
  emoji             text default '📚',
  description       text,
  order_num         int  not null,
  bot_persona       text default 'friendly',
  bot_custom_prompt text,
  bot_blocked_topics text,
  bot_max_hints     int default 3,
  knowledge_text    text,
  created_at        timestamptz not null default now()
);
create index if not exists stations_session_idx on stations(session_id, order_num);

-- ── Nhiệm vụ ─────────────────────────────────────────────────────
create table if not exists tasks (
  id             uuid primary key default gen_random_uuid(),
  station_id     uuid not null references stations on delete cascade,
  title          text not null,
  type           text not null check (type in ('quiz','short_answer','practice','photo')),
  content        jsonb not null default '{}',
  -- quiz:         {questions:[{q, options[], answer:int, skills[]}]}
  -- short_answer: {prompt, rubric, sample}
  -- practice:     {steps:[text]}
  -- photo:        {prompt}
  points         int  not null default 10 check (points between 0 and 100),
  scoring_mode   text not null default 'individual'
                 check (scoring_mode in ('individual','group_equal','group_leader_tag')),
  skills         text[] not null default '{}',   -- mã kĩ năng (Danh mục kĩ năng OPEN-EDU)
  order_num      int  not null default 1
);
create index if not exists tasks_station_idx on tasks(station_id, order_num);

-- ── Nhóm ─────────────────────────────────────────────────────────
create table if not exists groups (
  id                uuid primary key default gen_random_uuid(),
  session_id        uuid not null references sessions on delete cascade,
  name              text not null,
  emoji             text default '🐯',
  start_offset      int  not null default 0,     -- góc xuất phát
  extra_offset      int  not null default 0,     -- GV cho nhóm đi tiếp riêng
  active_student_id uuid references students on delete set null,
  device_token_ver  int  not null default 1,     -- tăng để thu hồi máy nhóm
  help_requested_at timestamptz,
  created_at        timestamptz not null default now()
);
create table if not exists group_members (
  group_id   uuid references groups on delete cascade,
  student_id uuid references students on delete cascade,
  role       text not null default 'member' check (role in ('member','leader','secretary')),
  primary key (group_id, student_id)
);
create index if not exists group_members_student_idx on group_members(student_id);

-- Nhật kí Quick Switch trên máy dùng chung
create table if not exists switch_log (
  id          bigserial primary key,
  group_id    uuid references groups on delete cascade,
  student_id  uuid references students on delete cascade,
  device_id   text,
  switched_at timestamptz not null default now()
);

-- ── Bài nộp ──────────────────────────────────────────────────────
create table if not exists submissions (
  id             uuid primary key default gen_random_uuid(),
  task_id        uuid not null references tasks on delete cascade,
  session_id     uuid not null references sessions on delete cascade,
  group_id       uuid references groups on delete set null,
  submitted_by   uuid references students on delete set null,
  submitted_for  uuid[] not null default '{}',
  answer         jsonb,
  score          numeric,
  max_score      numeric not null,
  status         text not null default 'graded' check (status in ('graded','pending')),
  ai_suggestion  jsonb,          -- {score, feedback} AI gợi ý cho bài tự luận
  feedback       text,
  client_id      text,           -- chống nộp trùng khi gửi lại từ hàng đợi offline
  created_at     timestamptz not null default now(),
  unique (session_id, client_id)
);
create index if not exists submissions_session_idx on submissions(session_id);

-- Điểm của từng HS cho từng nhiệm vụ (bản ghi mới nhất là bản dùng)
create table if not exists score_entries (
  session_id    uuid not null references sessions on delete cascade,
  task_id       uuid not null references tasks on delete cascade,
  student_id    uuid not null references students on delete cascade,
  submission_id uuid references submissions on delete cascade,
  score         numeric,
  max_score     numeric not null,
  source        text not null check (source in ('individual','group_equal','group_leader_tag')),
  updated_at    timestamptz not null default now(),
  primary key (session_id, task_id, student_id)
);

-- ── Trò chuyện ───────────────────────────────────────────────────
create table if not exists chat_messages (
  id         bigserial primary key,
  station_id uuid references stations on delete cascade,
  group_id   uuid references groups on delete cascade,
  student_id uuid references students on delete set null,
  role       text not null check (role in ('student','bot')),
  content    text not null,
  created_at timestamptz not null default now()
);
create index if not exists chat_idx on chat_messages(group_id, station_id, id);

create table if not exists messages (
  id           bigserial primary key,
  session_id   uuid references sessions on delete cascade,
  group_id     uuid references groups on delete cascade,  -- null = gửi cả lớp
  from_teacher boolean not null,
  sender_name  text,
  content      text not null,
  created_at   timestamptz not null default now()
);
create index if not exists messages_idx on messages(session_id, id);

-- ═══════════════════════════════════════════════════════════════
-- LTI 1.3 (app là TOOL; OPEN-EDU, Moodle, Canvas… là PLATFORM)
-- ═══════════════════════════════════════════════════════════════
-- state/nonce của bước đăng nhập OIDC (dùng 1 lần, sống 10 phút)
create table if not exists lti_states (
  state      text primary key,
  nonce      text not null,
  iss        text not null,
  client_id  text not null,
  storage_target text,          -- có khi nền tảng gửi lti_storage_target (Safari/iPad trong khung)
  used       boolean not null default false,
  created_at timestamptz not null default now()
);
-- Vé chờ: id_token đã kiểm, đợi xác nhận trình duyệt (cookie hoặc kho nền tảng)
create table if not exists lti_tickets (
  ticket     text primary key,
  state      text not null,
  payload    jsonb not null,
  used       boolean not null default false,
  created_at timestamptz not null default now()
);
-- Liên kết HS ↔ cột điểm trên nền tảng (để gửi điểm AGS và xAPI)
create table if not exists lti_links (
  student_id   uuid not null references students on delete cascade,
  session_id   uuid not null references sessions on delete cascade,
  iss          text not null,
  client_id    text not null,
  sub          text not null,
  context_id   text,
  lineitem     text,
  lineitems    text,
  opened_at     timestamptz,            -- em tự mở bài (trống = chỉ được gắn cột điểm theo lớp)
  xapi_endpoint text,
  updated_at   timestamptz not null default now(),
  primary key (student_id, session_id)
);
-- Hàng đợi gửi về nền tảng (điểm + xAPI), gửi lại được khi lỗi mạng
create table if not exists lti_outbox (
  id         bigserial primary key,
  kind       text not null check (kind in ('score','xapi')),
  student_id uuid references students on delete cascade,
  session_id uuid references sessions on delete cascade,
  iss        text not null,
  client_id  text not null,
  url        text not null,
  body       jsonb not null,
  dedupe_key text unique,
  attempts   int not null default 0,
  last_error text,
  sent_at    timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists lti_outbox_pending on lti_outbox(created_at) where sent_at is null;

-- Chặn spam bot: đếm theo phút
create table if not exists rate_limits (
  key        text primary key,
  window_start timestamptz not null,
  count      int not null
);

-- Bật RLS cho mọi bảng của ngăn gochoc (chủ bảng là gochoc_app nên app vẫn dùng được;
-- anon/authenticated của Supabase không có quyền gì với ngăn này)
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'gochoc' loop
    execute format('alter table gochoc.%I enable row level security', t);
  end loop;
end $$;
reset role;
reset search_path;
