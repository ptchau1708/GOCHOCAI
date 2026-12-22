import { getToken } from './api';
import { OpenEduButton, go, useAppConfig } from './ui';

export function Home() {
  const hasStudent = !!getToken('s');
  const cfg = useAppConfig();
  return (
    <div className="home">
      <div className="hero">
        <div className="mascots" aria-hidden>🦉🐯🐘🦊</div>
        <h1>GócHọc AI</h1>
        <p className="lead">Học theo góc cùng bạn bè và trợ giảng AI</p>
      </div>
      {cfg?.openeduLoginUrl && (
        <div className="card narrow openedu-card">
          <OpenEduButton url={cfg.openeduLoginUrl} />
          <p className="muted center">Thầy/cô và các em dùng <b>tài khoản OPEN-EDU</b> — không cần tạo tài khoản mới.</p>
        </div>
      )}
      <div className="home-actions">
        <button className="tile student" onClick={() => go('/vao')}>
          <span className="tile-icon">🎒</span><b>Nhóm dùng chung máy</b><small>Nhập mã phiên 4 số</small>
        </button>
        {hasStudent && (
          <button className="tile resume" onClick={() => go('/hs')}>
            <span className="tile-icon">▶️</span><b>Học tiếp</b><small>Quay lại góc đang học</small>
          </button>
        )}
        <button className="tile teacher" onClick={() => go('/gv')}>
          <span className="tile-icon">👩‍🏫</span><b>Thầy/cô</b><small>Soạn phiên, điều khiển lớp</small>
        </button>
        <button className="tile observer" onClick={() => go('/du-gio')}>
          <span className="tile-icon">👀</span><b>GV dự giờ</b><small>Mã dự giờ 6 số</small>
        </button>
      </div>
      <p className="foot">Mở GócHọc từ OPEN-EDU (hoặc bấm Đăng nhập bằng OPEN-EDU) thì app tự biết em là ai, học lớp nào.</p>
    </div>
  );
}

export function Notice({ text }: { text: string }) {
  return (
    <div className="center-page">
      <div className="card narrow" style={{ textAlign: 'center' }}>
        <div style={{ fontSize: 56 }}>🦉</div>
        <p style={{ fontSize: 18 }}>{text}</p>
        <button className="btn soft" onClick={() => go('/')}>Về trang đầu</button>
      </div>
    </div>
  );
}
