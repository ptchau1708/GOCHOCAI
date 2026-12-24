// Kết quả buổi học → ba trang Excel: Bảng điểm, Bài làm, Thống kê câu hỏi.
// Dữ liệu vào: GET /api/teacher/sessions/:id/report/details
import { cot, ngayExcel, type O, type OVao, type Trang } from './xlsx';

const LOAI: Record<string, string> = { quiz: 'Trắc nghiệm', short_answer: 'Tự luận', practice: 'Thực hành', photo: 'Chụp ảnh' };
const CHAM: Record<string, string> = { individual: 'Cá nhân', group_equal: 'Cả nhóm cùng điểm', group_leader_tag: 'Nhóm trưởng gắn tên' };
export const VAI: Record<string, string> = { leader: 'Nhóm trưởng', secretary: 'Thư kí' };
export const tron = (n: number) => Math.round(n * 100) / 100;
const td = (s: string): O => ({ v: s, k: 'tieuDe' });
export const pa = (q: any, i: unknown) => (Number.isInteger(i) && q.options[i as number] !== undefined ? `${'ABCDE'[i as number]}. ${q.options[i as number]}` : '');

export interface CauTK { goc: string; nhiemVu: string; cau: number; q: any; luot: number; dung: number; trong: number; chon: (number | null)[] }
/** Thống kê từng câu trắc nghiệm theo bài được tính điểm. Bài nhóm tính là một lượt. */
export function thongKeCau(d: any): CauTK[] {
  return d.tasks.filter((t: any) => t.type === 'quiz').flatMap((t: any) => {
    const tinh = new Set(d.students.map((s: any) => s.scores[t.id]?.submission_id).filter(Boolean)), bai = d.submissions.filter((b: any) => tinh.has(b.id));
    return (t.content.questions || []).map((q: any, i: number): CauTK => {
      const chon = bai.map((b: any) => b.answer?.choices?.[i] ?? null);
      return { goc: t.station_name, nhiemVu: t.title, cau: i + 1, q, luot: chon.length, dung: chon.filter((c: any) => c === q.answer).length, trong: chon.filter((c: any) => c === null).length,
        chon: [0, 1, 2, 3, 4].map((k) => (k < q.options.length ? chon.filter((c: any) => c === k).length : null)) };
    });
  });
}

export function trangKetQua(d: any): Trang[] {
  const { session, tasks, students, submissions, max } = d;
  const bat = session.started_at ? new Date(session.started_at) : null;
  const dau = (ten: string): OVao[][] => [
    [{ v: `${ten}: ${session.title}`, k: 'dam' }],
    [{ v: [session.class_name && (/^lớp/i.test(session.class_name) ? session.class_name : `Lớp ${session.class_name}`), session.subject && `Môn ${session.subject}`, bat && `Ngày học ${bat.toLocaleDateString('vi-VN')}`].filter(Boolean).join(' · '), k: 'mo' }],
    [{ v: d.pending_grading ? `Lưu ý: còn ${d.pending_grading} bài chờ chấm, chưa tính vào điểm.` : '', k: 'mo' }],
  ];
  const H = 4;                                    // dòng tiêu đề của cả ba trang

  // ── Trang 1: Bảng điểm. Tổng và thang 10 là công thức: thầy/cô sửa điểm thì tự tính lại
  const C0 = 4, cDau = cot(C0), cCuoi = cot(C0 + tasks.length - 1), cTong = cot(C0 + tasks.length);
  const diem: OVao[][] = [...dau('Bảng điểm'), ['STT', 'Họ tên', 'Nhóm', 'Vai trò', ...tasks.map((t: any) => `${t.station_name}\n${t.title}\n(tối đa ${t.points})`), `Tổng\n(tối đa ${max})`, 'Thang 10', 'Điểm cá nhân', 'Điểm cả nhóm', 'Điểm được gắn tên', 'Số lần hỏi bot'].map(td)];
  students.forEach((s: any, i: number) => {
    const r = H + 1 + i, vung = `${cDau}${r}:${cCuoi}${r}`, co = tasks.some((t: any) => s.scores[t.id]);
    diem.push([{ v: i + 1, k: 'giua' }, s.display_name, s.group_name || '', VAI[s.role] || '', ...tasks.map((t: any): O => ({ v: s.scores[t.id] ? tron(s.scores[t.id].score) : null, k: 'so' })),
      { v: co ? tron(s.total) : '', k: 'so', f: tasks.length ? `IF(COUNT(${vung})=0,"",SUM(${vung}))` : undefined },
      { v: co && max ? tron((10 * s.total) / max) : '', k: 'so', f: tasks.length && max ? `IF(${cTong}${r}="","",ROUND(10*${cTong}${r}/${max},2))` : undefined },
      ...[s.individual, s.group_equal, s.tagged].map((n: number): O => ({ v: co ? tron(n) : null, k: 'so' })), { v: s.chats, k: 'giua' }]);
  });
  const trangDiem: Trang = { ten: 'Bảng điểm', dong: diem, dongTieuDe: H, cotCoDinh: 2, rong: [6, 26, 12, 13, ...tasks.map(() => 17), 11, 10, 11, 11, 12, 10] };

  // ── Trang 2: Bài làm của từng em, kể cả các lần nộp chưa được tính điểm
  const lam: OVao[][] = [...dau('Bài làm'), ['STT', 'Họ tên', 'Nhóm', 'Góc', 'Nhiệm vụ', 'Loại', 'Cách chấm', 'Lần nộp', 'Tính điểm', 'Câu', 'Câu hỏi', 'Em trả lời', 'Đáp án đúng', 'Kết quả', 'Điểm cả bài', 'Tối đa', 'Nhận xét của thầy/cô', 'Nộp lúc'].map(td)];
  let stt = 0;
  for (const s of students) for (const t of tasks) {
    const cua = submissions.filter((b: any) => b.task_id === t.id && b.submitted_for.includes(s.id));
    cua.forEach((b: any, lan: number) => {
      const cho = b.status === 'pending', tinh = s.scores[t.id]?.submission_id === b.id, luc: O = { v: ngayExcel(new Date(b.created_at)), k: 'ngay' };
      const them = (cau: number | null, hoi: string, tra: string, dung: string, kq: O, dongDau: boolean) => lam.push([{ v: ++stt, k: 'giua' }, s.display_name, s.group_name || '', t.station_name, t.title, LOAI[t.type] || t.type, CHAM[t.scoring_mode] || '', { v: lan + 1, k: 'giua' }, { v: tinh ? 'Có' : cho ? '' : 'Không', k: 'giua' },
        { v: cau, k: 'giua' }, hoi, tra, dung, kq, { v: dongDau && !cho && b.score !== null ? tron(Number(b.score)) : null, k: 'so' }, { v: dongDau ? Number(b.max_score) : null, k: 'so' }, dongDau && !cho ? b.feedback || '' : '', luc]);
      const c = t.content || {}, a = b.answer || {};
      if (t.type === 'quiz') (c.questions || []).forEach((q: any, i: number) => {
        const chon = a.choices?.[i] ?? null;
        them(i + 1, q.q, pa(q, chon), pa(q, q.answer), chon === null ? { v: 'Bỏ trống', k: 'cho' } : chon === q.answer ? { v: 'Đúng', k: 'dung' } : { v: 'Sai', k: 'sai' }, i === 0);
      });
      else {
        const kq: O = cho ? { v: 'Chờ chấm', k: 'cho' } : { v: t.type === 'practice' ? '' : 'Đã chấm', k: 'giua' };
        let tra = a.text || '';
        if (t.type === 'practice') { const b2: string[] = c.steps || [], thieu = b2.filter((_, i) => !a.checked?.[i]); tra = `Xong ${b2.length - thieu.length}/${b2.length} bước${thieu.length ? `. Chưa làm: ${thieu.join('; ')}` : ''}`; }
        if (t.type === 'photo') tra = a.image_deleted ? '(Đã nộp ảnh; ảnh đã xoá khi dọn dữ liệu cũ)' : '(Đã nộp ảnh, xem trong app)';
        them(null, c.prompt || t.title, tra + (a.note ? `\nGhi chú của em: ${a.note}` : ''), '', kq, true);
      }
    });
  }
  const trangLam: Trang = { ten: 'Bài làm', dong: lam, dongTieuDe: H, cotCoDinh: 2, rong: [6, 24, 11, 17, 22, 13, 18, 7, 8, 6, 36, 36, 24, 11, 9, 8, 32, 17] };

  // ── Trang 3: Thống kê từng câu trắc nghiệm
  const tk: OVao[][] = [...dau('Thống kê câu hỏi'), ['Góc', 'Nhiệm vụ', 'Câu', 'Câu hỏi', 'Đáp án đúng', 'Số lượt làm', 'Số lượt đúng', 'Tỉ lệ đúng', 'Bỏ trống', 'Chọn A', 'Chọn B', 'Chọn C', 'Chọn D', 'Chọn E', 'Ghi chú'].map(td)];
  for (const c of thongKeCau(d)) {
    const tl = c.luot ? c.dung / c.luot : 0;
    tk.push([c.goc, c.nhiemVu, { v: c.cau, k: 'giua' }, c.q.q, pa(c.q, c.q.answer), { v: c.luot, k: 'giua' }, { v: c.dung, k: 'giua' }, { v: c.luot ? tl : null, k: 'phanTram' }, { v: c.trong, k: 'giua' },
      ...c.chon.map((n, k): O => ({ v: n, k: k === c.q.answer ? 'dung' : 'giua' })), !c.luot ? { v: 'Chưa ai làm', k: 'chu' } : tl < 0.5 ? { v: 'Nên dạy lại', k: 'sai' } : '']);
  }
  return [trangDiem, trangLam, { ten: 'Thống kê câu hỏi', dong: tk, dongTieuDe: H, rong: [17, 22, 6, 42, 24, 9, 9, 9, 9, 8, 8, 8, 8, 8, 14] }];
}
