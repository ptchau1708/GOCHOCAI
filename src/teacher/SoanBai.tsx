import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { Btn, ErrorBox, Hoi, Loading, Modal, go, toast } from '../ui';
import { LOAI, baiMoi, boGocTrong, danhMa, ganMa, gocMoi, gocTrong, soCauDo, viecMoi, xemLai } from './baiDay';
import { SoanViec } from './SoanViec';
import { SUBJECTS, TeacherShell } from './TeacherHome';
import { TaoTuWord } from './TaoTuWord';
import { XemThu } from './XemThu';

const EMOJIS = ['🔍', '✋', '🎨', '🌱', '📖', '✍️', '🧮', '🔬', '🎵', '🗺️', '💡', '🧩'];
const TINH: Record<string, string> = { friendly: '😊 Thân thiện', coach: '🏅 Cổ vũ', explorer: '🧭 Thích khám phá', calm: '🌿 Nhẹ nhàng' };
const BUOC = ['Thông tin', 'Góc và nhiệm vụ', 'Xem thử'];
type Hop = 'icon' | 'goc' | 'word' | 'xoa-goc' | { xoaViec: number } | { cu: any } | { roi: string };

/** Soạn bài qua 3 bước. id = "moi" là bài chưa có trên máy chủ, chỉ tạo khi lưu lần đầu. */
export function SoanBai({ id, buocDau }: { id: string; buocDau?: number }) {
  // Bản đang soạn nằm trong ref để việc lưu ngầm luôn lấy đúng bản mới nhất
  const bai = useRef<any>(null), ma = useRef<string | null>(id === 'moi' ? null : id), ver = useRef(0), daLuu = useRef(0), dang = useRef<Promise<void> | null>(null), con = useRef(true), lanTai = useRef(0);
  const [, ve] = useState(0), veLai = () => { if (con.current) ve((x) => x + 1); };
  const [classes, setClasses] = useState<any[]>([]);
  const [ai, setAi] = useState(false);
  const [err, setErr] = useState('');
  const [buoc, setBuoc] = useState(1);
  const [cur, setCur] = useState(0);
  const [moViec, setMoViec] = useState<string | null>(null);
  const [hop, setHop] = useState<Hop | null>(null);
  const [thu, setThu] = useState<number | null>(null);
  const [lanLoi, setLanLoi] = useState(0);

  async function tai() {
    setErr(''); const lan = ++lanTai.current;    // chỉ nhận lần tải mới nhất, để lần về chậm không ghi đè chữ thầy cô vừa gõ
    try {
      const [s, me] = await Promise.all([ma.current ? api(`/api/teacher/sessions/${ma.current}`, { as: 't' }) : null, api('/api/teacher/me', { as: 't' })]);
      if (!con.current || lan !== lanTai.current) return;
      const d = s ? { ...s.session, stations: s.stations } : { ...baiMoi(), class_id: me.classes.length === 1 ? me.classes[0].id : null, grade_level: me.classes[0]?.grade || 5 };
      bai.current = { ...d, stations: danhMa(d.stations) };
      setClasses(me.classes); setAi(me.ai); setBuoc(buocDau ?? (d.stations.some((x: any) => x.tasks.length) ? 2 : 1));
    } catch (e: any) { if (lan === lanTai.current) setErr(e.message); }
  }

  /** Lưu bản đang soạn. Các lần lưu xếp hàng nhau; thầy cô sửa tiếp trong lúc chờ vẫn không mất. */
  async function luu() {
    while (dang.current) await dang.current.catch(() => {});
    if (ma.current && ver.current === daLuu.current) return;
    const chup = bai.current, v = ver.current;
    if (!chup.title.trim()) throw new Error('Thầy/cô đặt tên bài đã nhé.');
    const viec = (async () => {
      const moi = !ma.current, sid = ma.current ?? (await api('/api/teacher/sessions', { as: 't', body: { title: chup.title, subject: chup.subject, grade_level: chup.grade_level, class_id: chup.class_id } })).id;
      try {
        const r = await api(`/api/teacher/sessions/${sid}`, { as: 't', method: 'PUT', body: chup });
        if (r.stations) bai.current = { ...bai.current, stations: ganMa(bai.current.stations, chup.stations, r.stations) };
      } catch (e) { if (moi) await api(`/api/teacher/sessions/${sid}`, { as: 't', method: 'DELETE' }).catch(() => {}); throw e; }   // không để lại bài rỗng
      ma.current = sid; daLuu.current = v;
      if (moi && con.current) history.replaceState(null, '', `#/gv/phien/${sid}`);
    })();
    dang.current = viec; veLai();
    try { await viec; } finally { dang.current = null; veLai(); }
  }
  const chuaLuu = () => !!bai.current && ver.current !== daLuu.current;

  useEffect(() => {
    con.current = true; void tai();
    const f = (e: BeforeUnloadEvent) => { if (chuaLuu()) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', f);
    return () => {
      con.current = false; window.removeEventListener('beforeunload', f);
      // Rời bằng nút Lùi của máy: vẫn lưu phần đang soạn
      if (chuaLuu() && bai.current.title.trim()) void luu().then(() => toast('Đã lưu bài đang soạn')).catch((e) => toast(`Bài đang soạn chưa lưu được: ${e.message}`, 'err'));
    };
  }, []);
  // Bài chưa dạy thì tự lưu sau vài giây. Lớp đang mở thì chỉ lưu khi thầy cô bấm, để các em không thấy bài sửa dở.
  const d = bai.current, nhap = d?.status === 'draft', tuLuu = nhap && (ma.current || buoc > 1);
  useEffect(() => {
    if (!tuLuu || !chuaLuu() || !d.title.trim()) return;
    const t = setTimeout(() => { luu().catch(() => { setTimeout(() => { if (con.current) setLanLoi((x) => x + 1); }, 8000); }); }, 4000);
    return () => clearTimeout(t);
  }, [ver.current, tuLuu, lanLoi]);

  if (err) return <TeacherShell title="Soạn bài" back="/gv"><ErrorBox text={err} onRetry={tai} /></TeacherShell>;
  if (!d) return <Loading />;

  const sua = (p: any) => { bai.current = { ...bai.current, ...p }; if (p.stations) bai.current.stations = danhMa(p.stations); ver.current++; veLai(); };
  const vt = Math.min(cur, d.stations.length - 1), st = d.stations[vt];
  const suaGoc = (p: any) => sua({ stations: bai.current.stations.map((s: any, i: number) => (i === vt ? { ...s, ...p } : s)) });
  const suaViec = (k: string, p: any) => suaGoc({ tasks: bai.current.stations[vt].tasks.map((t: any) => (t._k === k ? { ...t, ...p } : t)) });
  const doiCho = (ds: any[], i: number, j: number) => { const a = [...ds]; [a[i], a[j]] = [a[j], a[i]]; return a; };
  const chonGoc = (i: number) => { setCur(i); setMoViec(null); };
  async function sang(b: number) { if (b > 1 || chuaLuu()) await luu(); setBuoc(b); setMoViec(null); window.scrollTo(0, 0); }
  async function roi(path: string) {
    if (!ma.current && !bai.current.title.trim()) { ver.current = daLuu.current; go(path); return; }    // bài mới chưa đặt tên: coi như chưa soạn
    await luu();
    if (soCauDo(bai.current)) setHop({ roi: path }); else go(path);
  }
  const themViec = (type: string) => { const t = viecMoi(type); suaGoc({ tasks: [...st.tasks, t] }); setMoViec(t._k); setTimeout(() => document.getElementById(`viec-${t._k}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 60); };

  if (thu !== null) return <><XemThu d={d} gocDau={thu} onHoi={(g) => setHop({ cu: g })} onClose={() => { setThu(null); window.scrollTo(0, 0); }} />{hop && typeof hop === 'object' && 'cu' in hop && <div className="play xt-cu"><ThuCu sessionId={ma.current!} station={hop.cu} onClose={() => setHop(null)} /></div>}</>;

  const can = xemLai(d), soViec = d.stations.reduce((a: number, s: any) => a + s.tasks.length, 0), diem = d.stations.reduce((a: number, s: any) => a + s.tasks.reduce((b: number, t: any) => b + (+t.points || 0), 0), 0);
  const canNang = can.filter((x) => !x.trong), boDuoc = d.stations.length - boGocTrong(d.stations).length;
  const lopKhac = d.class_id && !classes.some((c) => c.id === d.class_id);
  const xemCho = (x: (typeof can)[number]) => { setBuoc(x.buoc); if (x.goc !== undefined) { setCur(x.goc); setMoViec(x.viec !== undefined ? d.stations[x.goc].tasks[x.viec]._k : null); } window.scrollTo(0, 0); };

  return (
    <TeacherShell title={d.title.trim() || 'Bài mới'} back="/gv" onBack={() => roi('/gv').catch((e) => toast(e.message, 'err'))} right={
      dang.current ? <span className="badge">Đang lưu…</span> : chuaLuu() ? (ma.current || buoc > 1) && <><span className="badge warn">Chưa lưu</span><Btn kind={nhap ? 'ghost' : 'primary'} onClick={luu}>Lưu</Btn></> : ma.current && <span className="badge soft">✓ Đã lưu</span>}>
      <nav className="sb-buoc" aria-label="Các bước soạn bài">{BUOC.map((t, i) => <Btn key={t} kind="ghost" className={buoc === i + 1 ? 'nay' : ''} onClick={() => sang(i + 1)}><i>{i + 1}</i>{t}</Btn>)}</nav>
      {!nhap && <p className="info">{d.status === 'ended' ? 'Bài này đã dạy xong. Muốn dạy lớp khác, thầy cô về trang chính, bấm ⋯ rồi chọn “Dùng lại cho lớp khác”.' : 'Lớp đang mở. Các em chỉ thấy phần thầy cô sửa sau khi bấm Lưu.'}</p>}

      {buoc === 1 && <section className="card sb-tt">
        <label>Tên bài<input value={d.title} maxLength={120} autoFocus={!ma.current} onChange={(e) => sua({ title: e.target.value })} placeholder="Ví dụ: Quê hương em" /></label>
        <div className="row wrap">
          <label className="grow">Môn<select value={d.subject || ''} onChange={(e) => sua({ subject: e.target.value })}>{!d.subject && <option value="">Chọn môn</option>}{[...new Set([...SUBJECTS, d.subject].filter(Boolean))].map((s) => <option key={s}>{s}</option>)}</select></label>
          <label>Khối<select value={d.grade_level || 5} onChange={(e) => sua({ grade_level: +e.target.value })}>{Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>Lớp {i + 1}</option>)}</select></label>
        </div>
        <div role="group" aria-label="Dạy cho lớp"><h4>Dạy cho lớp</h4><div className="row wrap">
          {classes.map((c) => <button key={c.id} type="button" className={`chip ${d.class_id === c.id ? 'on' : ''}`} aria-pressed={d.class_id === c.id} onClick={() => sua({ class_id: c.id, grade_level: c.grade || d.grade_level })}>{c.name}</button>)}
          {lopKhac && <span className="chip on">Lớp của đồng nghiệp</span>}
          <button type="button" className={`chip ${d.class_id ? '' : 'on'}`} aria-pressed={!d.class_id} onClick={() => sua({ class_id: null })}>Chọn sau</button></div></div>
        <div role="group" aria-label="Máy của các em"><h4>Các em dùng máy thế nào?</h4><div className="choice-row">
          {[['shared', '👥 Cả nhóm chung một máy', 'Các em chuyền máy cho nhau, chạm tên là đổi bạn làm.'], ['individual', '🙂 Mỗi em một máy', 'Mỗi em vào bằng tên của mình.']].map(([v, t, h]) => <button key={v} type="button" aria-pressed={d.device_mode === v} className={`choice ${d.device_mode === v ? 'on' : ''}`} onClick={() => sua({ device_mode: v })}><b>{t}</b><small>{h}</small></button>)}</div></div>
        <div className="row wrap lop-chia" role="group" aria-label="Thời gian mỗi góc"><h4>Thời gian mỗi góc</h4><div className="row"><button type="button" className="btn ghost" aria-label="Bớt một phút" disabled={d.rotation_minutes <= 1} onClick={() => sua({ rotation_minutes: d.rotation_minutes - 1 })}>−</button><b className="lop-so sb-phut">{d.rotation_minutes} phút</b><button type="button" className="btn ghost" aria-label="Thêm một phút" disabled={d.rotation_minutes >= 90} onClick={() => sua({ rotation_minutes: d.rotation_minutes + 1 })}>+</button></div></div>
        <div role="group" aria-label="Khi hết giờ"><h4>Khi hết giờ</h4><div className="choice-row">
          {[['teacher_directed', '👆 Thầy cô bấm chuyển góc', 'Các nhóm chờ thầy cô.'], ['fixed', '⏱️ App tự chuyển góc', 'Cả lớp sang góc mới đúng giờ.']].map(([v, t, h]) => <button key={v} type="button" aria-pressed={d.rotation_mode === v} className={`choice ${d.rotation_mode === v ? 'on' : ''}`} onClick={() => sua({ rotation_mode: v })}><b>{t}</b><small>{h}</small></button>)}</div></div>
      </section>}

      {buoc === 2 && <div className="sb-khung">
        <nav className="sb-goc" aria-label="Các góc">{d.stations.map((s: any, i: number) => { const thieu = canNang.some((x) => x.goc === i); return <button key={s._k} type="button" className={i === vt ? 'on' : ''} aria-current={i === vt || undefined} onClick={() => chonGoc(i)}><span aria-hidden>{s.emoji}</span><span className="grow"><b>{s.name || `Góc ${i + 1}`}</b><small>{s.tasks.length ? `${s.tasks.length} nhiệm vụ` : 'Chưa có nhiệm vụ'}{thieu && ' ⚠️'}</small></span></button>; })}
          {d.stations.length < 10 && <button type="button" className="sb-them" onClick={() => { const n = d.stations.length; sua({ stations: [...d.stations, gocMoi(`Góc ${n + 1}`, EMOJIS[n % 12])] }); chonGoc(n); }}>＋ Thêm góc</button>}
          <button type="button" className="sb-them" onClick={() => setHop('word')}>📄 Lấy từ tệp Word</button></nav>
        <section className="card sb-o">
          <div className="sb-ten"><button type="button" className="sb-icon" aria-label="Đổi hình của góc" onClick={() => setHop('icon')}>{st.emoji}</button>
            <input value={st.name} maxLength={80} onChange={(e) => suaGoc({ name: e.target.value })} placeholder={`Góc ${vt + 1}`} aria-label="Tên góc" /><Btn kind="ghost" title="Đổi chỗ hoặc xoá góc" onClick={() => setHop('goc')}>⋯</Btn></div>
          <label>Lời dặn các em ở góc này (không bắt buộc)<textarea rows={2} value={st.description || ''} maxLength={1000} onChange={(e) => suaGoc({ description: e.target.value })} placeholder="Ví dụ: Các em đọc bài trang 12 rồi trả lời câu hỏi." /></label>
          {st.tasks.length > 0 && <h3>Nhiệm vụ</h3>}
          {st.tasks.map((t: any, i: number) => <SoanViec key={t._k} t={t} n={i + 1} tong={st.tasks.length} mo={moViec === t._k} ai={ai} knowledge={st.knowledge_text || ''} subject={d.subject} grade={d.grade_level}
            onMo={() => setMoViec(moViec === t._k ? null : t._k)} onChange={(p) => suaViec(t._k, p)} onXoa={() => setHop({ xoaViec: i })} onDoi={(h) => suaGoc({ tasks: doiCho(st.tasks, i, i + h) })} />)}
          {st.tasks.length < 12 && <div role="group" aria-label="Thêm nhiệm vụ"><h3>{st.tasks.length ? 'Thêm nhiệm vụ nữa' : 'Các em làm gì ở góc này?'}</h3><div className="sb-loai">{Object.entries(LOAI).map(([k, l]) => <button key={k} type="button" onClick={() => themViec(k)}><span aria-hidden>{l.hinh}</span><b>{l.ten}</b><small>{l.ta}</small></button>)}</div></div>}
          <details><summary>🦉 Bạn Cú ở góc này {st.knowledge_text?.trim() ? '(đã có kiến thức bài học)' : '(chưa có kiến thức bài học)'}</summary>
            <label>Kiến thức bài học. Cú chỉ giúp các em trong phạm vi này<textarea rows={5} value={st.knowledge_text || ''} onChange={(e) => suaGoc({ knowledge_text: e.target.value })} placeholder="Dán nội dung bài, phần ghi nhớ, ví dụ…" /></label>
            <div className="row wrap"><label className="grow">Cú nói chuyện kiểu<select value={st.bot_persona || 'friendly'} onChange={(e) => suaGoc({ bot_persona: e.target.value })}>{Object.entries(TINH).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
              <label>Số lần gợi ý<input type="number" inputMode="numeric" min={0} max={10} value={st.bot_max_hints ?? 3} onChange={(e) => suaGoc({ bot_max_hints: e.target.value === '' ? '' : +e.target.value })} /></label></div>
            <label>Dặn thêm Cú<textarea rows={2} value={st.bot_custom_prompt || ''} maxLength={1500} onChange={(e) => suaGoc({ bot_custom_prompt: e.target.value })} placeholder="Ví dụ: nhắc em viết hoa tên riêng" /></label>
            <label>Cú không nói về<input value={st.bot_blocked_topics || ''} maxLength={500} onChange={(e) => suaGoc({ bot_blocked_topics: e.target.value })} placeholder="Ví dụ: trò chơi điện tử" /></label>
            <Btn kind="ghost" onClick={async () => { await luu(); setHop({ cu: bai.current.stations[vt] }); }}>💬 Hỏi thử Cú</Btn></details>
        </section></div>}

      {buoc === 3 && <>
        <section className="card sb-xem"><div className="grow"><h2>Xem bài như học sinh</h2><p>Thầy cô làm thử y như các em, không ảnh hưởng gì đến điểm. Bài có {d.stations.length} góc, {soViec} nhiệm vụ, tổng {diem} điểm, khoảng {d.stations.length * d.rotation_minutes} phút.</p></div>
          <Btn kind={canNang.length || !soViec ? 'ghost' : 'soft'} disabled={!soViec} onClick={() => setThu(Math.max(0, d.stations.findIndex((s: any) => s.tasks.length)))}>👀 Xem thử từ đầu</Btn></section>
        {can.length > 0 ? <section className="card sb-can"><h3>Thầy cô xem lại {can.length} chỗ</h3><div className="lop-hang">{can.map((x, i) => <button key={i} type="button" onClick={() => xemCho(x)}><span className="grow">{x.trong ? 'ℹ️' : '⚠️'} {x.loi}</span><b>Sửa →</b></button>)}</div>
          {boDuoc > 0 && soViec > 0 && <Btn kind="ghost" onClick={async () => { sua({ stations: boGocTrong(d.stations) }); setCur(0); await luu(); }}>Bỏ {boDuoc} góc còn trống</Btn>}</section>
          : <p className="sb-ok">✅ Bài đã đủ, thầy cô có thể vào lớp dạy.</p>}
        <div className="nha-lop">{d.stations.map((s: any, i: number) => <button key={s._k} type="button" className="card" disabled={!s.tasks.length} onClick={() => setThu(i)}><b>{s.emoji} {s.name || `Góc ${i + 1}`}</b><small>{s.tasks.length ? `${s.tasks.length} nhiệm vụ · xem thử →` : 'Chưa có nhiệm vụ'}</small></button>)}</div>
      </>}

      <footer className="sb-cuoi"><div>
        {buoc > 1 ? <Btn kind="ghost" onClick={() => sang(buoc - 1)}>← {BUOC[buoc - 2]}</Btn> : <span />}
        {buoc === 1 ? <Btn onClick={() => sang(2)}>Tiếp: soạn các góc →</Btn> : buoc === 2 ? <Btn onClick={() => sang(3)}>Tiếp: xem thử →</Btn>
          : <><span className="spacer" /><Btn kind="ghost" onClick={() => roi('/gv')}>Để dạy sau</Btn><Btn kind={soViec ? 'primary' : 'ghost'} onClick={() => roi(`/gv/phien/${ma.current}/lop-hoc`)}>▶ Vào lớp dạy</Btn></>}
      </div></footer>

      {hop === 'word' && <TaoTuWord dangSoan={d.stations} onClose={() => setHop(null)} onThem={(all) => { sua({ stations: all }); chonGoc(0); }} />}
      {hop === 'icon' && <Modal title="Chọn hình cho góc" onClose={() => setHop(null)}><div className="sb-icons">{[...new Set([...EMOJIS, st.emoji])].map((e) => <button key={e} type="button" className={e === st.emoji ? 'on' : ''} onClick={() => { suaGoc({ emoji: e }); setHop(null); }}>{e}</button>)}</div></Modal>}
      {hop === 'goc' && <Modal title={st.name || `Góc ${vt + 1}`} onClose={() => setHop(null)}><div className="lop-hang nut">
        {vt > 0 && <Btn kind="ghost" onClick={() => { sua({ stations: doiCho(d.stations, vt, vt - 1) }); setCur(vt - 1); setHop(null); }}>↑ Đưa góc này lên trước</Btn>}
        {vt < d.stations.length - 1 && <Btn kind="ghost" onClick={() => { sua({ stations: doiCho(d.stations, vt, vt + 1) }); setCur(vt + 1); setHop(null); }}>↓ Đưa góc này ra sau</Btn>}
        {d.stations.length > 2 ? <Btn kind="danger" onClick={() => { if (gocTrong(st)) { sua({ stations: d.stations.filter((_: any, i: number) => i !== vt) }); chonGoc(Math.max(0, vt - 1)); setHop(null); } else setHop('xoa-goc'); }}>🗑️ Xoá góc này</Btn> : <p className="muted">Mỗi bài cần ít nhất 2 góc nên chưa xoá được.</p>}</div></Modal>}
      {hop === 'xoa-goc' && <Hoi title={`Xoá ${st.name || `góc ${vt + 1}`}?`} nut="Xoá góc" khong="Giữ lại" nguyHiem onClose={() => setHop(null)} onYes={() => { sua({ stations: d.stations.filter((_: any, i: number) => i !== vt) }); chonGoc(Math.max(0, vt - 1)); setHop(null); }}>
        <p>{st.tasks.length} nhiệm vụ trong góc này sẽ mất.{!nhap && ' Bài làm và điểm của các em ở góc này cũng mất.'}</p></Hoi>}
      {hop && typeof hop === 'object' && 'xoaViec' in hop && <Hoi title={`Xoá “${st.tasks[hop.xoaViec]?.title || `Nhiệm vụ ${hop.xoaViec + 1}`}”?`} nut="Xoá" khong="Giữ lại" nguyHiem onClose={() => setHop(null)} onYes={() => { suaGoc({ tasks: st.tasks.filter((_: any, i: number) => i !== hop.xoaViec) }); setMoViec(null); setHop(null); }}>
        <p>Nội dung nhiệm vụ này sẽ mất.{!nhap && ' Bài làm và điểm của các em ở nhiệm vụ này cũng mất.'}</p></Hoi>}
      {hop && typeof hop === 'object' && 'roi' in hop && <Hoi title={`Còn ${soCauDo(d)} câu hỏi chưa đủ`} nut="Bỏ câu đó và đi tiếp" khong="Soạn cho xong" onClose={() => { setHop(null); const x = canNang.find((y) => y.viec !== undefined); if (x) xemCho(x); }} onYes={() => go(hop.roi)}>
        <p>Câu trắc nghiệm cần có nội dung và ít nhất 2 lựa chọn thì app mới lưu được.</p></Hoi>}
      {hop && typeof hop === 'object' && 'cu' in hop && <ThuCu sessionId={ma.current!} station={hop.cu} onClose={() => setHop(null)} />}
    </TeacherShell>
  );
}

function ThuCu({ sessionId, station, onClose }: { sessionId: string; station: any; onClose: () => void }) {
  const [hist, setHist] = useState<{ role: string; content: string }[]>([]);
  const [msg, setMsg] = useState('');
  async function gui() {
    if (!msg.trim()) return;
    const h = [...hist, { role: 'student', content: msg }];
    setHist(h); setMsg('');
    const r = await api(`/api/teacher/sessions/${sessionId}/test-bot`, { as: 't', body: { station_id: station.id, message: msg, history: hist, hint_no: h.filter((x) => x.role === 'bot' && x.content.startsWith('💡')).length } });
    setHist([...h, { role: 'bot', content: r.text }]);
  }
  return (
    <Modal title={`Hỏi thử Cú, ${station.name}`} onClose={onClose}>
      <div className="chat-box">{!hist.length && <p className="lop-trong">Thầy cô đóng vai học sinh, hỏi Cú một câu nhé.</p>}{hist.map((h, i) => <div key={i} className={`bubble ${h.role}`}>{h.content}</div>)}</div>
      <form className="row" onSubmit={(e) => e.preventDefault()}>
        <input className="grow" value={msg} maxLength={500} onChange={(e) => setMsg(e.target.value)} placeholder="Ví dụ: Câu 1 làm thế nào ạ?" aria-label="Câu hỏi" />
        <Btn type="submit" onClick={gui}>Gửi</Btn>
      </form>
    </Modal>
  );
}
