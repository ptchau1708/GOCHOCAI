-- ═══════════════════════════════════════════════════════════════
-- Cầu nối "dùng chung tài khoản" GócHọc ↔ OPEN-EDU (chạy bằng tài khoản postgres, MỘT lần)
-- gochoc_app KHÔNG được đọc bảng nào của OPEN-EDU. Nó chỉ được gọi đúng 1 hàm:
--   gochoc_oe.roster(mã lớp) → (user_id, name) của học sinh thuộc lớp đó.
-- user_id chính là "sub" mà OPEN-EDU gửi qua LTI, nên HS lấy sẵn và HS mở app khớp đúng 1 người.
-- Không trả mật khẩu, email, ngày sinh, ghi chú, điểm… của OPEN-EDU.
-- ═══════════════════════════════════════════════════════════════
create schema if not exists gochoc_oe authorization postgres;
revoke all on schema gochoc_oe from public;
grant usage on schema gochoc_oe to gochoc_app;

create or replace function gochoc_oe.roster(p_class text)
returns table (user_id uuid, name text)
language sql stable security definer
set search_path = ''
as $$
  select p.id, p.name
  from v2.profiles p
  where p.role = 'student'
    and (p.class_id = p_class
         or exists (select 1 from v2.class_members m
                    where m.class_id = p_class and m.user_id = p.id and m.role = 'student'))
  order by p.name
  limit 100
$$;
revoke all on function gochoc_oe.roster(text) from public;
grant execute on function gochoc_oe.roster(text) to gochoc_app;
