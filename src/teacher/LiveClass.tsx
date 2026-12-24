import { useState, type ReactNode } from 'react';
import { api } from '../api';
import { Btn, Countdown, ErrorBox, Loading, Modal, go, toast, useLoad } from '../ui';
import { Grading } from './ChamBai';
import { ChieuMa } from './ChieuMa';
import { ChuanBi, DoiBan } from './ChuanBi';
import { choBaoLau, chuaCoNhom, loiGoi, nhomDangDo, xepNhom } from './lop';
import { TeacherShell } from './TeacherHome';

type Mo = { k: 'chieu' | 'cham' | 'tin' | 'them' | 'oe' | 'chuyen' | 'ket' } | { k: 'cu'; nhom: string | null } | { k: 'nhan'; id: string | null; name: string } | { k: 'nhom'; id: string } | { k: 'dat-lai'; id: string } | { k: 'em'; em: any };
const TT: Record<string, string> = { draft: 'Chưa mở lớp', lobby: 'Đang chờ các em vào', ended: 'Đã kết thúc' };

export function LiveClass({ id }: { id: string }) {
  const { data, error, reload } = useLoad(() => api(`/api/teacher/sessions/${id}/live`, { as: 't' }), [id], 4000);
  const [mo, setMo] = useState<Mo | null>(null);
  if (error && !data) return <div className="page"><ErrorBox text={error} onRetry={reload} /></div>;
  if (!data) return <Loading />;
  const s = data.session, groups: any[] = data.groups, shared = s.device_mode === 'shared', dangHoc = s.status === 'running';
  const dong = () => setMo(null);
  const call = async (path: string, body: any = {}) => { await api(`/api/teacher/sessions/${id}/${path}`, { as: 't', body }); await reload(); };
  const hetGoc = dangHoc && groups.length > 0 && groups.every((g) => g.finished_all), dangDo = nhomDangDo(groups), le = dangHoc ? chuaCoNhom(data.roster, groups) : [];
  const luotCuoi = s.round + 1 >= data.stations.length;
  const nhom = mo && (mo.k === 'nhom' || mo.k === 'dat-lai') ? groups.find((g) => g.id === mo.id) : null;

  async function ketThuc() {
    const r = await api(`/api/teacher/sessions/${id}/end`, { as: 't', body: {} });
    if (r.lti && !r.lti.skipped && r.lti.failed) toast(`${r.lti.failed} điểm chưa gửi được về OPEN-EDU, app sẽ tự gửi lại.`, 'err');
    dong(); await reload();
  }

  return (
    <div className="lop"><TeacherShell title={s.title} back="/gv" right={dangHoc
      ? <Countdown endsAt={hetGoc ? null : s.ends_at} serverNow={s.server_now} />
      : <span className="badge soft">{TT[s.status]}</span>}>

      {error && <p className="info lop-mang">📡 Chưa cập nhật được ({error}) App đang thử lại.</p>}
      {(s.status === 'draft' || s.status === 'lobby') && <>
        <ChuanBi id={id} data={data} reload={reload} onChieu={() => setMo({ k: 'chieu' })} call={call} />
        <div className="row wrap lop-phu"><Btn kind="ghost" onClick={() => go(`/gv/phien/${id}`)}>✏️ Sửa bài soạn</Btn><Btn kind="ghost" onClick={() => setMo({ k: 'them' })}>⋯ Việc khác</Btn></div>
      </>}

      {dangHoc && <>
        <section className="card lop-dk">
          <div className="grow"><h2>{hetGoc ? '🎉 Cả lớp đã đi hết các góc' : `Lượt ${Math.min(s.round + 1, data.stations.length)} trong ${data.stations.length}`}</h2>
            <p>{hetGoc ? 'Thầy cô có thể kết thúc buổi học.' : s.rotation_mode === 'fixed' ? 'Hết giờ, app tự chuyển góc.' : 'Thầy cô bấm nút khi muốn chuyển góc.'}</p></div>
          {!hetGoc && <Btn kind={luotCuoi ? 'ghost' : 'primary'} onClick={() => setMo({ k: 'chuyen' })}>Chuyển góc cả lớp →</Btn>}
          <Btn kind={hetGoc || luotCuoi ? 'primary' : 'ghost'} onClick={() => setMo({ k: 'ket' })}>Kết thúc buổi học</Btn>
        </section>
        <div className="lop-nut">
          <Btn kind={data.pending_grading > 0 ? 'soft' : 'ghost'} onClick={() => setMo({ k: 'cham' })}>✍️ Chấm bài{data.pending_grading > 0 && ` (${data.pending_grading})`}</Btn>
          <Btn kind="ghost" onClick={() => setMo({ k: 'nhan', id: null, name: 'cả lớp' })}>📢 Nhắn cả lớp</Btn>
          <Btn kind="ghost" onClick={() => setMo({ k: 'chieu' })}>📺 Chiếu mã QR</Btn>
          <Btn kind="ghost" onClick={() => setMo({ k: 'them' })}>⋯ Việc khác</Btn>
        </div>
        {le.length > 0 && <section className="card lop-le"><b>Chưa có nhóm:</b> {le.map((r: any) => <button key={r.id} type="button" className="chip" onClick={() => setMo({ k: 'em', em: { id: r.id, name: r.display_name } })}>{r.display_name}</button>)}<small>Em nào đến muộn thì chạm vào tên để xếp nhóm.</small></section>}
        <div className="lop-luoi">{xepNhom(groups).map((g) => {
          const st = data.stations.find((x: any) => x.id === g.station_id), loi = loiGoi(g, data.messages), cam = shared && g.members.find((m: any) => m.id === g.active_student_id);
          return (
            <section key={g.id} className={`card lop-nhom ${g.help ? 'can' : ''}`} aria-label={g.name}>
              {g.help && <div className="lop-goi"><b>🙋 Cần giúp, {choBaoLau(g.help_at, s.server_now)}</b>{loi && <p>“{loi}”</p>}
                <div className="row"><Btn kind="primary" onClick={async () => { await api(`/api/teacher/groups/${g.id}/clear-help`, { as: 't', body: {} }); await reload(); }}>Đã giúp xong</Btn><Btn kind="ghost" onClick={() => setMo({ k: 'nhan', id: g.id, name: g.name })}>Nhắn lại</Btn></div></div>}
              <header><span className="lop-mat" aria-hidden>{g.emoji}</span><div className="grow"><h3>{g.name}</h3><small>{g.finished_all ? '🎉 Đã đi hết các góc' : st ? `${st.emoji} ${st.name}` : ''}</small></div></header>
              {!g.finished_all && g.progress.total > 0 && <div className="lop-viec"><span className="lop-cham" aria-hidden>{Array.from({ length: g.progress.total }, (_, i) => <i key={i} className={i < g.progress.done ? 'on' : ''} />)}</span>{g.progress.done >= g.progress.total ? <b>Xong hết việc</b> : <span>Xong {g.progress.done}/{g.progress.total} việc</span>}</div>}
              <p className="lop-ds">{g.members.map((m: any) => m.name.split(' ').pop()).join(', ')}</p>
              {shared && g.active_student_id && <p className="lop-cam">📱 {cam ? `${cam.name} đang cầm máy` : 'Nhóm đang chọn bạn cầm máy'}</p>}
              {shared && !g.active_student_id && <p className="lop-cam">⚠️ Nhóm chưa vào máy</p>}
              <Btn kind="ghost" onClick={() => setMo({ k: 'nhom', id: g.id })}>Xem nhóm</Btn>
            </section>);
        })}</div>
      </>}

      {s.status === 'ended' && <section className="card lop-buoc lop-ket">
        <h2>🏁 Buổi học đã kết thúc</h2>
        <p>{data.pending_grading > 0 ? <>Còn <b>{data.pending_grading}</b> bài chờ thầy cô chấm.</> : 'Thầy cô đã chấm hết các bài.'}</p>
        {data.pending_grading > 0 && <Btn onClick={() => setMo({ k: 'cham' })}>✍️ Chấm bài ({data.pending_grading})</Btn>}
        <Btn kind={data.pending_grading > 0 ? 'ghost' : 'primary'} onClick={() => go(`/gv/phien/${id}/bao-cao`)}>📈 Xem kết quả cả lớp</Btn>
        <div className="row wrap lop-phu"><Btn kind="ghost" onClick={() => call('open')}>Mở lại lớp</Btn><Btn kind="ghost" onClick={() => setMo({ k: 'them' })}>⋯ Việc khác</Btn></div>
      </section>}

      {mo?.k === 'chieu' && <ChieuMa code={s.join_code} title={s.title} groups={groups} shared={shared} onClose={dong} />}
      {mo?.k === 'cham' && <Grading id={id} onClose={() => { dong(); void reload(); }} />}
      {mo?.k === 'cu' && <Chats id={id} groupId={mo.nhom} onClose={dong} />}
      {mo?.k === 'nhan' && <SendMsg id={id} to={mo} onClose={() => { dong(); void reload(); }} />}
      {mo?.k === 'em' && <DoiBan id={id} em={mo.em} groups={groups} shared={shared} onClose={dong} reload={reload} />}

      {mo?.k === 'chuyen' && <Hoi title="Chuyển cả lớp sang góc tiếp theo?" nut="Chuyển góc" onClose={dong} onYes={async () => { await call('next-round'); dong(); toast('Cả lớp đã sang góc mới'); }}>
        {dangDo.length ? <p>Còn việc chưa xong: {dangDo.map((g) => `${g.name} (${g.progress.total - g.progress.done} việc)`).join(', ')}. Bài các em đang viết dở vẫn được giữ để nộp.</p> : <p>Các nhóm đều đã xong việc ở góc này.</p>}</Hoi>}
      {mo?.k === 'ket' && <Hoi title="Kết thúc buổi học?" nut="Kết thúc" onClose={dong} onYes={ketThuc}>
        <p>Các em sẽ không vào làm bài mới được nữa. Bài đang làm dở còn nộp được trong 15 phút.</p>
        {data.lti.linked_students > 0 && <p>Điểm của {data.lti.linked_students} em sẽ được gửi về OPEN-EDU.</p>}
        {data.pending_grading > 0 && <p>Còn {data.pending_grading} bài chờ chấm, thầy cô chấm sau vẫn được.</p>}</Hoi>}
      {mo?.k === 'dat-lai' && nhom && <Hoi title={`Đổi máy cho ${nhom.name}?`} nut="Đổi máy" onClose={dong} onYes={async () => { await api(`/api/teacher/groups/${nhom.id}/reset-device`, { as: 't', body: {} }); dong(); await reload(); toast(`${nhom.name} nhập mã ${s.join_code} trên máy mới nhé`); }}>
        <p>Máy cũ sẽ bị thoát ra. Nhóm nhập lại mã <b>{s.join_code}</b> trên máy mới. Bài đã nộp không mất.</p></Hoi>}

      {mo?.k === 'nhom' && nhom && <Modal title={`${nhom.emoji} ${nhom.name}`} onClose={dong}>
        <p className="muted">Chạm vào tên để đổi nhóm hoặc vai trò.</p>
        <div className="lop-hang">{nhom.members.map((m: any) => <button key={m.id} type="button" onClick={() => setMo({ k: 'em', em: m })}><span className="grow">{m.role === 'leader' ? '👑 ' : m.role === 'secretary' ? '📝 ' : ''}{m.name}{shared && m.id === nhom.active_student_id && <small> 📱 đang cầm máy</small>}</span><b>{String(Math.round(m.score * 10) / 10).replace('.', ',')} điểm</b></button>)}</div>
        <div className="lop-hang nut">
          <Btn kind="soft" onClick={() => setMo({ k: 'nhan', id: nhom.id, name: nhom.name })}>✉️ Nhắn nhóm này</Btn>
          <Btn kind="ghost" onClick={() => setMo({ k: 'cu', nhom: nhom.id })}>🦉 Xem nhóm hỏi Cú</Btn>
          {!nhom.finished_all && <Btn kind="ghost" onClick={async () => { await call('next-round', { group_id: nhom.id }); toast(`${nhom.name} đã sang góc tiếp theo`); }}>Cho sang góc tiếp theo →</Btn>}
          <Btn kind="ghost" onClick={async () => { await call('next-round', { group_id: nhom.id, back: true }); toast(`${nhom.name} đã về góc trước`); }}>← Cho về góc trước</Btn>
          {shared && <Btn kind="ghost" onClick={() => setMo({ k: 'dat-lai', id: nhom.id })}>🔄 Đổi máy cho nhóm</Btn>}
        </div></Modal>}

      {mo?.k === 'them' && <Modal title="Việc khác" onClose={dong}><div className="lop-hang nut">
        <Btn kind="ghost" onClick={() => setMo({ k: 'tin' })}>✉️ Xem tin nhắn</Btn>
        {s.status !== 'draft' && s.status !== 'lobby' && <Btn kind="ghost" onClick={() => setMo({ k: 'cu', nhom: null })}>🦉 Xem các em hỏi Cú</Btn>}
        {dangHoc && <Btn kind="ghost" onClick={() => go(`/gv/phien/${id}/bao-cao`)}>📈 Xem điểm cả lớp</Btn>}
        <Btn kind="ghost" onClick={() => go(`/gv/phien/${id}`)}>✏️ Sửa bài soạn</Btn>
        <Btn kind="ghost" onClick={() => setMo({ k: 'oe' })}>🔗 Điểm gửi về OPEN-EDU{data.lti.last_error ? ' ⚠️' : ''}</Btn>
        <p className="lop-dugio">👀 Mã cho thầy cô dự giờ: <b>{s.observer_code}</b></p>
      </div></Modal>}
      {mo?.k === 'tin' && <Modal title="Tin nhắn" onClose={dong}><div className="msg-list">
        {!data.messages.length && <p className="lop-trong">Chưa có tin nhắn.</p>}
        {[...data.messages].reverse().map((m: any) => <div key={m.id} className={`msg ${m.from_teacher ? 'me' : ''}`}><small>{m.from_teacher ? `Thầy cô nhắn ${m.group_name || 'cả lớp'}` : `${m.sender_name} (${m.group_name || 'nhóm cũ'})`}</small><div>{m.content}</div>
          {!m.from_teacher && m.group_id && <button type="button" className="link" onClick={() => setMo({ k: 'nhan', id: m.group_id, name: m.group_name })}>Trả lời</button>}</div>)}</div></Modal>}
      {mo?.k === 'oe' && <Modal title="Điểm gửi về OPEN-EDU" onClose={dong}>
        {data.lti.linked_students ? <p><b>{data.lti.linked_students}</b> em được gửi điểm về OPEN-EDU. Đã gửi {data.lti.sent || 0} lần{data.lti.waiting ? `, còn ${data.lti.waiting} lần đang chờ` : ''}.</p> : <p>Chưa có em nào vào lớp này bằng OPEN-EDU, nên chưa có điểm để gửi.</p>}
        {data.lti.last_error && <p className="err-text">Lỗi gần nhất: {data.lti.last_error}</p>}
        {data.lti.linked_students > 0 && <><Btn kind="soft" onClick={async () => { const r = await api(`/api/teacher/sessions/${id}/lti/flush`, { as: 't', body: {} }); toast(r.skipped ? 'App chưa nối với OPEN-EDU' : r.failed ? `Còn ${r.failed} điểm chưa gửi được` : 'Đã gửi xong'); await reload(); }}>Gửi lại điểm</Btn>
          <p className="muted">Điểm hiện ở Hồ sơ học sinh, mục Hoạt động ở ứng dụng khác.</p></>}</Modal>}
    </TeacherShell></div>
  );
}

function Hoi({ title, nut, onYes, onClose, children }: { title: string; nut: string; onYes: () => Promise<unknown>; onClose: () => void; children: ReactNode }) {
  return <Modal title={title} onClose={onClose}>{children}<div className="row lop-hoi"><Btn kind="ghost" onClick={onClose}>Để sau</Btn><Btn onClick={onYes}>{nut}</Btn></div></Modal>;
}

function Chats({ id, groupId, onClose }: { id: string; groupId: string | null; onClose: () => void }) {
  const { data } = useLoad(() => api(`/api/teacher/sessions/${id}/chats${groupId ? `?group_id=${groupId}` : ''}`, { as: 't' }), [id, groupId], 6000);
  return (
    <Modal title="Các em hỏi Cú" onClose={onClose} wide>
      <p className="muted">Thầy cô xem để biết em nào đang hiểu sai, hoặc Cú trả lời chưa đúng.</p>
      {!data ? <Loading /> : <div className="chat-box tall">{data.chats.map((c: any) => (
        <div key={c.id} className={`bubble ${c.role}`}><small>{c.role === 'bot' ? `🦉 Cú, ${c.station_name}` : `${c.student_name} · ${c.group_name}`}</small>{c.content}</div>
      ))}{!data.chats.length && <p className="lop-trong">Chưa có em nào hỏi.</p>}</div>}
    </Modal>
  );
}

const NHAN_NHANH = ['Các em làm tốt lắm! 👏', 'Nhóm đọc lại yêu cầu nhé.', 'Còn 2 phút, các em hoàn thành nhé!', 'Thầy cô tới ngay.'];
function SendMsg({ id, to, onClose }: { id: string; to: { id: string | null; name: string }; onClose: () => void }) {
  const [t, setT] = useState('');
  return (
    <Modal title={`Nhắn ${to.name}`} onClose={onClose}>
      <div className="row wrap">{NHAN_NHANH.map((q) => <button key={q} type="button" className={`chip ${t === q ? 'on' : ''}`} onClick={() => setT(q)}>{q}</button>)}</div>
      <textarea rows={3} value={t} maxLength={500} onChange={(e) => setT(e.target.value)} placeholder="Hoặc thầy cô tự viết…" aria-label="Lời nhắn" />
      <Btn disabled={!t.trim()} onClick={async () => { await api(`/api/teacher/sessions/${id}/message`, { as: 't', body: { group_id: to.id, content: t } }); toast('Đã gửi'); onClose(); }}>Gửi</Btn>
    </Modal>
  );
}
