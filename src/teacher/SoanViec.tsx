import { useState } from 'react';
import { api } from '../api';
import { Btn, SCORING_LABEL, toast } from '../ui';
import { LOAI, cauMoi, loiViec, tomTat } from './baiDay';

/** Một nhiệm vụ: gập lại chỉ còn một dòng, mở ra thì soạn. Phần ít dùng (điểm, cách tính, mã kĩ năng) gập sẵn. */
export function SoanViec({ t, n, tong, mo, ai, knowledge, subject, grade, onMo, onChange, onXoa, onDoi }: {
  t: any; n: number; tong: number; mo: boolean; ai: boolean; knowledge: string; subject: string; grade: number;
  onMo: () => void; onChange: (p: any) => void; onXoa: () => void; onDoi: (huong: number) => void;
}) {
  const [goiY, setGoiY] = useState<Set<number>>(new Set());
  const c = t.content || {}, qs: any[] = c.questions || [], loi = loiViec(t), l = LOAI[t.type];
  const setC = (p: any) => onChange({ content: { ...c, ...p } });
  const setQ = (i: number, p: any) => setC({ questions: qs.map((q, j) => (j === i ? { ...q, ...p } : q)) });
  const bot = (q: any, oi: number) => ({ options: q.options.filter((_: string, k: number) => k !== oi), answer: q.answer > oi ? q.answer - 1 : q.answer === oi ? 0 : q.answer });

  return (
    <section className={`sb-viec ${mo ? 'mo' : ''}`} id={`viec-${t._k}`} aria-label={`Nhiệm vụ ${n}`}>
      <button type="button" className="sb-dong" aria-expanded={mo} onClick={onMo}>
        <span className="sb-hinh" aria-hidden>{l.hinh}</span>
        <span className="grow"><b>{t.title || `Nhiệm vụ ${n}`}</b><small>{tomTat(t)}</small>{!mo && loi.length > 0 && <small className="sb-loi">⚠️ {loi[0][0].toUpperCase() + loi[0].slice(1)}{loi.length > 1 && ` và ${loi.length - 1} chỗ khác`}</small>}</span>
        <span className="sb-mo">{mo ? 'Gập lại ▲' : 'Sửa ▼'}</span>
      </button>
      {mo && <div className="sb-than">
        <label>Tên nhiệm vụ<input value={t.title} maxLength={150} onChange={(e) => onChange({ title: e.target.value })} placeholder={t.type === 'quiz' ? 'Ví dụ: Chọn đáp án đúng' : t.type === 'short_answer' ? 'Ví dụ: Viết cảm nghĩ của em' : t.type === 'practice' ? 'Ví dụ: Gấp con thuyền giấy' : 'Ví dụ: Chụp tranh nhóm em vẽ'} /></label>

        {t.type === 'quiz' && <>
          {qs.map((q, i) => (
            <div key={i} className="sb-cau" role="group" aria-label={`Câu ${i + 1}`}>
              <div className="row"><b className="grow">Câu {i + 1}</b>{qs.length > 1 && <button type="button" className="link danger" onClick={() => setC({ questions: qs.filter((_, j) => j !== i) })}>Xoá câu</button>}</div>
              <textarea rows={2} value={q.q} maxLength={500} onChange={(e) => setQ(i, { q: e.target.value })} placeholder="Gõ câu hỏi" aria-label={`Nội dung câu ${i + 1}`} />
              <small>Chạm vào chữ cái để chọn đáp án đúng.</small>
              {q.options.map((o: string, oi: number) => { const dung = q.answer === oi; return (
                <div key={oi} className={`sb-pa ${dung ? 'dung' : ''}`}>
                  <button type="button" className="sb-chu" aria-pressed={dung} aria-label={`Câu ${i + 1}: chọn ${'ABCDE'[oi]} là đáp án đúng`} onClick={() => setQ(i, { answer: oi })}>{dung ? '✓' : 'ABCDE'[oi]}</button>
                  <input value={o} maxLength={200} onChange={(e) => setQ(i, { options: q.options.map((x: string, k: number) => (k === oi ? e.target.value : x)) })} placeholder={`Lựa chọn ${'ABCDE'[oi]}`} aria-label={`Câu ${i + 1}, lựa chọn ${'ABCDE'[oi]}`} />
                  {dung && <b className="sb-dung">Đúng</b>}
                  {q.options.length > 2 && <button type="button" className="link" aria-label={`Bỏ lựa chọn ${'ABCDE'[oi]}`} onClick={() => setQ(i, bot(q, oi))}>✕</button>}
                </div>); })}
              <div className="row wrap">
                {q.options.length < 5 && <button type="button" className="link" onClick={() => setQ(i, { options: [...q.options, ''] })}>＋ Thêm lựa chọn</button>}
                {!q.hint && !goiY.has(i) && <button type="button" className="link" onClick={() => setGoiY(new Set(goiY).add(i))}>💡 Thêm gợi ý</button>}
              </div>
              {(q.hint || goiY.has(i)) && <label>💡 Gợi ý khi các em hỏi Cú (không ghi đáp án)<input value={q.hint || ''} maxLength={300} onChange={(e) => setQ(i, { hint: e.target.value })} placeholder="Ví dụ: Em đọc lại câu thứ hai nhé" /></label>}
            </div>
          ))}
          <div className="row wrap">
            <Btn kind="soft" disabled={qs.length >= 15} onClick={() => setC({ questions: [...qs, cauMoi()] })}>＋ Thêm câu hỏi</Btn>
            {ai && <Btn kind="ghost" onClick={async () => {
              const r = await api('/api/teacher/ai/quiz', { as: 't', body: { knowledge, subject, grade, count: 5 } });
              setC({ questions: [...qs.filter((q) => q.q.trim()), ...r.questions].slice(0, 15) }); toast(`AI đã soạn ${r.questions.length} câu, thầy/cô kiểm tra lại nhé`);
            }}>✨ Nhờ AI soạn 5 câu</Btn>}
          </div>
        </>}
        {t.type === 'short_answer' && <>
          <label>Đề bài<textarea rows={3} value={c.prompt || ''} maxLength={1000} onChange={(e) => setC({ prompt: e.target.value })} placeholder="Ví dụ: Viết 2 đến 3 câu về cảnh đẹp quê em." /></label>
          <details><summary>Tiêu chí chấm và bài mẫu (học sinh không thấy)</summary>
            <label>Tiêu chí chấm<textarea rows={2} value={c.rubric || ''} maxLength={1000} onChange={(e) => setC({ rubric: e.target.value })} placeholder="Ví dụ: đủ 3 ý, mỗi ý 3 điểm; đúng chính tả 1 điểm" /></label>
            <label>Bài mẫu<textarea rows={2} value={c.sample || ''} maxLength={1500} onChange={(e) => setC({ sample: e.target.value })} /></label></details>
        </>}
        {t.type === 'practice' && <>
          <label>Yêu cầu<textarea rows={2} value={c.prompt || ''} maxLength={1000} onChange={(e) => setC({ prompt: e.target.value })} placeholder="Ví dụ: Cả nhóm gấp một con thuyền giấy." /></label>
          <label>Các bước, mỗi dòng một bước<textarea rows={4} value={(c.steps || []).join('\n')} onChange={(e) => setC({ steps: e.target.value.split('\n') })} placeholder={'Gấp đôi tờ giấy\nGấp hai góc vào giữa'} /></label>
        </>}
        {t.type === 'photo' && <label>Yêu cầu chụp ảnh<textarea rows={2} value={c.prompt || ''} maxLength={1000} onChange={(e) => setC({ prompt: e.target.value })} placeholder="Ví dụ: Chụp sơ đồ tư duy nhóm em vừa vẽ." /></label>}

        <details><summary>Điểm và cách tính: {+t.points || 0} điểm, {SCORING_LABEL[t.scoring_mode].name.toLowerCase()}</summary>
          <label className="sb-ngan">Điểm tối đa<input type="number" inputMode="numeric" min={0} max={100} value={t.points} onChange={(e) => onChange({ points: e.target.value === '' ? '' : +e.target.value })} /></label>
          <div className="choice-row" role="group" aria-label="Ai được điểm">{Object.entries(SCORING_LABEL).map(([k, v]) => <button key={k} type="button" aria-pressed={t.scoring_mode === k} className={`choice ${t.scoring_mode === k ? 'on' : ''}`} onClick={() => onChange({ scoring_mode: k })}><b>{v.icon} {v.name}</b><small>{v.hint}</small></button>)}</div>
          <label>Mã kĩ năng OPEN-EDU (không bắt buộc, cách nhau bởi dấu phẩy)<input value={Array.isArray(t.skills) ? t.skills.join(', ') : t.skills || ''} onChange={(e) => onChange({ skills: e.target.value })} placeholder="TV5-VIET-MOBAI" /></label>
        </details>
        <div className="row wrap sb-chan">
          <Btn kind="soft" onClick={onMo}>✓ Xong nhiệm vụ này</Btn><span className="spacer" />
          {n > 1 && <Btn kind="ghost" onClick={() => onDoi(-1)}>↑ Đưa lên</Btn>}{n < tong && <Btn kind="ghost" onClick={() => onDoi(1)}>↓ Đưa xuống</Btn>}
          <Btn kind="danger" onClick={onXoa}>Xoá</Btn>
        </div>
      </div>}
    </section>
  );
}
