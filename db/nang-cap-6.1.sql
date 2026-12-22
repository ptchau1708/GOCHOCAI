-- Nâng cấp CSDL đã cài (dự án OPEN-EDU, ngăn gochoc) lên bản 6.1: nhiều thầy/cô dùng chung một lớp, gửi điểm cho cả nhóm.
-- Chạy MỘT lần trong Supabase → SQL Editor TRƯỚC khi triển khai bản mã mới. Chạy lại cũng không sao.
-- Chỉ thêm 1 bảng và 1 cột trong ngăn gochoc, không đụng tới dữ liệu của OPEN-EDU.
set role gochoc_app;
set search_path = gochoc;
create table if not exists class_teachers (
  class_id   uuid references classes on delete cascade,
  teacher_id uuid references teachers on delete cascade,
  created_at timestamptz not null default now(),
  primary key (class_id, teacher_id)
);
alter table class_teachers enable row level security;
insert into class_teachers (class_id, teacher_id) select id, teacher_id from classes on conflict do nothing;
alter table lti_links add column if not exists opened_at timestamptz;
reset role;
reset search_path;
