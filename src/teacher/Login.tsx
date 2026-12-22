import { useState } from 'react';
import { api, setToken } from '../api';
import { Btn, OpenEduButton, go, toast, useAppConfig } from '../ui';

export function TeacherLogin() {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const cfg = useAppConfig();
  const [showEmail, setShowEmail] = useState(false);
  const [f, setF] = useState({ email: '', password: '', full_name: '', school_name: '', invite_code: '' });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  async function submit() {
    const r = await api<{ token: string }>(mode === 'login' ? '/api/auth/login' : '/api/auth/register', { body: f });
    setToken('t', r.token);
    toast('Chào mừng thầy/cô!');
    if (location.hash.startsWith('#/gv/dang-nhap')) go('/gv');
    window.dispatchEvent(new Event('gochoc-auth'));
  }

  return (
    <div className="center-page">
      <form className="card narrow" onSubmit={(e) => { e.preventDefault(); }}>
        <button type="button" className="link" onClick={() => go('/')}>← Trang đầu</button>
        <h2>👩‍🏫 Thầy/cô {mode === 'login' ? 'đăng nhập' : 'tạo tài khoản'}</h2>
        {cfg?.openeduLoginUrl ? <>
          <OpenEduButton url={cfg.openeduLoginUrl} />
          <p className="muted">Dùng chung tài khoản OPEN-EDU: OPEN-EDU hỏi đăng nhập rồi đưa thầy/cô về GócHọc, lớp và danh sách HS có sẵn.</p>
        </> : <div className="info">Thầy/cô mở <b>GócHọc AI</b> từ OPEN-EDU là vào thẳng, không cần mật khẩu.</div>}
        {cfg && !cfg.selfRegister && !showEmail && (
          <p className="muted center"><button type="button" className="link" onClick={() => setShowEmail(true)}>Đăng nhập bằng email (tài khoản cũ)</button></p>
        )}
        {(!cfg || cfg.selfRegister || showEmail) && <>
        {mode === 'register' && <>
          <label>Họ tên<input value={f.full_name} onChange={set('full_name')} autoComplete="name" /></label>
          <label>Trường<input value={f.school_name} onChange={set('school_name')} /></label>
        </>}
        <label>Email<input type="email" value={f.email} onChange={set('email')} autoComplete="email" /></label>
        <label>Mật khẩu<input type="password" value={f.password} onChange={set('password')} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} /></label>
        {mode === 'register' && <label>Mã mời của nhà trường<input value={f.invite_code} onChange={set('invite_code')} /></label>}
        <Btn type="submit" kind="big" onClick={submit}>{mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản'}</Btn>
        <p className="muted center">
          {mode === 'login'
            ? cfg?.selfRegister ? <>Chưa có tài khoản? <button type="button" className="link" onClick={() => setMode('register')}>Tạo bằng mã mời</button></> : null
            : <>Đã có tài khoản? <button type="button" className="link" onClick={() => setMode('login')}>Đăng nhập</button></>}
        </p>
        </>}
      </form>
    </div>
  );
}
