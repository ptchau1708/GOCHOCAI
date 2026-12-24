import { useEffect, useMemo, useRef, useState } from 'react';
import { isQueued, submitWithQueue, uid } from '../api';
import { Btn, Modal, compressImage, toast } from '../ui';
import { NgheDoc } from './doc';
import { chuCua, layNhap, luuNhap, xoaNhap, type Nhap } from './nhap';
import { CACH_LAM, baiGanNhat, soDep, soSao } from './viec';

export const ten = (name: string) => name.split(' ').pop() || name;

/** Một việc chiếm trọn màn hình: trắc nghiệm mỗi lần một câu, nút chính luôn ở cuối màn hình. */
export function LamBai({ ses, task, group, meId, shared, thongBao, dongHo, thu, tiep, banKe, onClose, onDone, onGiao, onHoi, nopThu }: {
  ses: string; task: any; group: any; meId: string | null; shared: boolean; thongBao?: string; dongHo?: React.ReactNode; thu?: React.ReactNode;
  tiep: any; banKe: any; onClose: () => void; onDone: () => Promise<unknown> | void; onGiao: (id: string, taskId?: string) => Promise<void> | void; onHoi: () => void;
  nopThu?: (answer: any) => any;                             // thầy cô xem thử: chấm ngay trên máy, không gửi, không giữ nháp
}) {
  const c = task.content || {}, cauHoi: any[] = c.questions || [], buocLam: string[] = c.steps || [];
  const chu = chuCua(task, meId, group?.id);
  const trong = (): Nhap => ({ ses, chu, at: 0, task: { id: task.id, title: task.title, type: task.type, points: task.points, scoring_mode: task.scoring_mode, content: c },
    choices: cauHoi.map(() => null), checked: buocLam.map(() => false), text: '', note: '' });
  const [n, setN] = useState<Nhap>(() => layNhap(ses, task.id, chu) || trong());
  const [kq, setKq] = useState<any>(null);                     // kết quả vừa nộp
  const cu = baiGanNhat(task, meId), diemCu = meId ? task.results?.[meId] : null;
  const [xem, setXem] = useState<'lam' | 'xong'>(() => (!layNhap(ses, task.id, chu) && (cu || diemCu || isQueued(task.id, task.scoring_mode === 'individual' ? meId : null)) ? 'xong' : 'lam'));
  const [hoiThieu, setHoiThieu] = useState<number[] | null>(null);
  const dau = useRef<HTMLDivElement>(null);

  const doi = (p: Partial<Nhap>) => { const x = { ...n, ...p }; setN(x); if (!nopThu) luuNhap(x); };
  const me = group?.members.find((m: any) => m.id === meId);
  const canTruong = task.scoring_mode === 'group_leader_tag', truong = group?.members.filter((m: any) => m.role !== 'member') || [];
  const duocNop = !canTruong || !truong.length || (me && me.role !== 'member');
  const gan = new Set<string>(n.tagged ?? (meId ? [meId] : []));

  // Các bước: từng câu hỏi (hoặc cả bài), rồi chọn bạn nếu nhóm trưởng nộp
  const cacCau = useMemo(() => (task.type === 'quiz' ? (n.cau?.length ? n.cau : cauHoi.map((_, i) => i)) : [-1]), [task.type, n.cau, cauHoi.length]);
  const tong = cacCau.length + (canTruong && duocNop ? 1 : 0), buoc = Math.min(n.buoc || 0, tong - 1), laChonBan = buoc >= cacCau.length, iCau = laChonBan ? -1 : cacCau[buoc];
  const sangBuoc = (b: number) => doi({ buoc: b });
  useEffect(() => { window.scrollTo(0, 0); dau.current?.focus({ preventScroll: true }); }, [buoc, xem]);

  async function nop(boQua = false) {
    if (task.type === 'quiz' && !boQua) { const thieu = cacCau.filter((i) => n.choices?.[i] == null); if (thieu.length) { setHoiThieu(thieu); return; } }
    if (task.type === 'short_answer' && (n.text || '').trim().length < 2) throw new Error('Em viết câu trả lời đã nhé.');
    if (task.type === 'photo' && !n.img) throw new Error('Em chụp ảnh đã nhé.');
    if (canTruong && !gan.size) throw new Error('Em chọn ít nhất một bạn đã làm nhé.');
    const answer = task.type === 'quiz' ? { choices: n.choices } : task.type === 'short_answer' ? { text: n.text } : task.type === 'practice' ? { checked: n.checked, note: n.note } : { image: n.img, note: n.note };
    if (nopThu) { setKq(nopThu(answer)); setHoiThieu(null); setXem('xong'); return; }
    const r = await submitWithQueue('/api/me/submit', { task_id: task.id, answer, tagged_ids: [...gan], student_id: meId, client_id: uid() });
    // Máy chủ hoặc hàng đợi đã giữ bài thì mới bỏ bản nháp
    xoaNhap(ses, task.id, chu); setHoiThieu(null);
    setKq(r.queued ? { cho_gui: true } : r.data); setXem('xong');
    void onDone();
  }
  const lamLai = (sai?: number[]) => {
    const x = trong();
    if (sai?.length) { x.cau = sai; x.choices = (n.choices || []).map((v, i) => (sai.includes(i) ? null : v)); }
    // Chưa chọn gì mới thì chưa ghi nháp: đóng lại vẫn thấy kết quả cũ
    setKq(null); setN(x); setXem('lam');
  };

  const dauTrang = (
    <header className="hs-dau">
      <div className="hs-khung row">
        <button type="button" className="hs-tron" onClick={onClose} aria-label="Đóng, quay về góc">✕</button>
        {xem === 'lam' && tong > 1
          ? <div className="hs-tien" role="progressbar" aria-valuemin={0} aria-valuemax={tong} aria-valuenow={buoc + 1} aria-label={`Bước ${buoc + 1} trên ${tong}`}><i style={{ width: `${(100 * (buoc + 1)) / tong}%` }} /></div>
          : <b className="grow hs-tua">{task.title}</b>}
        {xem === 'lam' && tong > 1 && <b>{buoc + 1}/{tong}</b>}
        {dongHo}
      </div>
      {thu}
    </header>
  );
  const bao = thongBao && <p className="hs-bao" role="status">{thongBao}</p>;

  if (xem === 'xong') {
    const ct = kq?.result?.detail as { correct: boolean }[] | undefined, sai = ct ? ct.flatMap((d, i) => (d.correct ? [] : [i])) : [];
    const choGui = kq?.cho_gui || (!kq && !cu && isQueued(task.id, task.scoring_mode === 'individual' ? meId : null));
    const choCham = !choGui && (kq ? kq.status === 'pending' : cu?.status === 'pending');
    const diem = kq?.status === 'graded' ? Number(kq.score) : diemCu ? Number(diemCu.score) : cu?.score ?? null;
    const sao = !choGui && !choCham && diem !== null ? soSao(diem, Number(task.points)) : 0;
    const goi = me && task.scoring_mode === 'individual' ? `, ${ten(me.name)} ơi` : '';
    return (
      <div className="hs-man">
        {dauTrang}
        <main className="hs-khung hs-than hs-khen" ref={dau} tabIndex={-1}>
          {bao}
          {sao > 0 ? <div className="hs-sao" aria-hidden>{[1, 2, 3].map((i) => <span key={i} className={i <= sao ? 'on' : ''}>★</span>)}</div> : <div className="hs-cu" aria-hidden>{choGui ? '📡' : '📨'}</div>}
          <h1>{choGui ? 'Bài đã lưu trên máy' : choCham ? `Đã nộp rồi${goi}!` : sao === 3 ? `Giỏi quá${goi}!` : sao === 2 ? `Tốt lắm${goi}!` : `Cố lên${goi}!`}</h1>
          {choGui && <p>Mạng đang yếu. Có mạng, bài sẽ tự gửi cho thầy cô. Em cứ làm việc khác nhé.</p>}
          {choCham && <p>Thầy cô sẽ chấm bài của em.</p>}
          {kq?.result?.total > 0 && ct && <p>Em đúng <b>{kq.result.correct}</b> trong <b>{kq.result.total}</b> câu.</p>}
          {!choGui && !choCham && diem !== null && <p className="hs-diem">{kq ? 'Em được' : 'Điểm cao nhất'} <b>{soDep(diem)}/{soDep(task.points)}</b> điểm</p>}
          {kq?.new_badges?.map((b: any) => <p key={b.name} className="hs-moi"><span aria-hidden>{b.icon}</span><span><small>Huy hiệu mới!</small><b>{b.name}</b></span></p>)}
          {sai.length > 0 && <div className="hs-the hs-trai"><b>Em xem lại nhé</b>{sai.map((i) => <p key={i}>Câu {i + 1}. {cauHoi[i]?.q}</p>)}</div>}
          {!kq?.cho_gui && cu?.feedback && <div className="hs-the hs-trai"><b>{cu.status === 'pending' ? '🦉 Cú góp ý' : '💬 Thầy cô nhận xét'}</b><p>{cu.feedback}</p></div>}
        </main>
        <footer className="hs-cuoi"><div className="hs-khung">
          {!choGui && duocNop && (sai.length > 0
            ? <button type="button" className="btn hs-phu" onClick={() => lamLai(sai)}>Làm lại {sai.length === 1 ? `câu ${sai[0] + 1}` : `${sai.length} câu này`}</button>
            : (task.type !== 'quiz' || sao < 3) && <button type="button" className="btn hs-phu" onClick={() => lamLai()}>Làm lại</button>)}
          {tiep ? <Btn className="hs-chinh" onClick={() => onGiao(meId!, tiep.id)}>Việc tiếp theo</Btn>
            : shared && banKe ? <Btn className="hs-chinh" onClick={() => onGiao(banKe.id)}>Đưa máy cho {ten(banKe.name)}</Btn>
              : <Btn className="hs-chinh" onClick={onClose}>Về góc học</Btn>}
        </div></footer>
      </div>
    );
  }

  const cau = iCau >= 0 ? cauHoi[iCau] : null, cuoi = buoc === tong - 1;
  const deBai = cau ? cau.q : c.prompt || '';
  const doc = laChonBan ? 'Bạn nào đã làm bài này?' : cau ? `${cau.q} ${cau.options.map((o: string, i: number) => `${'ABCDE'[i]}. ${o}.`).join(' ')}` : [deBai || task.title, ...buocLam].join('. ');
  return (
    <div className="hs-man">
      {dauTrang}
      <main className="hs-khung hs-than" ref={dau} tabIndex={-1}>
        {bao}
        <p className="hs-nho">{me && task.scoring_mode === 'individual' ? `${ten(me.name)} đang làm` : CACH_LAM[task.scoring_mode]}{cau && ` · Câu ${iCau + 1}`}
          <button type="button" className="hs-hoi" onClick={onHoi}>🦉 Hỏi Cú</button></p>
        <div className="hs-de"><NgheDoc text={doc} /><h1>{laChonBan ? 'Bạn nào đã làm bài này?' : deBai || task.title}</h1></div>

        {cau && <div className="hs-ds" role="radiogroup" aria-label={cau.q}>{cau.options.map((o: string, oi: number) => {
          const on = n.choices?.[iCau] === oi;
          return <button key={oi} type="button" role="radio" aria-checked={on} className={`hs-chon ${on ? 'on' : ''}`} onClick={() => doi({ choices: n.choices!.map((x, k) => (k === iCau ? oi : x)) })}><b>{'ABCDE'[oi]}</b><span className="grow">{o}</span>{on && <span aria-hidden>✓</span>}</button>;
        })}</div>}

        {!laChonBan && task.type === 'short_answer' && <>
          <textarea className="hs-viet" rows={7} maxLength={3000} value={n.text} onChange={(e) => doi({ text: e.target.value })} placeholder="Em viết ở đây…" aria-label="Bài viết của em" />
          <p className="hs-nho">{n.text?.trim() ? '✓ Máy đang giữ bài cho em' : 'Em cứ viết từ từ, máy sẽ giữ bài cho em.'}</p>
        </>}

        {!laChonBan && task.type === 'practice' && <div className="hs-ds">{buocLam.map((b, i) => {
          const on = !!n.checked?.[i];
          return <button key={i} type="button" role="checkbox" aria-checked={on} className={`hs-chon ${on ? 'on' : ''}`} onClick={() => doi({ checked: buocLam.map((_, k) => (k === i ? !on : !!n.checked?.[k])) })}><b>{on ? '✓' : i + 1}</b><span className="grow">{b}</span></button>;
        })}</div>}

        {!laChonBan && task.type === 'photo' && <>
          {n.img && <img src={n.img} alt="Ảnh em sẽ nộp" className="hs-anh" />}
          <label className={`btn ${n.img ? 'hs-phu' : 'hs-chup'}`}>{n.img ? '📷 Chụp lại' : <><span aria-hidden>📷</span>Chụp ảnh bài làm</>}
            <input type="file" accept="image/*" capture="environment" className="hs-an" onChange={async (e) => {
              const f = e.target.files?.[0]; e.target.value = '';
              if (f) try { doi({ img: await compressImage(f) }); } catch { toast('Ảnh này không mở được. Em chụp lại nhé.', 'err'); }
            }} /></label>
        </>}
        {!laChonBan && (task.type === 'photo' || task.type === 'practice') && (n.note || (task.type === 'photo' ? n.img : n.checked?.some(Boolean))) &&
          <input className="hs-ghi" value={n.note} maxLength={500} onChange={(e) => doi({ note: e.target.value })} placeholder="Em muốn nói thêm gì không? (không bắt buộc)" aria-label="Ghi chú" />}

        {laChonBan && <div className="hs-ds">{group?.members.map((m: any) => {
          const on = gan.has(m.id);
          return <button key={m.id} type="button" role="checkbox" aria-checked={on} className={`hs-chon ${on ? 'on' : ''}`} onClick={() => { const x = new Set(gan); if (on) x.delete(m.id); else x.add(m.id); doi({ tagged: [...x] }); }}><b>{on ? '✓' : ''}</b><span className="grow">{m.name}</span></button>;
        })}</div>}
      </main>

      <footer className="hs-cuoi"><div className="hs-khung">
        {buoc > 0 && <button type="button" className="btn hs-phu hs-lui" onClick={() => sangBuoc(buoc - 1)} aria-label="Quay lại">←</button>}
        {!cuoi ? <button type="button" className="btn hs-chinh" onClick={() => sangBuoc(buoc + 1)}>{cau && buoc < cacCau.length - 1 ? 'Câu tiếp' : 'Tiếp tục'}</button>
          : duocNop ? <Btn className="hs-chinh" onClick={() => nop()}>{task.scoring_mode === 'individual' ? 'Nộp bài' : 'Nộp cho nhóm'}</Btn>
            : shared ? <Btn className="hs-chinh" onClick={() => onGiao(truong[0].id, task.id)}>Đưa máy cho {ten(truong[0].name)} nộp</Btn>
              : <p className="hs-bao">Nhóm trưởng {ten(truong[0].name)} sẽ nộp bài này cho nhóm.</p>}
      </div></footer>

      {hoiThieu && <Modal title={`Còn ${hoiThieu.length} câu em chưa chọn`} onClose={() => setHoiThieu(null)}>
        <div className="hs-ds">
          <button type="button" className="btn hs-chinh" onClick={() => { const b = cacCau.indexOf(hoiThieu[0]); setHoiThieu(null); sangBuoc(b); }}>Làm câu còn thiếu</button>
          <Btn className="hs-phu" onClick={() => nop(true)}>Nộp luôn</Btn>
        </div></Modal>}
    </div>
  );
}
