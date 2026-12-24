// Giữ bài em đang làm dở: đổi bạn, đóng việc, chuyển góc hay tải lại trang đều không mất.
// Chữ và lựa chọn nằm ở localStorage. Ảnh nặng nằm riêng ở sessionStorage để không chiếm chỗ của hàng đợi nộp bài (src/api.ts).
export interface Nhap {
  ses: string; chu: string; at: number;
  task: any;                       // bản chụp nhiệm vụ, để mở lại được khi nhóm đã sang góc khác
  choices?: (number | null)[]; cau?: number[]; buoc?: number;
  text?: string; checked?: boolean[]; note?: string; img?: string; tagged?: string[];
}
const KHOA = 'gochoc_nhap', ANH = 'gochoc_nhap_anh:', HAN = 12 * 3600_000;
let nho: Record<string, Nhap> = {}, chiNho = false;               // trình duyệt chặn bộ nhớ thì giữ tạm trong trang
const nhoAnh = new Map<string, string>();

const kho = (k: 'localStorage' | 'sessionStorage') => { try { return globalThis[k] || null; } catch { return null; } };
function doc(): Record<string, Nhap> {
  if (chiNho) return { ...nho };                  // lần ghi trước không vào được kho: bản trong trang mới hơn
  try { const s = kho('localStorage')?.getItem(KHOA); return s ? { ...nho, ...JSON.parse(s) } : { ...nho }; } catch { return { ...nho }; }
}
function ghi(x: Record<string, Nhap>) {
  nho = x;
  try { const s = kho('localStorage'); if (Object.keys(x).length) s?.setItem(KHOA, JSON.stringify(x)); else s?.removeItem(KHOA); chiNho = !s; } catch { chiNho = true; /* đầy: vẫn còn bản trong trang */ }
}
function docAnh(id: string) { if (nhoAnh.has(id)) return nhoAnh.get(id); try { return kho('sessionStorage')?.getItem(ANH + id) || undefined; } catch { return undefined; } }
function ghiAnh(id: string, v?: string) {
  if (v) nhoAnh.set(id, v); else nhoAnh.delete(id);
  try { const s = kho('sessionStorage'); if (v) s?.setItem(ANH + id, v); else s?.removeItem(ANH + id); } catch { /* đầy: vẫn còn bản trong trang */ }
}

/** Chủ của bài: việc cá nhân là của từng em, việc nhóm là của cả nhóm (ai cầm máy cũng làm tiếp được). */
export const chuCua = (task: any, meId: string | null, groupId?: string | null) => (task.scoring_mode === 'individual' ? meId || '' : `nhom:${groupId || ''}`);
export const khoaNhap = (ses: string, taskId: string, chu: string) => `${ses}|${taskId}|${chu}`;
const coBai = (n: Nhap) => !!(n.text?.trim() || n.note?.trim() || n.img || n.checked?.some(Boolean) || n.choices?.some((c) => c !== null));

export function luuNhap(n: Nhap) {
  const id = khoaNhap(n.ses, n.task.id, n.chu), x = doc();
  if (!coBai(n)) { delete x[id]; ghiAnh(id); ghi(x); return; }
  const { img, ...con } = n;
  if (img !== docAnh(id)) ghiAnh(id, img);
  x[id] = { ...con, at: Date.now() }; ghi(x);
}
export function layNhap(ses: string, taskId: string, chu: string): Nhap | null {
  const id = khoaNhap(ses, taskId, chu), n = doc()[id];
  if (!n) return null;
  const day = { ...n, img: docAnh(id) };
  return coBai(day) ? day : null;
}
export function xoaNhap(ses: string, taskId: string, chu: string) { const id = khoaNhap(ses, taskId, chu), x = doc(); delete x[id]; ghiAnh(id); ghi(x); }
/** Bài dở của buổi này. Bài để quá 12 giờ thì dọn, để máy chung không giữ mãi bài của em. */
export function dsNhap(ses: string): Nhap[] {
  const x = doc(); let doi = false;
  for (const [id, n] of Object.entries(x)) if (Date.now() - n.at > HAN) { delete x[id]; ghiAnh(id); doi = true; }
  if (doi) ghi(x);
  return Object.values(x).filter((n) => n.ses === ses).sort((a, b) => a.at - b.at);
}
