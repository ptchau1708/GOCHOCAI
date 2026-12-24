import { useEffect, useRef, useState } from 'react';
import { ApiError, api, deviceId, setToken } from '../api';
import { Btn, go, goOpenEdu, useAppConfig } from '../ui';
import { ten } from './LamBai';

/** Vào lớp: gõ đủ 4 số là tự tìm lớp → chạm nhóm → chạm tên. */
export function Join({ initialCode }: { initialCode?: string }) {
  const cfg = useAppConfig();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [loi, setLoi] = useState<{ text: string; mang?: boolean } | null>(null);
  const [info, setInfo] = useState<any>(null);
  const [nhom, setNhom] = useState<string | null>(null);
  const group = info?.groups.find((g: any) => g.id === nhom) || null;

  async function tim(c: string) {
    setBusy(true); setLoi(null); setCode(c);
    try { setInfo(await api('/api/join', { body: { code: c } })); }
    catch (e: any) { setLoi({ text: e instanceof ApiError && e.status === 404 ? 'Mã này chưa đúng. Em nhìn lại mã trên bảng nhé.' : e.message, mang: e instanceof ApiError && (e.status === 0 || e.status >= 500) }); }
    finally { setBusy(false); }
  }
  useEffect(() => { if (initialCode && /^\d{4}$/.test(initialCode)) void tim(initialCode); }, []);

  // Thầy cô đang chia hoặc xếp lại nhóm: tự cập nhật. Lớp đã đóng thì dừng hẳn và về màn nhập mã
  // (gọi mãi bằng mã đã đóng sẽ bị tính là nhập sai, làm khoá nhập mã của cả trường).
  useEffect(() => {
    if (!info) return;
    const t = setInterval(async () => {
      try { setInfo(await api('/api/join', { body: { code } })); }
      catch (e) { if (e instanceof ApiError && e.status >= 400 && e.status < 500) { clearInterval(t); setInfo(null); setNhom(null); setLoi({ text: 'Lớp này vừa đóng. Em hỏi thầy cô mã mới nhé.' }); } }
    }, 5000);
    return () => clearInterval(t);
  }, [!info, code]);

  const go1 = (d: string) => { if (busy) return; const c = (loi || code.length >= 4 ? '' : code) + d; setLoi(null); setCode(c); if (c.length === 4) void tim(c); };
  const xoa = () => { if (!busy) { setCode(loi ? '' : code.slice(0, -1)); setLoi(null); } };
  const phim = useRef({ go1, xoa }); phim.current = { go1, xoa };
  useEffect(() => {
    if (info) return;
    const f = (e: KeyboardEvent) => { if (e.ctrlKey || e.metaKey || e.altKey) return; if (/^\d$/.test(e.key)) phim.current.go1(e.key); else if (e.key === 'Backspace') phim.current.xoa(); };
    window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f);
  }, [info]);

  const lui = () => (group ? setNhom(null) : info ? (setInfo(null), setCode('')) : go('/'));
  const dau = <header className="hs-dau"><div className="hs-khung row">
    <button type="button" className="hs-tron" onClick={lui} aria-label="Quay lại">←</button>
    {info && <b className="grow hs-tua">{info.session.title}</b>}
  </div></header>;

  if (!info) return (
    <div className="play"><div className="hs-man">{dau}
      <main className="hs-khung hs-than hs-vao">
        <h1>Em nhập mã lớp</h1>
        <p>Mã có 4 số, thầy cô ghi trên bảng.</p>
        <div className={`hs-ma ${loi && !loi.mang ? 'sai' : ''}`} role="img" aria-label={code ? `Em đã nhập ${code.split('').join(' ')}` : 'Chưa nhập số nào'}>{[0, 1, 2, 3].map((i) => <i key={i} className={i === code.length ? 'nay' : ''}>{code[i] || ''}</i>)}</div>
        <div className="hs-loinhan" role="status">{busy ? 'Đang tìm lớp…' : loi ? <>{loi.text}{loi.mang && <> <button type="button" className="hs-lk" onClick={() => void tim(code)}>Thử lại</button></>}</> : ''}</div>
        <div className="hs-phim">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => <button key={k} type="button" onClick={() => go1(String(k))}>{k}</button>)}
          <span /><button type="button" onClick={() => go1('0')}>0</button><button type="button" onClick={xoa} aria-label="Xoá một số">⌫</button>
        </div>
        {cfg?.openeduLoginUrl && <button type="button" className="hs-lk" onClick={() => goOpenEdu(cfg.openeduLoginUrl!)}>Vào bằng OPEN-EDU</button>}
      </main>
    </div></div>
  );

  const shared = info.session.device_mode === 'shared';
  async function vao(studentId: string) {
    const r = await api('/api/join/enter', { body: { code, group_id: group.id, student_id: studentId, device_id: deviceId() } });
    setToken('s', r.token); go('/hs');
  }
  return (
    <div className="play"><div className="hs-man">{dau}
      <main className="hs-khung hs-than">
        {!info.groups.length ? <div className="hs-khen"><div className="hs-cu bounce" aria-hidden>🦉</div><h1>Đúng lớp rồi!</h1><p>Thầy cô đang chia nhóm, em chờ một chút nhé.</p></div>
          : !group ? <><h1>{shared ? 'Nhóm em là nhóm nào?' : 'Em ở nhóm nào?'}</h1>
            <div className="hs-ds hs-ban">{info.groups.map((g: any) => (
              <button key={g.id} type="button" className="hs-chon hs-nhom" onClick={() => setNhom(g.id)}><span aria-hidden>{g.emoji}</span><span className="grow"><b>{g.name}</b><small>{g.members.map((m: any) => ten(m.name)).join(', ')}</small></span></button>
            ))}</div></>
            : <><h1>{group.emoji} {group.name}. {shared ? 'Bạn nào cầm máy trước?' : 'Em tên gì?'}</h1>
              <div className="hs-ds hs-ban">{group.members.map((m: any) => (
                <Btn key={m.id} className="hs-chon" onClick={() => vao(m.id)}><b>{ten(m.name)[0]}</b><span className="grow">{m.name}</span></Btn>
              ))}</div>
              <p className="hs-nho">Không thấy tên em? Em bấm mũi tên ← để chọn nhóm khác, hoặc hỏi thầy cô.</p></>}
      </main>
    </div></div>
  );
}
