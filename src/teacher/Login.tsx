import { useState } from 'react';
import { api, setToken } from '../api';
import { Btn, Loading, OpenEduButton, go, toast, useAppConfig } from '../ui';

export function TeacherLogin() {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const cfg = useAppConfig();
  const [showEmail, setShowEmail] = useState(false);
  const [hien, setHien] = useState(false);
  const [f, setF] = useState({ email: '', password: '', full_name: '', school_name: '', invite_code: '' });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  async function submit() {
    const r = await api<{ token: string }>(mode === 'login' ? '/api/auth/login' : '/api/auth/register', { body: f });
    setToken('t', r.token);
    toast('Chào mừng thầy/cô!');
    if (location.hash.startsWith('#/gv/dang-nhap')) go('/gv');
    window.dispatchEvent(new Event('gochoc-auth'));
  }

  const moMau = !!cfg && (cfg.selfRegister || showEmail);
  return (
    <div className="lop"><div className="center-page">
      <form className="card narrow cua" onSubmit={(e) => { e.preventDefault(); }}>
        <button type="button" className="link" onClick={() => go('/')}>← Trang đầu</button>
        <h1>👩‍🏫 {mode === 'login' ? 'Thầy cô đăng nhập' : 'Tạo tài khoản thầy cô'}</h1>
        {!cfg ? <Loading /> : cfg.openeduLoginUrl ? <>
          <OpenEduButton url={cfg.openeduLoginUrl} />
          <p className="muted">Dùng tài khoản OPEN-EDU của thầy cô. Lớp và danh sách học sinh có sẵn.</p>
        </> : <p className="info">Thầy cô mở <b>GócHọc AI</b> từ OPEN-EDU là vào thẳng, không cần mật khẩu.</p>}
        {cfg && !moMau && <button type="button" className="link" onClick={() => setShowEmail(true)}>Đăng nhập bằng email</button>}
        {moMau && <>
          {mode === 'register' && <>
            <label>Họ tên<input value={f.full_name} onChange={set('full_name')} autoComplete="name" /></label>
            <label>Trường<input value={f.school_name} onChange={set('school_name')} autoComplete="organization" /></label>
          </>}
          <label>Email<input type="email" value={f.email} onChange={set('email')} autoComplete="email" autoCapitalize="none" /></label>
          <label>Mật khẩu<input type={hien ? 'text' : 'password'} value={f.password} onChange={set('password')} autoCapitalize="none" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} /></label>
          <label className="cua-hien"><input type="checkbox" checked={hien} onChange={(e) => setHien(e.target.checked)} /> Hiện mật khẩu</label>
          {mode === 'register' && <label>Mã mời của nhà trường<input value={f.invite_code} onChange={set('invite_code')} /></label>}
          <Btn type="submit" kind={cfg.openeduLoginUrl ? 'ghost' : 'big'} onClick={submit}>{mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản'}</Btn>
          {mode === 'register' ? <button type="button" className="link" onClick={() => setMode('login')}>Đã có tài khoản? Đăng nhập</button>
            : cfg.selfRegister && <button type="button" className="link" onClick={() => setMode('register')}>Chưa có tài khoản? Tạo bằng mã mời</button>}
        </>}
      </form>
    </div></div>
  );
}
