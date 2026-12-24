import { useEffect, useRef, useState } from 'react';
import { api, deviceId, dropFailed, failedQueue, flushQueue, getToken, isQueued, queueSize, retryFailed, setToken } from '../api';
import { Btn, Countdown, Loading, Modal, go, toast, useLoad, useRoute } from '../ui';
import { BaoTin } from '../Home';
import { GoiThayCo, HoiCu } from './HoiCu';
import { LamBai, ten } from './LamBai';
import { chuCua, dsNhap, layNhap } from './nhap';
import { CACH_LAM, LOI, banTiep, soDep, trangThai, viecTiep } from './viec';

function ding() {
  try {
    const a = new AudioContext(); const o = a.createOscillator(); const g = a.createGain();
    o.frequency.value = 880; o.connect(g); g.connect(a.destination); g.gain.setValueAtTime(0.15, a.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + 0.4); o.start(); o.stop(a.currentTime + 0.4);
  } catch { /* không có âm thanh */ }
}
const HINH: Record<string, string> = { quiz: '❓', short_answer: '✏️', practice: '✋', photo: '📷' };
const moViec = (id: string) => go(`/hs/viec/${id}`);
const dongViec = () => location.replace('#/hs');     // nút Lùi của máy không mở lại việc vừa đóng

export function Play() {
  const hasToken = !!getToken('s');
  const lastMsg = useRef(0);
  const [inbox, setInbox] = useState<any[]>([]);
  const { data, error, reload, setData } = useLoad(async () => {
    if (queueSize()) void flushQueue();
    const r = await api(`/api/me/state?since_msg=0`, { as: 's' });
    const fresh = r.messages.filter((m: any) => m.from_teacher && m.id > lastMsg.current);
    if (lastMsg.current && fresh.length) {
      ding(); setInbox((x) => [...x, ...fresh].slice(-3));
      const ids = fresh.map((m: any) => m.id);
      setTimeout(() => setInbox((x) => x.filter((m) => !ids.includes(m.id))), 15000);
    }
    lastMsg.current = Math.max(lastMsg.current, ...r.messages.map((m: any) => m.id), 0) || lastMsg.current || -1;
    return r;
  }, [], 4000);
  const viecId = useRoute().split('/')[3] || null;     // #/hs/viec/<id>
  const mo = useRef<any>(null);                        // việc đang mở, giữ lại khi nhóm đã sang góc khác
  const [nhom, setNhom] = useState(false);             // đang chọn bạn cầm máy
  const [gop, setGop] = useState<'cu' | 'thay' | 'bo' | null>(null);
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);

  useEffect(() => { if (!hasToken) go('/vao'); }, [hasToken]);
  const s = data?.session, g = data?.group, meId: string | null = data ? (data.kind === 'g' ? g?.active_student_id : data.me?.id) || null : null;
  const nhapCu = s ? dsNhap(s.id) : [];
  // Việc đang mở: ưu tiên bản mới từ máy chủ, rồi tới bản đang giữ, rồi tới bản chụp trong bài nháp
  const song = data?.tasks.find((t: any) => t.id === viecId);
  if (song) mo.current = { ...song, goc: data.station?.id };
  else if (viecId && mo.current?.id !== viecId) mo.current = nhapCu.find((n) => n.task.id === viecId)?.task || null;
  const viec = viecId ? mo.current : null;
  useEffect(() => { if (data && viecId && !viec) dongViec(); }, [data, viecId, viec]);

  if (!hasToken) return null;
  if (error && !data) {
    if (/vào lại|đặt lại|không còn/.test(error)) return <BaoTin hinh="🦉" text={error}><Btn className="hs-chinh" onClick={() => { setToken('s', null); go('/vao'); }}>Nhập mã vào lớp</Btn></BaoTin>;
    return <BaoTin hinh="📡" text={error}><Btn className="hs-chinh" onClick={reload}>Thử lại</Btn></BaoTin>;
  }
  if (!data) return <Loading />;

  const shared = data.kind === 'g', failed = failedQueue(), me = g?.members.find((m: any) => m.id === meId) || null;
  const choGui = (t: any, id = meId) => isQueued(t.id, t.scoring_mode === 'individual' ? id : null);
  const tt = (t: any) => trangThai(t, meId, { nhap: !!layNhap(s.id, t.id, chuCua(t, meId, g?.id)), choGui: choGui(t) });
  const ds = data.tasks.map((t: any) => ({ t, tt: tt(t) }));
  const tiep: any = viecTiep(ds.filter((x: any) => x.t.id !== viec?.id));
  // Bài viết dở ở góc trước, của em hoặc của cả nhóm
  const doDang = nhapCu.filter((n) => !data.tasks.some((t: any) => t.id === n.task.id) && (n.chu === meId || n.chu === `nhom:${g?.id}`));
  const conDo = (id: string) => nhapCu.some((n) => n.chu === id);

  async function doiBan(id: string, moLai?: string) {
    if (id !== meId) {
      const cu = data;
      setData({ ...data, group: { ...g, active_student_id: id } });
      try { const r = await api('/api/me/switch', { as: 's', body: { student_id: id, device_id: deviceId() } }); setToken('s', r.token); }
      catch (e: any) { setData(cu); toast(e.message, 'err'); return; }
    }
    setNhom(false);
    if (moLai) moViec(moLai); else if (viecId) dongViec();
    await reload();
  }

  const dongHo = s.status === 'running' ? <Countdown endsAt={s.ends_at} serverNow={s.server_now} /> : null;
  const thu = inbox.length > 0 && <div className="hs-khung"><div className="hs-thu">{inbox.map((m) => (
      <button key={m.id} type="button" onClick={() => setInbox((x) => x.filter((y) => y.id !== m.id))}>📣 <b>{m.sender_name}:</b> {m.content} <small>Chạm để ẩn</small></button>
    ))}</div></div>;
  const chung = <>
    {gop === 'cu' && data.station && <HoiCu stationId={viec?.goc || data.station.id} onClose={() => setGop(null)} />}
    {gop === 'thay' && <GoiThayCo onClose={() => { setGop(null); void reload(); }} />}
    {gop === 'bo' && <Modal title="Bỏ bài chưa gửi được?" onClose={() => setGop(null)}><div className="hs-ds">
      <p>Bỏ rồi thì không lấy lại được. Em hỏi thầy cô trước nhé.</p>
      <button type="button" className="btn hs-chinh" onClick={() => setGop(null)}>Giữ lại</button>
      <Btn className="hs-phu" onClick={() => { dropFailed(); setGop(null); return reload(); }}>Bỏ bài</Btn></div></Modal>}
  </>;

  if (viec && (meId || viec.scoring_mode === 'group_equal')) {
    const quaGoc = !song && (s.status === 'ended' ? 'Buổi học đã kết thúc. Em nộp bài này ngay nhé.' : 'Nhóm em đã sang góc mới. Em nộp bài này rồi sang góc mới nhé.');
    return <div className="play">
      <LamBai key={`${viec.id}:${meId}`} ses={s.id} task={viec} group={g} meId={meId} shared={shared} thongBao={quaGoc || undefined} dongHo={dongHo} thu={thu}
        tiep={song && meId ? tiep : null} banKe={song && g ? banTiep(viec, g.members, meId, (id) => choGui(viec, id)) : null}
        onClose={dongViec} onDone={reload} onGiao={(id, t) => doiBan(id, t || viec.id)} onHoi={() => setGop('cu')} />
      {chung}
    </div>;
  }

  const chonBan = shared && g && s.status === 'running' && (nhom || !meId);
  const lam = s.status === 'running' && data.station && !chonBan;
  const xongHet = lam && !tiep, banCon = xongHet && shared ? data.tasks.map((t: any) => banTiep(t, g.members, meId, (id) => choGui(t, id))).find(Boolean) : null;
  return (
    <div className="play"><div className="hs-man">
      <header className="hs-dau"><div className="hs-khung row">
        {shared && me && s.status === 'running' && !chonBan
          ? <button type="button" className="hs-toi" onClick={() => setNhom(true)}><span className="hs-mat">{g.emoji}</span><span><b>{ten(me.name)} đang làm</b><small>Đổi bạn</small></span></button>
          : <div className="hs-toi"><span className="hs-mat">{g?.emoji || '🦉'}</span><span><b>{shared ? g?.name || s.title : data.me ? `Chào ${ten(data.me.name)}!` : s.title}</b>{!shared && g && <small>{g.name}</small>}</span></div>}
        <span className="spacer" />{dongHo}
        <button type="button" className="hs-tron" onClick={() => go('/hs/ho-so')} aria-label="Thành tích của em">🏅</button>
      </div>{thu}</header>

      <main className="hs-khung hs-than">
        {!online && <p className="hs-bao">📡 Mất mạng rồi. Em cứ làm tiếp, máy vẫn giữ bài.</p>}
        {online && queueSize() > 0 && <p className="hs-bao">⏳ Máy đang gửi {queueSize()} bài…</p>}
        {failed.length > 0 && <div className="hs-the hs-loi" role="alert">
          <p>⚠️ Có {failed.length} bài chưa gửi được: {failed[0].failed} Bài vẫn còn trên máy, em báo thầy cô nhé.</p>
          <div className="row wrap"><Btn className="hs-phu" onClick={async () => { await retryFailed(); await reload(); }}>Gửi lại</Btn><button type="button" className="link" onClick={() => setGop('bo')}>Bỏ bài này</button></div>
        </div>}
        {doDang.map((n) => <div key={n.task.id} className="hs-the hs-nhac">
          <p>✏️ Bài <b>{n.task.title}</b> {n.chu === meId && me ? `của ${ten(me.name)}` : 'của nhóm'} đang làm dở, chưa nộp.</p>
          <button type="button" className="btn hs-phu" onClick={() => moViec(n.task.id)}>Mở ra nộp</button></div>)}

        {s.status === 'ended' && <div className="hs-khen"><div className="hs-cu">🏁</div><h1>Buổi học kết thúc rồi!</h1><p>Cảm ơn các em đã cố gắng.</p><Btn className="hs-chinh" onClick={() => go('/hs/ho-so')}>🏅 Xem thành tích</Btn><Btn className="hs-phu" onClick={() => go('/vao')}>Vào buổi học khác</Btn></div>}
        {(s.status === 'lobby' || s.status === 'draft') && <div className="hs-khen"><div className="hs-cu bounce">🦉</div><h1>Chờ thầy cô bắt đầu nhé!</h1>{g && <><p>Nhóm của em: <b>{g.emoji} {g.name}</b></p><p>{g.members.map((m: any) => ten(m.name)).join(', ')}</p></>}</div>}
        {s.status === 'running' && !g && <div className="hs-khen"><div className="hs-cu bounce">🦉</div><h1>Thầy cô đang xếp nhóm cho em…</h1></div>}
        {data.finished_all && !chonBan && <div className="hs-khen"><div className="hs-cu">🎉</div><h1>Nhóm em đã đi hết các góc!</h1><p>Các em chờ thầy cô nhé.</p></div>}

        {chonBan && <><h1>Bạn nào làm bài?</h1><div className="hs-ds hs-ban">{g.members.map((m: any) => (
          <Btn key={m.id} className={`hs-chon ${m.id === meId ? 'on' : ''}`} onClick={() => doiBan(m.id)}><b>{m.role === 'leader' ? '👑' : m.role === 'secretary' ? '📝' : ten(m.name)[0]}</b><span className="grow">{m.name}</span>{conDo(m.id) && <small>còn bài dở</small>}</Btn>
        ))}</div></>}

        {lam && <>
          <div className="hs-goc"><span aria-hidden>{data.station.emoji}</span><div><small>Góc thứ {data.station.nth} trong {s.station_count} góc</small><h1>{data.station.name}</h1></div></div>
          <div className="hs-chang" aria-hidden>{Array.from({ length: s.station_count }, (_, i) => <i key={i} className={i < data.station.nth ? 'on' : ''} />)}</div>
          {data.station.description && <div className="hs-the"><p className="hs-huong">{data.station.description}</p></div>}
          <div className="hs-ds">{ds.map(({ t, tt: x }: any) => {
            const d = meId ? t.results[meId] : null, nay = tiep?.id === t.id;
            return <button key={t.id} type="button" className={`hs-viec ${x} ${nay ? 'nay' : ''}`} onClick={() => moViec(t.id)}>
              <span className="hs-so" aria-hidden>{x === 'xong' ? '✓' : x === 'cho-cham' || x === 'cho-gui' ? '⏳' : HINH[t.type]}</span>
              <span className="grow"><b>{t.title}</b><small>{x === 'xong' && d ? `Xong rồi, được ${soDep(d.score)}/${soDep(d.max)} điểm` : LOI[x as keyof typeof LOI] || CACH_LAM[t.scoring_mode]}</small></span>
              {nay && <span className="hs-tag">Làm việc này</span>}</button>;
          })}</div>
          {!data.tasks.length && <p className="hs-nho">Góc này chưa có việc. Em làm theo lời thầy cô nhé.</p>}
          {xongHet && data.tasks.length > 0 && <p className="hs-bao">🎉 {me ? ten(me.name) : 'Em'} làm xong hết việc ở góc này rồi!</p>}
        </>}
      </main>

      {g && s.status === 'running' && <footer className="hs-cuoi"><div className="hs-khung hs-cot">
        {lam && tiep && <button type="button" className="btn hs-chinh" onClick={() => moViec(tiep.id)}>{ds.some((x: any) => x.tt !== 'chua') ? 'Làm tiếp' : 'Bắt đầu làm'}</button>}
        {lam && !tiep && banCon && <Btn className="hs-chinh" onClick={() => doiBan(banCon.id)}>Đưa máy cho {ten(banCon.name)}</Btn>}
        {chonBan && meId && <button type="button" className="btn hs-phu" onClick={() => setNhom(false)}>Không đổi bạn</button>}
        <div className="row">
          {lam && meId && <button type="button" className="btn hs-phu grow" onClick={() => setGop('cu')}>🦉 Hỏi Cú</button>}
          <button type="button" className={`btn hs-phu grow ${g.help ? 'dang' : ''}`} onClick={() => setGop('thay')}>{g.help ? '🙋 Đã gọi thầy cô' : '🙋 Gọi thầy cô'}</button>
        </div>
      </div></footer>}
      {chung}
    </div></div>
  );
}
