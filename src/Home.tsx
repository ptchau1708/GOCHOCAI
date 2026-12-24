import type { ReactNode } from 'react';
import { decodeToken, getToken } from './api';
import { go } from './ui';

const conHan = (t: string | null) => { const p = t && decodeToken(t); return !!p && (!p.exp || p.exp * 1000 > Date.now()); };

/** Trang đầu chỉ hỏi một điều: em là học sinh hay thầy cô. */
export function Home() {
  return (
    <div className="play"><div className="hs-man"><main className="hs-khung hs-than hs-nha">
      <div className="hs-linhvat" aria-hidden>🐯🦉🐘</div>
      <h1>Chào mừng đến GócHọc!</h1>
      <div className="hs-ds">
        {conHan(getToken('s')) && <button type="button" className="hs-lon chinh" onClick={() => go('/hs')}><span aria-hidden>▶️</span><span><b>Học tiếp</b><small>Quay lại góc em đang học</small></span></button>}
        <button type="button" className={`hs-lon ${conHan(getToken('s')) ? '' : 'chinh'}`} onClick={() => go('/vao')}><span aria-hidden>🎒</span><span><b>Em là học sinh</b><small>Vào lớp bằng mã 4 số</small></span></button>
        <button type="button" className="hs-lon" onClick={() => go('/gv')}><span aria-hidden>👩‍🏫</span><span><b>Thầy cô</b><small>Soạn bài và dạy học</small></span></button>
      </div>
      <button type="button" className="hs-lk" onClick={() => go('/du-gio')}>Thầy cô dự giờ vào đây</button>
    </main></div></div>
  );
}

/** Một lời nhắn và một việc để làm tiếp, giữa màn hình. */
export function BaoTin({ hinh, text, children }: { hinh: string; text: string; children: ReactNode }) {
  return <div className="play"><div className="hs-man"><main className="hs-khung hs-than"><div className="hs-khen"><div className="hs-cu" aria-hidden>{hinh}</div><p className="hs-diem">{text}</p>{children}</div></main></div></div>;
}
export function Notice({ text }: { text: string }) {
  return <BaoTin hinh="🦉" text={text}><button className="btn hs-chinh" onClick={() => go('/')}>Về trang đầu</button></BaoTin>;
}
