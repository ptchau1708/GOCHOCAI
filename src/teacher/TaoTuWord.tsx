import { useMemo, useState } from 'react';
import { api } from '../api';
import { Btn, Modal, TYPE_LABEL, go, toast } from '../ui';
import { docWord } from '../word/docx';
import { bocTach, chiaDeu, thieuDapAn, type CauHoi, type Goc, type KetQua } from '../word/bocTach';
import { SUBJECTS } from './TeacherHome';

const demCau = (st: Goc[]) => st.reduce((a, s) => a + s.tasks.reduce((b, t) => b + (t.type === 'quiz' ? t.content.questions.length : 1), 0), 0);
const trong = (s: any) => !s.tasks.length && !s.description && !s.knowledge_text;

/** Tải tệp Word → xem trước → tạo phiên mới, hoặc thêm góc vào phiên đang soạn (khi có dangSoan + onThem). */
export function TaoTuWord({ classes = [], dangSoan, onThem, onClose }: { classes?: any[]; dangSoan?: any[]; onThem?: (stations: any[]) => void; onClose: () => void }) {
  const themVao = !!onThem, cu = dangSoan || [];
  const [kq, setKq] = useState<KetQua | null>(null);
  const [tenTep, setTenTep] = useState('');
  const [f, setF] = useState({ title: '', subject: 'Tiếng Việt', grade_level: 5, class_id: classes[0]?.id || '' });
  const [n, setN] = useState(4);
  const [chon, setChon] = useState<Record<string, number>>({});       // đáp án thầy/cô chọn cho câu tệp chưa ghi; -2 = bỏ câu
  const [boTrong, setBoTrong] = useState(true);
  const [loi, setLoi] = useState('');
  const [dang, setDang] = useState(false);
  const [keo, setKeo] = useState(false);

  async function nhan(file?: File | null) {
    if (!file) return;
    setLoi(''); setDang(true); setKq(null); setChon({}); setTenTep(file.name);
    try {
      if (/\.(pdf|pptx?|xlsx?|txt|odt|rtf|jpe?g|png)$/i.test(file.name)) throw new Error('App chỉ đọc tệp Word (.docx). Thầy/cô mở tệp này, chép nội dung sang Word rồi lưu lại nhé.');
      const k = bocTach(await docWord(await file.arrayBuffer()), file.name);
      if (!k.stations.length) throw new Error('Tệp này không có chữ nào đọc được. Nếu nội dung là ảnh chụp thì app chưa đọc được.');
      setKq(k); setN(themVao ? 1 : Math.min(4, Math.max(2, demCau(k.stations))));
      setF((x) => ({ ...x, title: k.title, subject: k.subject || x.subject, grade_level: k.grade || x.grade_level }));
    } catch (e: any) { setLoi(e.message || 'Không đọc được tệp này.'); }
    finally { setDang(false); }
  }

  // Góc sẽ tạo, sau khi áp số góc và đáp án thầy/cô chọn
  const { stations, thieu, matBot } = useMemo(() => {
    if (!kq) return { stations: [] as Goc[], thieu: [] as { k: string; goc: string; q: CauHoi }[], matBot: 0 };
    const goc = kq.coGoc ? kq.stations : chiaDeu(kq, n);
    if (!kq.coGoc && themVao && n === 1) goc[0].name = f.title.slice(0, 80) || goc[0].name;
    const thieu: { k: string; goc: string; q: CauHoi }[] = []; let so = 0;
    const stations = goc.map((s) => ({
      ...s, tasks: s.tasks.map((t) => (t.type !== 'quiz' ? t : {
        ...t, content: { questions: t.content.questions.flatMap((q: CauHoi) => {
          const k = `c${so++}`;
          if (q.answer >= 0) return [q];
          thieu.push({ k, goc: s.name, q });
          return chon[k] === -2 ? [] : [{ ...q, answer: chon[k] ?? -1 }];
        }) },
      })).filter((t) => t.type !== 'quiz' || t.content.questions.length),
    }));
    return { stations, thieu, matBot: demCau(kq.stations) - demCau(goc) };
  }, [kq, n, chon, f.title, themVao]);

  const chuaChon = thieuDapAn(stations), soNV = stations.reduce((a, s) => a + s.tasks.length, 0);
  const gocTrong = stations.filter((s) => !s.tasks.length);
  const giu = boTrong ? cu.filter((s) => !trong(s)) : cu, soTrong = cu.filter(trong).length;
  const quaCho = themVao && giu.length + stations.length > 10;

  async function tao() {
    const st = stations.map((s) => ({ ...s, bot_persona: 'friendly', bot_max_hints: 3 }));
    if (onThem) {
      const all = [...giu, ...st];
      while (all.length < 2) all.push({ name: `Góc ${all.length + 1}`, emoji: '📖', tasks: [], bot_persona: 'friendly', bot_max_hints: 3 } as any);
      onThem(all); toast(`Đã thêm ${st.length} góc. Thầy/cô xem lại rồi bấm Lưu`); onClose(); return;
    }
    while (st.length < 2) st.push({ name: `Góc ${st.length + 1}`, emoji: '✋', description: '', knowledge_text: '', tasks: [], bot_persona: 'friendly', bot_max_hints: 3 });
    const { id } = await api('/api/teacher/sessions', { as: 't', body: f });
    try {
      await api(`/api/teacher/sessions/${id}`, { as: 't', method: 'PUT', body: { ...f, class_id: f.class_id || null, stations: st, group_count: st.length, rotation_minutes: kq?.minutes || 10 } });
    } catch (e) {   // không để lại phiên rỗng khi lưu nội dung lỗi
      await api(`/api/teacher/sessions/${id}`, { as: 't', method: 'DELETE' }).catch(() => {});
      throw e;
    }
    toast(`Đã tạo ${st.length} góc từ tệp Word`); go(`/gv/phien/${id}`);
  }

  return (
    <Modal wide title={themVao ? '📄 Thêm góc từ tệp Word' : '📄 Tạo phiên từ tệp Word'} onClose={onClose}>
      <label className={`word-drop ${keo ? 'on' : ''} ${kq ? 'gon' : ''}`} onDragOver={(e) => { e.preventDefault(); setKeo(true); }} onDragLeave={() => setKeo(false)}
        onDrop={(e) => { e.preventDefault(); setKeo(false); void nhan(e.dataTransfer.files[0]); }}>
        <input type="file" accept=".docx,.doc,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(e) => { void nhan(e.target.files?.[0]); e.target.value = ''; }} />
        <b>{dang ? '⏳ Đang đọc tệp…' : kq ? `📄 ${tenTep}` : '📄 Bấm để chọn tệp Word, hoặc kéo tệp thả vào đây'}</b>
        <small>{kq ? 'Bấm để chọn tệp khác' : 'Tệp .docx, tối đa 20 MB. Tệp được đọc ngay trên máy của thầy/cô.'}</small>
      </label>
      {loi && <div className="card err-box"><p>⚠️ {loi}</p></div>}

      {!kq && <div className="word-help">
        <p><a className="btn soft" href="/mau-goc-hoc.docx" download="Mau goc hoc.docx">⬇️ Tải tệp Word mẫu</a></p>
        <p>Cách soạn để app tự nhận ra:</p>
        <ul>
          <li><b>Góc 1: Khám phá</b> để bắt đầu một góc. Tệp không ghi góc (đề, phiếu bài tập) thì app chia câu hỏi vào các góc.</li>
          <li><b>Nhiệm vụ 1: Tên (Trắc nghiệm, 10 điểm)</b>. Loại có thể là Trắc nghiệm, Tự luận, Thực hành, Chụp ảnh.</li>
          <li><b>Câu 1:</b> rồi <b>A. B. C. D.</b> Đáp án đúng: gạch chân, in đậm, tô màu, hoặc ghi <b>Đáp án: B</b>. Bảng đáp án cuối tệp cũng được.</li>
          <li>Mở đầu dòng bằng <b>Hướng dẫn:</b> hoặc <b>Kiến thức:</b> hoặc <b>Gợi ý:</b> hoặc <b>Tiêu chí:</b> để chữ vào đúng ô.</li>
        </ul>
      </div>}

      {kq && <>
        {!themVao && <>
          <label>Tên bài / phiên<input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
          <div className="row wrap">
            <label className="grow">Môn<select value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })}>{[...new Set([...SUBJECTS, f.subject])].map((s) => <option key={s}>{s}</option>)}</select></label>
            <label>Khối<select value={f.grade_level} onChange={(e) => setF({ ...f, grade_level: +e.target.value })}>{[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((g) => <option key={g} value={g}>Lớp {g}</option>)}</select></label>
            <label className="grow">Lớp học<select value={f.class_id} onChange={(e) => setF({ ...f, class_id: e.target.value })}>
              <option value="">— chọn sau —</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          </div>
        </>}
        {!kq.coGoc && <label>Tệp không chia sẵn góc. Chia câu hỏi thành
          <select value={n} onChange={(e) => { setN(+e.target.value); }}>{Array.from({ length: 10 }, (_, i) => i + 1).filter((i) => themVao || i > 1).map((i) => <option key={i} value={i}>{i} góc</option>)}</select></label>}
        {themVao && soTrong > 0 && <label className="row"><input type="checkbox" style={{ width: 'auto' }} checked={boTrong} onChange={(e) => setBoTrong(e.target.checked)} /> Bỏ {soTrong} góc đang để trống trong phiên</label>}

        <p>Tìm thấy <b>{stations.length} góc</b>, <b>{soNV} nhiệm vụ</b>, <b>{stations.reduce((a, s) => a + s.tasks.reduce((b, t) => b + (t.type === 'quiz' ? t.content.questions.length : 0), 0), 0)} câu trắc nghiệm</b>.</p>
        {!soNV && <div className="info">Chưa thấy câu hỏi hay nhiệm vụ nào trong tệp. App đưa phần chữ vào ô Kiến thức; thầy/cô thêm nhiệm vụ ở bước sau, hoặc soạn theo tệp Word mẫu.</div>}
        {(kq.canhBao.length > 0 || matBot > 0 || (soNV > 0 && gocTrong.length > 0)) && <div className="info"><b>Cần xem lại:</b><ul>
          {kq.canhBao.map((c, i) => <li key={i}>{c}</li>)}
          {soNV > 0 && gocTrong.length > 0 && <li>{gocTrong.map((s) => s.name).join(', ')} chưa có nhiệm vụ nào.</li>}
          {matBot > 0 && <li>Mỗi góc chứa tối đa 12 nhiệm vụ nên {matBot} câu chưa có chỗ. Thầy/cô tăng số góc lên nhé.</li>}
        </ul></div>}

        {thieu.length > 0 && <div className="word-thieu">
          <h4>{chuaChon ? `❓ Còn ${chuaChon} câu chưa biết đáp án đúng: bấm vào đáp án đúng` : '✅ Đã chọn đủ đáp án'}</h4>
          {thieu.map(({ k, goc, q }) => <div key={k} className={`q-edit ${chon[k] === -2 ? 'bo' : ''}`}>
            <div className="row"><b className="grow">{q.q}</b><small className="muted">{goc}</small>
              <button className="link" onClick={() => setChon((x) => { const y = { ...x }; if (y[k] === -2) delete y[k]; else y[k] = -2; return y; })}>{chon[k] === -2 ? 'Lấy lại câu này' : 'Bỏ câu này'}</button></div>
            {chon[k] !== -2 && <div className="row wrap">{q.options.map((o, i) => <button key={i} className={`choice ${chon[k] === i ? 'on' : ''}`} aria-pressed={chon[k] === i} onClick={() => setChon((x) => ({ ...x, [k]: i }))}>{'ABCDE'[i]}. {o}</button>)}</div>}
          </div>)}
        </div>}

        {stations.map((s, i) => <details key={i} className="word-goc">
          <summary>{s.emoji} <b>{s.name}</b> <span className="muted">· {s.tasks.length} nhiệm vụ</span></summary>
          {s.description && <p><b>Hướng dẫn:</b> {s.description}</p>}
          {s.knowledge_text && <p><b>Kiến thức:</b> {s.knowledge_text.length > 400 ? s.knowledge_text.slice(0, 400) + '…' : s.knowledge_text}</p>}
          {s.tasks.map((t, j) => <div key={j} className="q-edit">
            <b>{t.title}</b> <span className="muted">{TYPE_LABEL[t.type]} · {t.points} điểm</span>
            {t.type === 'quiz' ? <ol>{t.content.questions.map((q: CauHoi, k: number) => <li key={k}>{q.q}<div>{q.options.map((o, z) => <span key={z} className={`word-pa ${z === q.answer ? 'dung' : ''}`}>{'ABCDE'[z]}. {o}{z === q.answer ? ' ✓' : ''}</span>)}</div></li>)}</ol>
              : <>{t.content.prompt && <p>{t.content.prompt}</p>}{t.content.steps?.length > 0 && <ol>{t.content.steps.map((x: string, k: number) => <li key={k}>{x}</li>)}</ol>}
                {t.content.rubric && <p className="muted">Tiêu chí: {t.content.rubric}</p>}{t.content.sample && <p className="muted">Bài mẫu: {t.content.sample}</p>}</>}
          </div>)}
        </details>)}
        {kq.chuaDung.length > 0 && <details className="word-goc"><summary>⚠️ {kq.chuaDung.length} dòng app chưa hiểu, không đưa vào bài</summary><ul>{kq.chuaDung.map((c, i) => <li key={i}>{c}</li>)}</ul></details>}

        {quaCho && <p className="info">Mỗi phiên tối đa 10 góc: phiên đang có {giu.length}, tệp có {stations.length}. Thầy/cô xoá bớt góc rồi thêm lại.</p>}
        <Btn kind="big" disabled={chuaChon > 0 || quaCho || (!themVao && !f.title.trim())} onClick={tao}>
          {chuaChon > 0 ? `Chọn đáp án cho ${chuaChon} câu còn lại ở trên` : themVao ? `Thêm ${stations.length} góc vào phiên` : 'Tạo phiên và mở để sửa →'}</Btn>
      </>}
    </Modal>
  );
}
