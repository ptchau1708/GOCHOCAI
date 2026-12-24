# GócHọc AI v6 — dạy học theo góc với trợ giảng AI, kết nối OPEN-EDU theo LTI 1.3

App gồm **1 trang web** (Vite + React) và **1 hàm máy chủ** (Vercel), dữ liệu ở **1 dự án Supabase riêng**. Chi phí: 0 đ trên gói miễn phí của Vercel, Supabase và Gemini.

## Đã làm được

| Phần | Chức năng |
| --- | --- |
| Thầy/cô | Soạn bài qua 3 bước (thông tin, góc và nhiệm vụ, xem thử bằng đúng màn hình học sinh), tự lưu khi chưa dạy; 2–10 góc; 4 kiểu nhiệm vụ (trắc nghiệm, tự luận ngắn, thực hành theo bước, chụp ảnh sản phẩm); 3 cách chấm (cá nhân / cả nhóm cùng điểm / nhóm trưởng gắn tên); mã kĩ năng OPEN-EDU; AI soạn câu hỏi từ nội dung bài; cài tính cách bot, thử chat bot |
| Lớp học | Lớp tự tạo (dán danh sách từ Excel/VnEdu) hoặc tự sinh khi mở từ OPEN-EDU; phòng chờ; điểm danh vắng; chia nhóm cân bằng nam/nữ hoặc ngẫu nhiên; chạm tên để đổi nhóm, chọn nhóm trưởng/thư kí, xếp nhóm cho em đến muộn |
| Điều khiển | Cả lớp trên một màn hình, nhóm cần giúp tự lên đầu kèm lời nhắn; chiếu mã QR và mã 4 số toàn màn hình; đồng hồ; chuyển góc cả lớp hoặc từng nhóm; tự chuyển theo giờ; cờ "cần giúp"; nhắn nhóm/cả lớp; xem ai đang cầm máy; đặt lại máy nhóm; chấm bài tự luận/ảnh bằng nút điểm nhanh (AI gợi ý điểm); xem nhật kí chat bot; báo cáo + tải kết quả bằng tệp Excel (Bảng điểm, Bài làm, Thống kê câu hỏi) hoặc PDF (kết quả chung, phiếu bài làm từng em có ảnh, tin nhắn; cả lớp hoặc một em); dọn dữ liệu cũ của phiên đã kết thúc (chỉ ảnh và tin nhắn, hoặc xoá hẳn); nhân bản phiên để dùng lại; đồng GV (theo email); GV dự giờ (mã 6 số, chỉ xem) |
| Học sinh | Vào bằng mã 4 số (bàn phím số to) hoặc mở thẳng từ OPEN-EDU; Quick Switch trên máy dùng chung; làm mỗi lần một câu, nút chính luôn ở cuối màn hình, máy tự giữ bài đang làm dở (đổi bạn, đóng, tải lại, chuyển góc đều không mất), nghe đọc đề nếu máy có giọng tiếng Việt, làm lại câu sai; nộp bài theo đúng cách chấm; hỏi bot (gợi ý dần, không cho đáp án); nhắn thầy/cô; hồ sơ XP, huy hiệu, điểm tách 3 loại; mất mạng vẫn nộp (tự gửi lại); cài lên màn hình chính (PWA) |
| LTI 1.3 | Đăng nhập OIDC, kiểm đủ id_token (chữ kí, iss, aud, exp, nonce, deployment_id, state dùng 1 lần); chạy trong khung Safari/iPad (kho lưu trữ nền tảng); Deep Linking (thầy/cô giao phiên thành Trang học); AGS gửi tổng điểm phiên; xAPI gửi từng câu kèm mã kĩ năng; hàng đợi gửi lại khi lỗi; nhiều nền tảng cùng lúc (OPEN-EDU, Moodle…) |

Đã kiểm thử: `npm run test:lti` (luồng lớp học đầu–cuối, 18/18), `npm run test:full` (99 tình huống: LTI đúng/sai, bảo mật, 3 cách chấm, luân chuyển, gửi điểm khi nền tảng lỗi, 35 HS cùng lúc, nhiều lớp/nhiều thầy cô; chạy đủ cần `TEST_ADMIN_URL` có bảng OPEN-EDU giả, 99/99), `npm run test:hangdoi` (nộp bài khi mất mạng, 8/8, không cần CSDL), `npm run test:hocsinh` (giữ bài đang làm dở và trạng thái việc của học sinh, huy hiệu, 10/10, không cần CSDL), `npm run test:ketnoi` (kết nối CSDL chết ngầm khi máy chủ ngủ, 3/3), `npm run test:word` (đọc tệp Word, 50/50, không cần CSDL), `npm run test:excel` (tệp kết quả Excel, 18/18, không cần CSDL), `npm run test:donkho` (dữ liệu in PDF và dọn dữ liệu cũ, 10/10; thêm `TEST_ADMIN_URL` để thử lúc kho bị khoá ghi). `npm run test:lop` (xếp nhóm cần giúp, đổi nhóm, mức điểm nhanh, 5/5) `npm run test:soanbai` (soạn bài và xem thử, 7/7) `npm run test:baocao` (trang kết quả, 5/5) và `npm run test:qr` (mã QR vào lớp, đối chiếu với bộ mã khác) cũng không cần CSDL. Trừ `test:hangdoi`, `test:hocsinh`, `test:lop`, `test:soanbai`, `test:baocao`, `test:qr`, `test:word` và `test:excel`, các lệnh cần `DATABASE_URL` trỏ tới một CSDL Postgres **thử nghiệm** (đừng dùng CSDL thật).

## Triển khai (khoảng 30 phút)

### 1. Supabase — dùng CHUNG dự án OPEN-EDU, ngăn riêng `gochoc`
GócHọc nằm trong dự án Supabase của OPEN-EDU (`dhrkppsbamebiklosmzn`), ở **ngăn (schema) riêng `gochoc`**, giống app viết văn dùng ngăn `banviet`:
- Tài khoản CSDL riêng `gochoc_app`: chủ ngăn `gochoc`, tự vào đúng ngăn (`search_path = gochoc`), **không có quyền gì** với `v2` (OPEN-EDU), `banviet`, `auth`.
- Khóa công khai (anon) của Supabase không đọc được ngăn `gochoc`.
- Cài đặt: `db/schema-chung-openedu.sql` (đã chạy sẵn ngày 07/12/2026). Muốn cài vào một dự án riêng thì dùng `db/schema.sql`.
- **Bản 6.1:** CSDL cài ngày 07/12/2026 cần thêm `db/nang-cap-6.1.sql` (đã chạy ngày 22/12/2026 trên dự án OPEN-EDU).
- `DATABASE_URL` dạng: `postgresql://gochoc_app.dhrkppsbamebiklosmzn:MAT_KHAU@aws-…-ap-south-1.pooler.supabase.com:6543/postgres`
  (tên máy chủ pooler xem ở Supabase → dự án OPEN-EDU → **Connect → Transaction pooler**).
- Dữ liệu GócHọc và OPEN-EDU vẫn trao đổi qua **LTI 1.3** (điểm, xAPI), không đọc chéo bảng của nhau.

### 1b. Dùng chung tài khoản OPEN-EDU
- GV, HS **không có tài khoản riêng ở GócHọc**: vào bằng nút **Đăng nhập bằng OPEN-EDU** (đặt `OPENEDU_LOGIN_URL`) hoặc mở GócHọc từ OPEN-EDU. GócHọc không bao giờ hỏi mật khẩu OPEN-EDU.
- Để `TEACHER_INVITE_CODE` trống → tắt tạo tài khoản bằng email.
- Lấy sẵn danh sách HS của lớp: quản trị chạy `db/cau-noi-openedu.sql` **một lần** trong Supabase (SQL Editor, dự án OPEN-EDU). Tệp tạo hàm `gochoc_oe.roster(mã lớp)` chỉ trả **mã + họ tên HS của đúng lớp**; `gochoc_app` vẫn không đọc được bảng nào của OPEN-EDU. Chưa chạy thì danh sách tự đầy dần khi từng em mở app.

### 2. Khóa LTI
```bash
npm install
npm run keys        # tạo private.key, public.key và in ra 1 dòng cho LTI_PRIVATE_KEY
```
`private.key` **không** đưa lên GitHub (đã có trong .gitignore).

### 3. Vercel
1. Đưa thư mục này lên GitHub (kho riêng tư) → vercel.com → **Add New Project** → chọn kho.
2. **Environment Variables** (xem `.env.example`):
   - `DATABASE_URL`, `APP_SECRET` (chuỗi ngẫu nhiên ≥ 32 kí tự), `APP_URL` (địa chỉ thật của app: `https://gochocai.vercel.app`)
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

## Tạo góc học từ tệp Word

- Trang giáo viên: **📄 Tạo từ tệp Word**. Trong màn hình soạn: **📄 Thêm từ Word** (thêm góc vào phiên đang có).
- Tệp `.docx` được đọc ngay trên trình duyệt, không gửi lên máy chủ, không dùng AI. Chỉ nội dung đã xem trước mới được lưu.
- Nhận ra: `Góc 1: …`, `Nhiệm vụ 1: Tên (Trắc nghiệm | Tự luận | Thực hành | Chụp ảnh, 10 điểm)`, `Câu 1:` và `A. B. C. D.` (kể cả số tự động của Word), `Hướng dẫn:`, `Kiến thức:`, `Gợi ý:`, `Các bước:`, `Tiêu chí:`, `Bài mẫu:`.
- Đáp án đúng: gạch chân, đậm, màu, tô nền, dấu `*`, dòng `Đáp án: B`, hoặc bảng đáp án cuối tệp. Câu chưa rõ đáp án thì thầy/cô phải chọn trước khi tạo.
- Tệp không chia góc (đề, phiếu bài tập) thì app chia đều câu hỏi vào số góc thầy/cô chọn.
- Chưa hỗ trợ: hình ảnh trong tệp, tệp `.doc` đời cũ, PDF.
- Mã: `src/word/` (đọc tệp, nhận dạng), `src/teacher/TaoTuWord.tsx` (màn hình). Tệp mẫu `public/mau-goc-hoc.docx` tạo lại bằng `npm run mau:word`.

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
db/nang-cap-6.1.sql   nâng cấp CSDL đã cài trước đó
tests/e2e.ts          kiểm thử đầu–cuối với nền tảng LTI giả lập
tests/full.ts         kiểm thử đầy đủ; tests/hang-doi.ts: nộp bài khi mất mạng; tests/hoc-sinh.ts: giữ bài đang làm dở; tests/lop.ts: màn hình lên lớp; tests/qr.ts: mã QR; tests/soan-bai.ts: soạn bài; tests/bao-cao.ts: trang kết quả
```

## Lưu ý an toàn dữ liệu trẻ em
- Bot và AI chấm **không nhận họ tên** HS. Gói miễn phí Gemini cho phép Google dùng nội dung gửi lên để cải tiến sản phẩm → nhắc HS không gõ thông tin riêng; muốn chặn hẳn thì bỏ trống `GEMINI_API_KEY` (bot vẫn gợi ý theo nội dung thầy/cô nhập) hoặc dùng gói trả phí.
- App chỉ lưu: tên hiển thị, giới tính (để chia nhóm), mã `sub` OPEN-EDU, bài làm, chat với bot. Không lưu mật khẩu HS, không lưu id_token/access token.
- Điểm gửi về OPEN-EDU chỉ hiện ở mục "Hoạt động ở ứng dụng khác", không cộng sao/xu, không dùng xếp loại.
