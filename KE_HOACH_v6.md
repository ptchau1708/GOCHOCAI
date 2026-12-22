# KẾ HOẠCH ỨNG DỤNG "GÓCHỌC AI" — V6 (bản chạy được, kết nối LTI 1.3)

Ngày 05/12/2026 · thay cho bản v5

## 1. V6 khác v5 ở đâu

V5 là bản kế hoạch; v6 là **mã nguồn chạy được** kèm kế hoạch đã chỉnh cho sát thực tế lớp 5 ở trường tiểu học, gói miễn phí, và chuẩn kết nối LTI 1.3 của OPEN-EDU.

| Nội dung v5 | Điều chỉnh ở v6 | Lí do |
| --- | --- | --- |
| Đối tượng chung (THCS/THPT, `middle_school`) | Mặc định **tiểu học, lớp 5**; bot nói câu ngắn, xưng "mình – em" | Thực tế dạy lớp 5 |
| Đăng nhập HS bằng tài khoản Supabase | HS **mở từ OPEN-EDU** (LTI, biết đúng em là ai) hoặc **mã 4 số + chọn tên** | HS tiểu học không nhớ mật khẩu; không tạo thêm tài khoản |
| Frontend gọi thẳng Supabase, bảo mật bằng RLS | Mọi dữ liệu đi qua **1 hàm máy chủ**; RLS bật nhưng khóa hết quyền công khai | Dữ liệu trẻ em; LTI bắt buộc có máy chủ giữ khóa bí mật |
| Supabase riêng | **Dùng chung dự án OPEN-EDU**, ngăn riêng `gochoc`, tài khoản `gochoc_app` không chạm được dữ liệu OPEN-EDU | Gọn một chỗ, giữ suất dự án miễn phí; an toàn như app viết văn (`banviet`) |
| Realtime WebSocket | **Hỏi lại mỗi 4 giây** | Đơn giản, chạy ổn với mạng yếu, đủ cho 1 lớp |
| RAG pgvector + embedding | Bot đọc thẳng **ô Kiến thức của góc** (≤ 6.000 chữ) | Mỗi góc chỉ vài đoạn; bớt chi phí, bớt lỗi |
| Gemini 2.0 Flash (sắp ngừng) | `gemini-flash-lite-latest`, đổi được bằng biến môi trường; **không có khóa vẫn chạy** (bot gợi ý theo nội dung GV) | Không phải trả phí API; không phụ thuộc 1 phiên bản |
| "Nhóm chia đều" nhưng ví dụ lại cho mỗi bạn đủ điểm | Đổi tên thành **"Cả nhóm cùng điểm"**: mỗi bạn nhận đúng điểm của bài nhóm | Bỏ mâu thuẫn trong v5 |
| HS ứng cử NT/TK, HS tự chọn góc (cần GV duyệt) | **Hoãn sang giai đoạn 2**; GV chọn nhóm trưởng trong phòng chờ | Tốn thời gian tiết học 35 phút |
| Mobile native (React Native) | **Bỏ**; dùng web cài lên màn hình (PWA) | Đúng định hướng không làm app trên kho ứng dụng |
| Tích hợp LMS ở giai đoạn 3 | **LTI 1.3 có ngay** (OPEN-EDU, Moodle, Canvas) | Yêu cầu chính của v6 |
| Mô hình kinh doanh thu phí | Bỏ khỏi kế hoạch; dùng miễn phí trong trường | App phục vụ trường, chi phí 0 đ |
| Upload ảnh vào Storage | Ảnh nén ở máy HS (~1000px) rồi lưu kèm bài nộp | Bớt một dịch vụ cần cấu hình |

## 2. Kiến trúc

```
Trình duyệt HS / GV / TV lớp ──► Vercel: trang web (React, PWA)
                                │
                                ▼
                         Vercel: 1 hàm máy chủ  /api/*  /lti/*
                          │            │              │
             Supabase OPEN-EDU, ngăn gochoc  Gemini (tuỳ chọn)  OPEN-EDU (LTI 1.3: OIDC, AGS, xAPI, Deep Linking)
```

- Gói Vercel miễn phí giới hạn 12 hàm → gộp tất cả vào **1 hàm** (`api/index.ts`).
- Kết nối CSDL qua **Transaction pooler** (cổng 6543) — hợp với máy chủ không trạng thái.
- App **không bao giờ chạm CSDL OPEN-EDU**; chỉ nói chuyện qua các đường LTI của OPEN-EDU.

## 3. Kết nối LTI 1.3 (GócHọc là Tool, OPEN-EDU là Platform)

| Luồng | Cách làm trong app |
| --- | --- |
| Mở app (OIDC third-party login) | `/lti/login` tạo `state` + `nonce` (lưu CSDL, dùng 1 lần, sống 10 phút), đặt cookie `SameSite=None; Secure`, chuyển về `/lti/auth` của OPEN-EDU |
| Kiểm id_token | `/lti/launch`: chữ kí RS256 theo JWKS nền tảng, `iss`, `aud`, `exp`, `nonce`, `deployment_id`, `version`, `message_type` |
| Safari/iPad trong khung | Có `lti_storage_target` → cất/đọc `state` qua postMessage `lti.put_data` / `lti.get_data`, chỉ tin đúng origin OPEN-EDU |
| Giữ phiên sau khi mở | Mã ngắn hạn của app (HS256, 6–12 giờ) gửi trong header `Authorization`, không dùng cookie phiên |
| Vai trò | `Instructor`/`Administrator` → thầy/cô (tự tạo lớp theo `context.id`); `Learner` → HS (khóa = `sub`); `Mentor` → báo xem ở OPEN-EDU |
| Deep Linking | Thầy/cô chọn phiên → app kí `LtiDeepLinkingResponse` (custom `phien`, `lineItem` = tổng điểm phiên) → OPEN-EDU tạo Trang học |
| AGS | Mỗi HS 1 điểm/phiên = tổng điểm các nhiệm vụ; gửi lại thì nền tảng cập nhật; `InProgress` khi đang học, `Completed` + `FullyGraded` khi kết thúc; còn bài chờ chấm → `PendingManual` |
| xAPI | Mỗi câu trắc nghiệm (bài cá nhân) → `answered` kèm mã kĩ năng; mỗi nhiệm vụ → `completed` có điểm; mã câu cố định nên gửi lại không trùng |
| Gửi lỗi | Hàng đợi `lti_outbox`, tự gửi lại sau mỗi lần nộp, khi kết thúc phiên, hoặc thầy/cô bấm "Gửi lại điểm" |
| Nhiều nền tảng | `LTI_CONFIG` nhận nguyên tệp `lti_config.json`, gộp được nhiều issuer |

Chưa làm (OPEN-EDU cũng chưa hỗ trợ): Names and Role Provisioning, Dynamic Registration.

## 4. Dữ liệu (db/schema.sql)

`teachers`, `classes`, `students` · `sessions`, `session_collaborators`, `stations`, `tasks` · `groups`, `group_members`, `switch_log` · `submissions` (ai nộp, nộp cho ai), `score_entries` (điểm từng em từng nhiệm vụ, giữ điểm cao nhất, ghi rõ loại điểm) · `chat_messages`, `messages` · `lti_states`, `lti_tickets`, `lti_links`, `lti_outbox` · `rate_limits`.

## 5. Tính năng và trạng thái

| # | Tính năng | v6 |
| --- | --- | --- |
| 1 | Soạn phiên 2–10 góc, 4 kiểu nhiệm vụ, 3 cách chấm, mã kĩ năng | ✅ |
| 2 | AI soạn câu trắc nghiệm từ nội dung bài | ✅ (cần khóa Gemini) |
| 3 | Bot trợ giảng từng góc: tính cách, dặn thêm, chủ đề cấm, gợi ý dần, thử chat | ✅ |
| 4 | Lớp, danh sách HS (dán từ Excel), lớp tự sinh từ OPEN-EDU | ✅ |
| 5 | Phòng chờ, điểm danh, chia nhóm cân bằng nam/nữ / ngẫu nhiên, sửa tay, chọn NT/TK | ✅ |
| 6 | Mã 4 số, chiếu TV, mã dự giờ 6 số (chỉ xem) | ✅ |
| 7 | Máy dùng chung: Quick Switch, nhật kí đổi người, đặt lại máy nhóm | ✅ |
| 8 | Luân chuyển: GV bấm (cả lớp / từng nhóm, tiến/lùi) hoặc tự theo giờ | ✅ |
| 9 | Bảng điều khiển: góc, tiến độ, ai cầm máy, cờ cần giúp, nhắn 2 chiều | ✅ |
| 10 | Chấm tự luận/ảnh, AI gợi ý điểm, nhận xét gửi HS | ✅ |
| 11 | Báo cáo, tách 3 loại điểm, xuất CSV (Excel/VnEdu) | ✅ |
| 12 | Hồ sơ HS: XP, huy hiệu, lịch sử phiên | ✅ |
| 13 | Mất mạng vẫn nộp bài (hàng đợi trên máy), cài PWA | ✅ |
| 14 | LTI 1.3: mở app, Deep Linking, AGS, xAPI, Safari/iPad | ✅ |
| 15 | Đồng GV (mời theo email; GV khác cùng lớp mở từ OPEN-EDU tự thành đồng GV) | ✅ |
| 16 | HS ứng cử NT/TK, HS tự chọn góc | Giai đoạn 2 |
| 17 | Trò chơi lớn: mật thư, QR check-in trạm | Giai đoạn 2 |
| 18 | Kho phiên mẫu dùng chung trong trường | Giai đoạn 2 (hiện có "Nhân bản phiên") |
| 19 | AI chấm ảnh (Gemini Vision) | Giai đoạn 2 |
| 20 | Đồng bộ thời gian thực (WebSocket) khi nhiều lớp dùng cùng lúc | Khi cần |

## 6. Lộ trình áp dụng ở lớp 5A2

| Tuần | Việc |
| --- | --- |
| 1 | Tạo Supabase riêng, triển khai Vercel, đăng kí với OPEN-EDU, chạy danh sách kiểm tra |
| 2 | Soạn 1 phiên thử (Tiếng Việt – văn tả người, 3 góc, 20 phút); 1 nhóm 4–5 em, 1 máy chung |
| 3 | Cả lớp, 4 nhóm, máy chung; ghi lại thời gian Quick Switch, số lần em gọi bot, lỗi gặp |
| 4 | Thống nhất bộ mã kĩ năng với Danh mục kĩ năng OPEN-EDU; dùng cho ≥ 2 môn |
| 5–8 | Mời 1–2 thầy/cô dự giờ (mã 6 số); thu ý kiến; quyết định giai đoạn 2 |

## 7. Số đo

Phiên hoàn thành ≥ 80% · đổi người trên máy chung < 1 giây · bot trả lời < 3 giây (có khóa AI) · 100% điểm phiên về OPEN-EDU trong 1 phút sau khi kết thúc · ≥ 70% HS làm bài cá nhân khi dùng máy chung.

## 8. Rủi ro

| Rủi ro | Cách xử lí trong v6 |
| --- | --- |
| Mất mạng | Bài nộp lưu trên máy, tự gửi khi có mạng; vỏ app mở được khi mất mạng |
| Gemini hết lượt miễn phí / lỗi | Bot tự chuyển sang gợi ý theo nội dung GV; AI chấm chỉ là gợi ý, GV quyết |
| Dữ liệu trẻ em gửi cho AI | Không gửi họ tên; câu bot dặn không hỏi thông tin riêng; có thể tắt AI hoàn toàn |
| HS chọn nhầm tên khi vào bằng mã | Ưu tiên mở từ OPEN-EDU; GV thấy ai đang cầm máy; xem nhật kí đổi người |
| HS không đổi người khi làm bài cá nhân | Dấu chấm tiến độ từng bạn trên thẻ nhiệm vụ; GV thấy trên bảng điều khiển |
| NT gắn tên sai | GV xem bài nộp (ai nộp, nộp cho ai) và chấm lại |
| HS spam bot | Tối đa 8 tin/phút mỗi em |
| Lộ khóa LTI | Tạo cặp mới (`npm run keys`), cập nhật biến môi trường; JWKS tự đổi theo |
| Gửi điểm lỗi | Hàng đợi gửi lại tối đa 8 lần; GV thấy lỗi gần nhất và bấm gửi lại |
