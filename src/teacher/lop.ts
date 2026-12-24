// Tính toán cho màn hình lên lớp, tách khỏi giao diện để kiểm thử được.
/** Nhóm cần giúp lên đầu (chờ lâu nhất trước); các nhóm còn lại giữ nguyên chỗ để thầy cô quen mắt. */
export const xepNhom = (ds: any[]) => [...ds.filter((g) => g.help).sort((a, b) => +new Date(a.help_at) - +new Date(b.help_at)), ...ds.filter((g) => !g.help)];

/** Lời nhắn đi kèm lần gọi giúp này (nhóm chỉ bấm gọi mà không viết gì thì không có). */
export function loiGoi(g: any, messages: any[]): string | null {
  if (!g.help) return null;
  const m = [...messages].reverse().find((x) => !x.from_teacher && x.group_id === g.id);
  return m && Math.abs(+new Date(g.help_at) - +new Date(m.created_at)) < 10_000 ? m.content : null;
}
export function choBaoLau(tu: string, bayGio: string) { const p = Math.floor((+new Date(bayGio) - +new Date(tu)) / 60_000); return p < 1 ? 'vừa gọi' : `chờ ${p} phút`; }

/** Các nhóm còn việc chưa xong ở góc hiện tại, để nhắc trước khi chuyển góc. */
export const nhomDangDo = (ds: any[]) => ds.filter((g) => !g.finished_all && g.progress.done < g.progress.total);
export const chuaCoNhom = (roster: any[], groups: any[]) => { const co = new Set(groups.flatMap((g) => g.members.map((m: any) => m.id))); return roster.filter((r) => !co.has(r.id)); };

/** Danh sách nhóm mới sau khi chuyển một bạn hoặc đổi vai trò (mỗi nhóm chỉ một nhóm trưởng). */
export function doiNhom(groups: any[], sid: string, doi: { nhom?: string; vai?: string }) {
  return groups.map((g) => {
    let ds = g.members.map((m: any) => ({ student_id: m.id, role: m.role }));
    if (doi.nhom) { ds = ds.filter((m: any) => m.student_id !== sid); if (g.id === doi.nhom) ds.push({ student_id: sid, role: 'member' }); }
    if (doi.vai && ds.some((m: any) => m.student_id === sid)) ds = ds.map((m: any) => (m.student_id === sid ? { ...m, role: doi.vai } : doi.vai !== 'member' && m.role === doi.vai ? { ...m, role: 'member' } : m));
    return { id: g.id, name: g.name, emoji: g.emoji, start_offset: g.start_offset, members: ds };
  });
}
/** Mấy mức điểm bấm nhanh khi chấm, làm tròn nửa điểm. */
export const mucDiem = (max: number) => [...new Set([1, 0.8, 0.6, 0.4].map((k) => Math.round(max * k * 2) / 2))].filter((x) => x > 0);
