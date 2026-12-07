# GócHọc AI v6 — dạy học theo góc với trợ giảng AI, kết nối OPEN-EDU theo LTI 1.3

App gồm **1 trang web** (Vite + React) và **1 hàm máy chủ** (Vercel), dữ liệu ở **1 dự án Supabase riêng**. Chi phí: 0 đ trên gói miễn phí của Vercel, Supabase và Gemini.

## Đã làm được

| Phần | Chức năng |
| --- | --- |
| Thầy/cô | Soạn phiên 2–10 góc; 4 kiểu nhiệm vụ (trắc nghiệm, tự luận ngắn, thực hành theo bước, chụp ảnh sản phẩm); 3 cách chấm (cá nhân / cả nhóm cùng điểm / nhóm trưởng gắn tên); mã kĩ năng OPEN-EDU; AI soạn câu hỏi từ nội dung bài; cài tính cách bot, thử chat bot |
| Lớp học | Lớp tự tạo (dán danh sách từ Excel/VnEdu) hoặc tự sinh khi mở từ OPEN-EDU; phòng chờ; điểm danh vắng; chia nhóm cân bằng nam/nữ hoặc ngẫu nhiên; đổi nhóm, chọn nhóm trưởng/thư kí |
| Điều khiển | Mã 4 số chiếu lên TV; đồng hồ; chuyển góc cả lớp hoặc từng nhóm; tự chuyển theo giờ; cờ "cần giúp"; nhắn nhóm/cả lớp; xem ai đang cầm máy; đặt lại máy nhóm; chấm bài tự luận/ảnh (AI gợi ý điểm); xem nhật kí chat bot; báo cáo + xuất CSV mở bằng Excel; nhân bản phiên để dùng lại; đồng GV (theo email); GV dự giờ (mã 6 số, chỉ xem) |
| Học sinh | Vào bằng mã 4 số (bàn phím số to) hoặc mở thẳng từ OPEN-EDU; Quick Switch trên máy dùng chung; nộp bài theo đúng cách chấm; hỏi bot (gợi ý dần, không cho đáp án); nhắn thầy/cô; hồ sơ XP, huy hiệu, điểm tách 3 loại; mất mạng vẫn nộp (tự gửi lại); cài lên màn hình chính (PWA) |
| LTI 1.3 | Đăng nhập OIDC, kiểm đủ id_token (chữ kí, iss, aud, exp, nonce, deployment_id, state dùng 1 lần); chạy trong khung Safari/iPad (kho lưu trữ nền tảng); Deep Linking (thầy/cô giao phiên thành Trang học); AGS gửi tổng điểm phiên; xAPI gửi từng câu kèm mã kĩ năng; hàng đợi gửi lại khi lỗi; nhiều nền tảng cùng lúc (OPEN-EDU, Moodle…) |

Đã kiểm thử: `npm run test:lti` (luồng lớp học đầu–cuối, 18/18), `npm run test:full` (82 tình huống: LTI đúng/sai, bảo mật, 3 cách chấm, luân chuyển, gửi điểm khi nền tảng lỗi, 35 HS cùng lúc — 82/82), và 30 thao tác trên giao diện thật (máy tính + điện thoại) — 30/30. Cả hai lệnh thử cần `DATABASE_URL` trỏ tới một CSDL Postgres **thử nghiệm** (đừng dùng CSDL thật).

## Triển khai (khoảng 30 phút)

### 1. Supabase (dự án RIÊNG)
1. supabase.com → **New project** (tên `gochoc-ai`, vùng Singapore). Gói miễn phí cho 2 dự án; OPEN-EDU dùng 1, GócHọc dùng 1.
2. **SQL Editor** → dán toàn bộ `db/schema.sql` → **Run**.
3. **Connect → Transaction pooler** → chép chuỗi kết nối (cổng **6543**), thay `[YOUR-PASSWORD]` → đây là `DATABASE_URL`.

Mọi bảng đã bật RLS và không mở quyền nào: khóa công khai của Supabase không đọc được dữ liệu HS; chỉ máy chủ của app đọc được.

### 2. Khóa LTI
```bash
npm install
npm run keys        # tạo private.key, public.key và in ra 1 dòng cho LTI_PRIVATE_KEY
```
`private.key` **không** đưa lên GitHub (đã có trong .gitignore).

### 3. Vercel
1. Đưa thư mục này lên GitHub (kho riêng tư) → vercel.com → **Add New Project** → chọn kho.
2. **Environment Variables** (xem `.env.example`):
   - `DATABASE_URL`, `APP_SECRET` (chuỗi ngẫu nhiên ≥ 32 kí tự), `APP_URL` (ví dụ `https://gochoc-ai.vercel.app`)
   - `LTI_PRIVATE_KEY` (dòng in ra ở bước 2)
   - tuỳ chọn: `GEMINI_API_KEY` (aistudio.google.com/apikey), `TEACHER_INVITE_CODE`
3. **Deploy**. Mở `https://<app>/api/health` thấy `"ok":true` là chạy.

### 4. Đăng kí với OPEN-EDU
1. Thầy/cô (quản trị) mở app giáo viên OPEN-EDU → **Quản trị → Ứng dụng kết nối → Thêm ứng dụng**, mã `gochoc-ai`, tích **Kết nối chuẩn LTI 1.3**:
   - Login URL: `https://<app>/lti/login`
   - Launch URL: `https://<app>/lti/launch`
   - JWKS URL: `https://<app>/lti/jwks`
   - Deep link URL: `https://<app>/lti/launch`
2. Bấm **Cấu hình LTI → Chép lti_config.json** → dán nội dung (viết trên 1 dòng) vào biến `LTI_CONFIG` trên Vercel → **Redeploy**.
3. Kiểm tra trong GócHọc: Thầy/cô → **🔗 Kết nối LTI 1.3** thấy nền tảng OPEN-EDU.
4. Nếu đổi địa chỉ app học sinh OPEN-EDU: sửa `frame-ancestors` trong `vercel.json`. Thêm Moodle/Canvas: thêm tên miền của họ vào đó, và gộp cấu hình vào `LTI_CONFIG` (mỗi issuer một khóa).

### 5. Thử trước khi cho HS dùng (theo danh sách của OPEN-EDU)
- [ ] Thầy/cô mở GócHọc từ lớp trên OPEN-EDU → vào thẳng, lớp tự có
- [ ] Soạn 1 phiên → **Trang học → Chọn bài trong app** → giao phiên
- [ ] HS mở Trang học (cả trong khung và thẻ mới, cả iPad) → đúng tên
- [ ] HS làm 1 trắc nghiệm có mã kĩ năng → thấy ở **Hồ sơ học sinh → Hoạt động ở ứng dụng khác**, mức thành thạo đổi
- [ ] Kết thúc phiên → điểm chuyển "Hoàn thành"
- [ ] Tắt app ở trang Quản trị → mở app bị từ chối

## Chạy trên máy
```bash
cp .env.example .env    # điền DATABASE_URL, APP_SECRET; APP_URL=http://localhost:5173
npm install && npm run db:migrate && npm run dev
```

## Cấu trúc
```
api/index.ts          hàm Vercel duy nhất (gói Hobby giới hạn 12 hàm)
server/handler.ts     định tuyến /api/* và /lti/*
server/lti/           oidc.ts (login/launch), launch.ts (tạo GV/lớp/HS), services.ts (AGS, xAPI, Deep Linking), config.ts
server/routes/        teacher.ts, student.ts
server/scoring.ts     3 cách chấm, giữ điểm cao nhất, XP
server/ai.ts          Gemini (không gửi họ tên HS) + bot dự phòng không cần AI
src/                  giao diện: teacher/, student/, Observer.tsx
db/schema.sql         cơ sở dữ liệu
tests/e2e.ts          kiểm thử đầu–cuối với nền tảng LTI giả lập
```

## Lưu ý an toàn dữ liệu trẻ em
- Bot và AI chấm **không nhận họ tên** HS. Gói miễn phí Gemini cho phép Google dùng nội dung gửi lên để cải tiến sản phẩm → nhắc HS không gõ thông tin riêng; muốn chặn hẳn thì bỏ trống `GEMINI_API_KEY` (bot vẫn gợi ý theo nội dung thầy/cô nhập) hoặc dùng gói trả phí.
- App chỉ lưu: tên hiển thị, giới tính (để chia nhóm), mã `sub` OPEN-EDU, bài làm, chat với bot. Không lưu mật khẩu HS, không lưu id_token/access token.
- Điểm gửi về OPEN-EDU chỉ hiện ở mục "Hoạt động ở ứng dụng khác", không cộng sao/xu, không dùng xếp loại.
