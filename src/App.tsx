import { useEffect, useState } from 'react';
import { decodeToken, getToken, setToken } from './api';
import { Toasts, go, useRoute } from './ui';
import { Home, Notice } from './Home';
import { TeacherLogin } from './teacher/Login';
import { TeacherHome } from './teacher/TeacherHome';
import { ClassPage } from './teacher/ClassPage';
import { SoanBai } from './teacher/SoanBai';
import { LiveClass } from './teacher/LiveClass';
import { Report } from './teacher/Report';
import { InKetQua } from './teacher/InKetQua';
import { DeepLinkPicker } from './teacher/DeepLinkPicker';
import { LtiInfo } from './teacher/LtiInfo';
import { Join } from './student/Join';
import { Play } from './student/Play';
import { Profile } from './student/Profile';
import { Observer } from './Observer';

// Nhận mã phiên từ bước mở LTI: #/lti/<mã>[/phien/<id>|/lop/<id>|/chon-bai/<vé>|/ket-qua]
function LtiLanding({ rest }: { rest: string }) {
  useEffect(() => {
    const [token, ...tail] = rest.split('/');
    const p = decodeToken(token);
    if (!p) { go('/thong-bao/' + encodeURIComponent('Mã mở app không hợp lệ.')); return; }
    const path = tail.join('/');
    if (p.k === 't') {
      setToken('t', token);
      if (path.startsWith('phien/')) go(`/gv/phien/${path.slice(6)}/lop-hoc`);
      else if (path.startsWith('lop/')) go(`/gv/lop/${path.slice(4)}`);
      else if (path.startsWith('chon-bai/')) go(`/gv/chon-bai/${path.slice(9)}`);
      else go('/gv');
    } else {
      setToken('s', token);
      go(path === 'ket-qua' ? '/hs/ho-so' : '/hs');
    }
    // xoá mã khỏi lịch sử trình duyệt
    history.replaceState(null, '', location.pathname + location.hash);
  }, [rest]);
  return null;
}

export default function App() {
  const route = useRoute();
  const [, setAuthVer] = useState(0);
  useEffect(() => {
    const f = () => setAuthVer((v) => v + 1);
    window.addEventListener('gochoc-auth', f);
    return () => window.removeEventListener('gochoc-auth', f);
  }, []);
  const parts = route.split('/').filter(Boolean);
  let page: JSX.Element;

  const needTeacher = (el: JSX.Element) => (getToken('t') ? el : <TeacherLogin />);

  if (parts[0] === 'lti') page = <LtiLanding rest={parts.slice(1).join('/')} />;
  else if (parts[0] === 'thong-bao') page = <Notice text={decodeURIComponent(parts[1] || '')} />;
  else if (parts[0] === 'vao') page = <Join key={parts[1] || ''} initialCode={parts[1]} />;
  else if (parts[0] === 'hs' && parts[1] === 'ho-so') page = <Profile />;
  else if (parts[0] === 'hs') page = <Play />;
  else if (parts[0] === 'du-gio') page = <Observer />;
  else if (parts[0] === 'gv') {
    if (parts[1] === 'dang-nhap') page = <TeacherLogin />;
    else if (parts[1] === 'lop' && parts[2]) page = needTeacher(<ClassPage id={parts[2]} />);
    else if (parts[1] === 'phien' && parts[2] && parts[3] === 'lop-hoc') page = needTeacher(<LiveClass id={parts[2]} />);
    else if (parts[1] === 'phien' && parts[2] && parts[3] === 'bao-cao') page = needTeacher(<Report id={parts[2]} />);
    else if (parts[1] === 'phien' && parts[2] && parts[3] === 'pdf') page = needTeacher(<InKetQua id={parts[2]} em={parts[4]} />);
    else if (parts[1] === 'phien' && parts[2]) page = needTeacher(<SoanBai key={parts[2]} id={parts[2]} buocDau={({ 'thong-tin': 1, goc: 2, xem: 3 } as Record<string, number>)[parts[3]]} />);
    else if (parts[1] === 'chon-bai' && parts[2]) page = needTeacher(<DeepLinkPicker ticket={parts[2]} />);
    else if (parts[1] === 'lti') page = needTeacher(<LtiInfo />);
    else page = needTeacher(<TeacherHome />);
  } else page = <Home />;

  return <>{page}<Toasts /></>;
}
