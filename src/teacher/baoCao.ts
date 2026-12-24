// Tính toán cho trang kết quả, tách khỏi giao diện để kiểm thử được. Dữ liệu vào: /report/details
import { thongKeCau, tron, type CauTK } from '../excel/ketQua';

export const soVn = (n: number) => String(tron(n)).replace('.', ',');
/** Bài đưa ra xem: bài được tính điểm; chưa có điểm thì lấy bài nộp sau cùng. */
export function baiCuaEm(d: any, s: any, t: any) {
  const cua = d.submissions.filter((b: any) => b.task_id === t.id && b.submitted_for.includes(s.id));
  return cua.find((b: any) => b.id === s.scores[t.id]?.submission_id) || cua[cua.length - 1] || null;
}
export const coBai = (d: any, s: any) => d.submissions.some((b: any) => b.submitted_for.includes(s.id));

/** Em chưa nộp bài nào không kéo điểm trung bình xuống (giống bản PDF). */
export function tomTatLop(d: any) {
  const co = d.students.filter((s: any) => coBai(d, s)), vang = d.students.filter((s: any) => !coBai(d, s));
  return { co, vang, tb: co.length ? co.reduce((a: number, s: any) => a + s.total, 0) / co.length : null, noi: d.students.filter((s: any) => s.lti).length };
}
/** Câu có từ 2 bài sai và chưa tới một nửa số bài làm đúng, câu khó nhất trước. Một bài sai thì chưa nói được gì về cả lớp. */
export const cauKho = (d: any): CauTK[] => thongKeCau(d).filter((c) => c.luot - c.dung >= 2 && c.dung / c.luot < 0.5).sort((a, b) => a.dung / a.luot - b.dung / b.luot || b.luot - a.luot);

export interface Viec { t: any; b: any; tt: 'xong' | 'cho' | 'chua'; diem: number | null; sai: { cau: number; q: any; chon: number | null }[] }
/** Việc của một em theo từng góc, kèm những câu trắc nghiệm em làm sai. */
export function viecCuaEm(d: any, s: any): { id: string; ten: string; viec: Viec[] }[] {
  const ra: { id: string; ten: string; viec: Viec[] }[] = [];
  for (const t of d.tasks) {
    if (ra[ra.length - 1]?.id !== t.station_id) ra.push({ id: t.station_id, ten: t.station_name, viec: [] });
    const b = baiCuaEm(d, s, t), sc = s.scores[t.id];
    ra[ra.length - 1].viec.push({
      t, b, tt: sc ? 'xong' : b ? 'cho' : 'chua', diem: sc ? sc.score : null,
      sai: b && t.type === 'quiz' ? (t.content?.questions || []).map((q: any, i: number) => ({ cau: i + 1, q, chon: b.answer?.choices?.[i] ?? null })).filter((x: any) => x.chon !== x.q.answer) : [],
    });
  }
  return ra;
}
export const soViecXong = (d: any, s: any) => d.tasks.filter((t: any) => s.scores[t.id] || baiCuaEm(d, s, t)).length;
/** Các góc và số nhiệm vụ mỗi góc, để ghi hàng tiêu đề của bảng điểm. */
export const cotGoc = (tasks: any[]) => tasks.reduce((a: { id: string; ten: string; n: number }[], t: any) => { const c = a[a.length - 1]; if (c?.id === t.station_id) c.n++; else a.push({ id: t.station_id, ten: t.station_name, n: 1 }); return a; }, []);
