import { useEffect, useState } from 'react';

// Nghe đọc đề bằng giọng có sẵn của máy. Máy không có giọng tiếng Việt thì nút tự ẩn (đọc bằng giọng nước ngoài sẽ sai).
const may = () => (typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null);
const giong = () => may()?.getVoices().find((v) => /^vi([-_]|$)/i.test(v.lang)) || null;
export const loiDoc = (s: string) => s.replace(/_{2,}|\.{4,}|…{2,}/g, ' chỗ trống ').replace(/\s+/g, ' ').trim();

export function NgheDoc({ text }: { text: string }) {
  const [co, setCo] = useState(() => !!giong());
  const [dang, setDang] = useState(false);
  useEffect(() => {
    const m = may(); if (!m) return;
    const f = () => setCo(!!giong()); f();
    m.addEventListener?.('voiceschanged', f);
    return () => m.removeEventListener?.('voiceschanged', f);
  }, []);
  // Sang câu khác hoặc rời trang thì ngừng đọc
  useEffect(() => { setDang(false); return () => { may()?.cancel(); }; }, [text]);
  if (!co) return null;
  function bam() {
    const m = may()!; m.cancel();
    if (dang) { setDang(false); return; }
    const u = new SpeechSynthesisUtterance(loiDoc(text)); u.voice = giong(); u.lang = u.voice?.lang || 'vi-VN'; u.rate = 0.9;
    u.onend = u.onerror = () => setDang(false);
    setDang(true); m.speak(u);
  }
  return <button type="button" className={`hs-nghe ${dang ? 'on' : ''}`} onClick={bam} aria-label={dang ? 'Dừng đọc' : 'Nghe đọc đề'}>{dang ? '⏹' : '🔊'}</button>;
}
