// Cấu hình đọc từ biến môi trường (đặt ở Vercel → Settings → Environment Variables)
function req(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Thiếu biến môi trường ${name}`);
  return v;
}

export const env = {
  get databaseUrl() { return req('DATABASE_URL'); },
  // Chuỗi bí mật dài ngẫu nhiên để kí mã phiên của app (HS256)
  get appSecret() { return req('APP_SECRET'); },
  // Địa chỉ gốc của app, không có "/" cuối, ví dụ https://gochoc-ai.vercel.app
  get appUrl() { return (process.env.APP_URL || 'http://localhost:5173').replace(/\/+$/, ''); },
  // Mã mời để thầy/cô tự tạo tài khoản (không vào qua LTI). Bỏ trống = tắt tự đăng kí.
  get teacherInviteCode() { return process.env.TEACHER_INVITE_CODE || ''; },
  // ── Dùng chung tài khoản OPEN-EDU ──
  // Trang OPEN-EDU mở GócHọc (OPEN-EDU tự hỏi đăng nhập rồi mở app qua LTI). Ví dụ:
  // https://openedu-hocopenlms.vercel.app/ung-dung/gochoc-ai   (gochoc-ai = mã ứng dụng khi đăng kí)
  get openeduLoginUrl() { return process.env.OPENEDU_LOGIN_URL || ''; },
  // Issuer LTI của OPEN-EDU — lớp đến từ nền tảng này được lấy danh sách HS qua hàm gochoc_oe.roster
  get openeduIssuer() { return (process.env.OPENEDU_ISSUER || 'https://dhrkppsbamebiklosmzn.supabase.co/functions/v1/lti').replace(/\/+$/, ''); },
  // Gemini (tùy chọn). Không có khóa → bot chạy chế độ gợi ý theo nội dung thầy/cô nhập.
  get geminiKey() { return process.env.GEMINI_API_KEY || ''; },
  get geminiModel() { return process.env.GEMINI_MODEL || 'gemini-flash-lite-latest'; },
  // LTI: nội dung tệp lti_config.json (định dạng pylti1p3) chép từ trang Quản trị của nền tảng
  get ltiConfig() { return process.env.LTI_CONFIG || ''; },
  // Khóa bí mật RSA của app (PEM). Có thể thay "\n" bằng kí tự xuống dòng thật.
  get ltiPrivateKey() { return (process.env.LTI_PRIVATE_KEY || '').replace(/\\n/g, '\n'); },
  get ltiKeyId() { return process.env.LTI_KEY_ID || ''; },
};
