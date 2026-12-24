import { useState } from 'react';
import { api } from '../api';
import { Btn, Loading, Modal, SCORING_LABEL, toast, useLoad } from '../ui';
import { mucDiem } from './lop';

const KHEN = ['Em làm tốt lắm!', 'Em viết thêm ý nữa nhé.', 'Em xem lại đề bài nhé.'];

export function Grading({ id, onClose }: { id: string; onClose: () => void }) {
  const [all, setAll] = useState(false);
  const { data, error, reload } = useLoad(() => api(`/api/teacher/sessions/${id}/submissions${all ? '' : '?status=pending'}`, { as: 't' }), [id, all]);
  return (
    <Modal title="Chấm bài" onClose={onClose} wide>
      <div className="row wrap" role="group" aria-label="Chọn bài để xem">
        <button type="button" className={`chip ${all ? '' : 'on'}`} aria-pressed={!all} onClick={() => setAll(false)}>Bài chờ chấm</button>
        <button type="button" className={`chip ${all ? 'on' : ''}`} aria-pressed={all} onClick={() => setAll(true)}>Tất cả bài viết, ảnh, thực hành</button>
      </div>
      {error && !data ? <p className="err-text">{error}</p> : !data ? <Loading /> : !data.submissions.length ? <p className="lop-trong">{all ? 'Chưa có bài nào.' : '🎉 Đã chấm hết bài.'}</p> : data.submissions.map((sb: any) => <GradeItem key={sb.id} sb={sb} onDone={reload} />)}
    </Modal>
  );
}

function GradeItem({ sb, onDone }: { sb: any; onDone: () => void }) {
  const [score, setScore] = useState<string>(String(sb.score ?? sb.ai_suggestion?.score ?? ''));
  const [fb, setFb] = useState<string>(sb.feedback || sb.ai_suggestion?.feedback || '');
  return (
    <div className={`card grade-item ${sb.status}`}>
      <div className="row between wrap"><b>{sb.for_names.join(', ')}</b><span className="badge">{SCORING_LABEL[sb.scoring_mode].icon} {sb.group_name}</span></div>
      <p className="muted">{sb.station_name} · {sb.task_title}{sb.for_names.length > 1 && sb.submitted_by_name ? ` · ${sb.submitted_by_name} nộp` : ''}</p>
      {sb.answer?.text && <blockquote>{sb.answer.text}</blockquote>}
      {sb.answer?.image && <img src={sb.answer.image} alt="Ảnh bài làm của học sinh" className="sub-img" />}
      {sb.answer?.image_deleted && <p className="muted">🗑️ Ảnh đã được xoá khi dọn dữ liệu cũ.</p>}
      {sb.answer?.checked && <p>Đã làm {sb.answer.checked.filter(Boolean).length}/{(sb.content.steps || []).length} bước {sb.answer.note && `— “${sb.answer.note}”`}</p>}
      {sb.answer?.note && (sb.answer?.image || sb.answer?.image_deleted) && <p>Lời của em: {sb.answer.note}</p>}
      {sb.ai_suggestion && <p className="info">🦉 Cú gợi ý: <b>{sb.ai_suggestion.score}/{sb.max_score}</b>. {sb.ai_suggestion.feedback}</p>}
      <div className="row wrap" role="group" aria-label="Chọn điểm">
        {mucDiem(Number(sb.max_score)).map((d) => <button key={d} type="button" className={`chip lop-diem ${Number(score) === d && score !== '' ? 'on' : ''}`} aria-pressed={score !== '' && Number(score) === d} onClick={() => setScore(String(d))}>{String(d).replace('.', ',')}</button>)}
        <label className="row">Điểm khác<input type="number" inputMode="decimal" step={0.5} min={0} max={sb.max_score} value={score} onChange={(e) => setScore(e.target.value)} style={{ width: 90 }} />/ {sb.max_score}</label>
      </div>
      <div className="row wrap">{KHEN.map((k) => <button key={k} type="button" className="chip" onClick={() => setFb(k)}>{k}</button>)}</div>
      <div className="row wrap">
        <input className="grow" style={{ minWidth: 200 }} value={fb} onChange={(e) => setFb(e.target.value)} placeholder="Lời nhận xét cho em (không bắt buộc)" aria-label="Lời nhận xét" />
        <Btn disabled={score.trim() === ''} onClick={async () => { await api(`/api/teacher/submissions/${sb.id}/grade`, { as: 't', body: { score: Number(score), feedback: fb } }); toast('Đã lưu điểm'); onDone(); }}>{sb.status === 'pending' ? 'Lưu điểm' : 'Sửa điểm'}</Btn>
      </div>
    </div>
  );
}
