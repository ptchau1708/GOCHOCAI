import { CACH_LAM, LOI, soDep, type TrangThai } from './viec';

const HINH: Record<string, string> = { quiz: '❓', short_answer: '✏️', practice: '✋', photo: '📷' };

/** Góc đang học và danh sách việc. Dùng cho học sinh, và cho thầy cô xem thử lúc soạn bài. */
export function GocHoc({ goc, soGoc, ds, tiep, meId, onMo }: { goc: any; soGoc: number; ds: { t: any; tt: TrangThai }[]; tiep: any; meId: string | null; onMo: (id: string) => void }) {
  return <>
    <div className="hs-goc"><span aria-hidden>{goc.emoji}</span><div><small>Góc thứ {goc.nth} trong {soGoc} góc</small><h1>{goc.name}</h1></div></div>
    <div className="hs-chang" aria-hidden>{Array.from({ length: soGoc }, (_, i) => <i key={i} className={i < goc.nth ? 'on' : ''} />)}</div>
    {goc.description && <div className="hs-the"><p className="hs-huong">{goc.description}</p></div>}
    <div className="hs-ds">{ds.map(({ t, tt: x }) => {
      const d = meId ? t.results[meId] : null, nay = tiep?.id === t.id;
      return <button key={t.id} type="button" className={`hs-viec ${x} ${nay ? 'nay' : ''}`} onClick={() => onMo(t.id)}>
        <span className="hs-so" aria-hidden>{x === 'xong' ? '✓' : x === 'cho-cham' || x === 'cho-gui' ? '⏳' : HINH[t.type]}</span>
        <span className="grow"><b>{t.title}</b><small>{x === 'xong' && d ? `Xong rồi, được ${soDep(d.score)}/${soDep(d.max)} điểm` : LOI[x] || CACH_LAM[t.scoring_mode]}</small></span>
        {nay && <span className="hs-tag">Làm việc này</span>}</button>;
    })}</div>
    {!ds.length && <p className="hs-nho">Góc này chưa có việc. Em làm theo lời thầy cô nhé.</p>}
  </>;
}
