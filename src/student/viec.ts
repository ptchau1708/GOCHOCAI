// Tính trạng thái từng việc của em, tách khỏi giao diện để kiểm thử được.
export type TrangThai = 'xong' | 'cho-cham' | 'cho-gui' | 'dang-do' | 'chua';

/** Bài đã nộp gần nhất có tên em (việc nhóm: của cả nhóm). */
export const baiGanNhat = (t: any, meId: string | null) => (t.submissions || []).find((x: any) => t.scoring_mode !== 'individual' || (!!meId && x.for.includes(meId))) || null;

export function trangThai(t: any, meId: string | null, o: { nhap?: boolean; choGui?: boolean } = {}): TrangThai {
  if (o.choGui) return 'cho-gui';
  if (o.nhap) return 'dang-do';
  const b = baiGanNhat(t, meId);
  if (b?.status === 'pending') return 'cho-cham';
  if ((meId && t.results?.[meId]) || b) return 'xong';
  return 'chua';
}
export const LOI: Record<TrangThai, string> = { xong: 'Xong rồi', 'cho-cham': 'Đã nộp, chờ thầy cô chấm', 'cho-gui': 'Đã lưu, có mạng sẽ tự gửi', 'dang-do': 'Em đang làm dở', chua: '' };
export const CACH_LAM: Record<string, string> = { individual: 'Em tự làm', group_equal: 'Cả nhóm cùng làm', group_leader_tag: 'Cả nhóm làm, nhóm trưởng nộp' };

/** Việc nên làm tiếp: ưu tiên bài đang dở, rồi tới bài chưa làm. */
export const viecTiep = <T,>(ds: { t: T; tt: TrangThai }[]): T | null => (ds.find((x) => x.tt === 'dang-do') || ds.find((x) => x.tt === 'chua'))?.t ?? null;

/** Bạn kế tiếp trong nhóm chưa làm việc cá nhân này (tính từ sau bạn đang cầm máy). */
export function banTiep(t: any, members: any[], meId: string | null, choGui: (id: string) => boolean = () => false) {
  if (t.scoring_mode !== 'individual') return null;
  const i = members.findIndex((m) => m.id === meId), vong = [...members.slice(i + 1), ...members.slice(0, Math.max(0, i))];
  return vong.find((m) => !choGui(m.id) && trangThai(t, m.id) === 'chua') || null;
}
export const soSao = (diem: number, toiDa: number) => (toiDa <= 0 ? 3 : diem >= toiDa ? 3 : diem >= toiDa / 2 ? 2 : 1);
export const soDep = (n: unknown) => String(Math.round(Number(n) * 10) / 10).replace('.', ',');
