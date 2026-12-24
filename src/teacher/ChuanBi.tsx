import { useState } from 'react';
import { api } from '../api';
import { Btn, Modal, go, toast } from '../ui';
import { chuaCoNhom, doiNhom } from './lop';

const VAI: Record<string, string> = { member: 'Thành viên', leader: '👑 Nhóm trưởng', secretary: '📝 Thư kí' };
const mat = (g?: string) => (g === 'female' ? '👧' : g === 'male' ? '👦' : '🙂');

/** Chạm vào tên một em: đổi nhóm hoặc vai trò, lưu ngay. Dùng cả lúc chuẩn bị lẫn khi đang học. */
export function DoiBan({ id, em, groups, shared, onClose, reload }: { id: string; em: { id: string; name: string }; groups: any[]; shared: boolean; onClose: () => void; reload: () => Promise<unknown> | void }) {
  const cu = groups.find((g) => g.members.some((m: any) => m.id === em.id)), vai = cu?.members.find((m: any) => m.id === em.id)?.role;
  async function luu(doi: { nhom?: string; vai?: string }, loi: string) {
    await api(`/api/teacher/sessions/${id}/groups`, { as: 't', method: 'PUT', body: { groups: doiNhom(groups, em.id, doi) } });
    toast(loi); onClose(); await reload();
  }
  return (
    <Modal title={em.name} onClose={onClose}>
      {cu && <><p><b>Vai trò trong {cu.name}</b></p><div className="row wrap">{Object.entries(VAI).map(([k, t]) => <Btn key={k} kind={vai === k ? 'soft' : 'ghost'} disabled={vai === k} onClick={() => luu({ vai: k }, `${em.name}: ${t}`)}>{t}{vai === k && ' ✓'}</Btn>)}</div></>}
      <p><b>{cu ? 'Chuyển sang nhóm khác' : 'Cho em vào nhóm'}</b></p>
      <div className="row wrap">{groups.filter((g) => g.id !== cu?.id).map((g) => <Btn key={g.id} kind="ghost" onClick={() => luu({ nhom: g.id }, `${em.name} đã vào ${g.name}`)}>{g.emoji} {g.name} ({g.members.length})</Btn>)}</div>
      {cu && shared && <p className="muted">Nếu em đang cầm máy của nhóm cũ, máy đó sẽ tự hỏi bạn nào làm tiếp.</p>}
    </Modal>
  );
}

/** Chuẩn bị vào lớp: 1. chia nhóm → 2. chiếu mã cho các em vào → 3. bắt đầu. */
export function ChuanBi({ id, data, reload, onChieu, call }: { id: string; data: any; reload: () => Promise<unknown> | void; onChieu: () => void; call: (path: string, body?: any) => Promise<void> }) {
  const s = data.session, groups: any[] = data.groups, shared = s.device_mode === 'shared';
  const [vang, setVang] = useState<Set<string>>(new Set());
  const [mode, setMode] = useState(s.grouping_mode === 'random' ? 'random' : 'gender_balanced');
  const [count, setCount] = useState<number>(s.group_count || 4);
  const [chia, setChia] = useState(false);
  const [em, setEm] = useState<any>(null);
  const le = chuaCoNhom(data.roster, groups), daVao = groups.filter((g) => g.active_student_id).length, du = !shared || daVao >= groups.length, buoc = !groups.length ? 1 : s.status === 'draft' || !du ? 2 : 3;

  if (!s.class_id) return <section className="card lop-buoc"><h2>Buổi học này chưa chọn lớp</h2><p>Thầy cô vào phần soạn bài để chọn lớp trước, hoặc giao bài qua OPEN-EDU để app tự gắn lớp.</p><Btn onClick={() => go(`/gv/phien/${id}`)}>Mở phần soạn bài</Btn></section>;

  async function chiaNhom() {
    await api(`/api/teacher/sessions/${id}/groups`, { as: 't', body: { mode, count, absent: [...vang] } });
    setChia(false); await reload();
  }
  const banChia = <>
    <p>Lớp có <b>{data.roster.length}</b> em{vang.size > 0 && <>, vắng <b>{vang.size}</b></>}. Chạm vào tên em <b>vắng mặt</b>.</p>
    <div className="roster">{data.roster.map((r: any) => { const v = vang.has(r.id); return <button key={r.id} type="button" className={`chip ${v ? 'off' : ''}`} aria-pressed={v} onClick={() => { const a = new Set(vang); if (v) a.delete(r.id); else a.add(r.id); setVang(a); }}>{mat(r.gender)} {r.display_name}{v && ' (vắng)'}</button>; })}</div>
    {!data.roster.length && <p className="info">Lớp chưa có học sinh. Thầy cô thêm danh sách ở trang lớp, hoặc để các em mở app từ OPEN-EDU.</p>}
    <div className="row wrap lop-chia">
      <div className="row" role="group" aria-label="Số nhóm"><b>Số nhóm</b><button type="button" className="btn ghost" aria-label="Bớt một nhóm" disabled={count <= 1} onClick={() => setCount(count - 1)}>−</button><b className="lop-so">{count}</b><button type="button" className="btn ghost" aria-label="Thêm một nhóm" disabled={count >= 12} onClick={() => setCount(count + 1)}>+</button></div>
      <div className="row" role="group" aria-label="Cách chia">{[['gender_balanced', 'Đều nam nữ'], ['random', 'Ngẫu nhiên']].map(([k, t]) => <button key={k} type="button" className={`chip ${mode === k ? 'on' : ''}`} aria-pressed={mode === k} onClick={() => setMode(k)}>{t}</button>)}</div>
    </div>
    <Btn disabled={!data.roster.length || vang.size >= data.roster.length} onClick={chiaNhom}>{groups.length ? 'Chia lại nhóm' : 'Chia nhóm'}</Btn>
  </>;

  return <>
    <ol className="lop-tien" aria-label="Các bước chuẩn bị">{['Chia nhóm', 'Cho các em vào lớp', 'Bắt đầu học'].map((t, i) => <li key={t} className={i + 1 < buoc ? 'xong' : i + 1 === buoc ? 'nay' : ''} aria-current={i + 1 === buoc ? 'step' : undefined}><i>{i + 1 < buoc ? '✓' : i + 1}</i>{t}</li>)}</ol>
    {!groups.length ? <section className="card lop-buoc"><h2>Chia nhóm</h2>{banChia}</section> : <>
      <section className="card lop-vao">
        <div><small>Mã vào lớp</small><b className="lop-ma">{s.join_code}</b></div>
        <div className="grow">{s.status === 'draft' ? <p>Lớp chưa mở. Mở lớp thì các em mới vào được bằng mã này.</p>
          : shared ? <p><b>{daVao}/{groups.length}</b> nhóm đã vào máy. {daVao < groups.length ? 'Thầy cô chiếu mã lên bảng cho các em quét.' : 'Đủ nhóm rồi, bắt đầu thôi!'}</p>
            : <p>Thầy cô chiếu mã lên bảng, mỗi em quét bằng máy của mình.</p>}</div>
        {s.status === 'draft' ? <Btn onClick={() => call('open')}>Mở lớp</Btn> : <>
          <Btn kind={shared && !du ? 'primary' : 'ghost'} onClick={onChieu}>📺 Chiếu mã QR</Btn>
          <Btn kind={du ? 'primary' : 'ghost'} onClick={() => call('start')}>▶ Bắt đầu học</Btn></>}
      </section>
      {le.length > 0 && <section className="card lop-le"><b>Chưa có nhóm:</b> {le.map((r: any) => <button key={r.id} type="button" className="chip" onClick={() => setEm({ id: r.id, name: r.display_name })}>{mat(r.gender)} {r.display_name}</button>)}<small>Em nào có mặt thì chạm vào tên để xếp nhóm.</small></section>}
      <div className="row between wrap"><h2>{groups.length} nhóm</h2><Btn kind="ghost" onClick={() => setChia(true)}>Chia lại nhóm</Btn></div>
      <p className="muted">Chạm vào tên một em để đổi nhóm hoặc chọn nhóm trưởng.</p>
      <div className="lop-luoi">{groups.map((g) => { const goc = data.stations[g.start_offset % (data.stations.length || 1)]; return (
        <section key={g.id} className="card lop-nhom">
          <header><span className="lop-mat" aria-hidden>{g.emoji}</span><div className="grow"><h3>{g.name}</h3>{goc && <small>{goc.emoji} {goc.name}</small>}</div></header>
          {shared && s.status === 'lobby' && <p className={`lop-may ${g.active_student_id ? 'vao' : ''}`}>{g.active_student_id ? '✓ Đã vào máy' : 'Chưa vào máy'}</p>}
          <div className="lop-ten">{g.members.map((m: any) => <button key={m.id} type="button" className="chip" onClick={() => setEm(m)}>{m.role === 'leader' ? '👑' : m.role === 'secretary' ? '📝' : mat(m.gender)} {m.name}</button>)}</div>
        </section>); })}</div>
    </>}
    {chia && <Modal title="Chia lại nhóm" onClose={() => setChia(false)} wide><p className="info">Nhóm cũ sẽ được thay bằng nhóm mới. Máy nào đã vào lớp phải nhập mã lại.</p>{banChia}</Modal>}
    {em && <DoiBan id={id} em={em} groups={groups} shared={shared} onClose={() => setEm(null)} reload={reload} />}
  </>;
}
