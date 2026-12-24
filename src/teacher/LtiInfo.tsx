import { api } from '../api';
import { ErrorPage, Loading, toast, useLoad } from '../ui';
import { TeacherShell } from './TeacherHome';

function Copy({ label, value }: { label: string; value: string }) {
  return <div className="copy-row"><span>{label}</span><code>{value}</code><button type="button" className="link" aria-label={`Chép ${label}`} onClick={() => { void navigator.clipboard?.writeText(value); toast('Đã chép'); }}>Chép</button></div>;
}

export function LtiInfo() {
  const { data, error, reload } = useLoad(() => api('/api/teacher/lti-info', { as: 't' }), []);
  if (error && !data) return <ErrorPage text={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const noi = data.platforms.length > 0;
  return (
    <TeacherShell title="Kết nối OPEN-EDU" back="/gv">
      <section className="card nha-trong"><h2>{noi ? '✅ App đã nối với OPEN-EDU' : '⚠️ App chưa nối với OPEN-EDU'}</h2>
        <p>{noi ? 'Các em vào bằng tài khoản OPEN-EDU, điểm tự gửi về Hồ sơ học sinh.' : 'Nhờ người quản trị làm theo phần “Dành cho người quản trị” bên dưới.'}</p>
        <h3>Giao bài cho lớp</h3>
        <ol className="nha-buoc">
          <li>Trên OPEN-EDU, mở <b>Trang học</b>, bấm <b>Chọn bài trong app</b> rồi chọn GócHọc AI.</li>
          <li>Chọn bài đã soạn, bấm <b>Giao</b>. Mỗi bài thành một Trang học có cột điểm riêng.</li>
          <li>Các em bấm vào Trang học là vào đúng bài, đúng tên.</li>
        </ol></section>
      <section className="card"><details open={!noi}><summary>Dành cho người quản trị</summary>
        <p>Trên OPEN-EDU, mở <b>Quản trị → Ứng dụng kết nối → Thêm ứng dụng</b>, tích <b>Kết nối chuẩn LTI 1.3</b> rồi điền:</p>
        <div><Copy label="Login URL" value={data.login_url} /><Copy label="Launch URL" value={data.launch_url} /><Copy label="Deep link URL" value={data.deep_link_url} /><Copy label="JWKS URL" value={data.jwks_url} /></div>
        {data.error ? <p className="err-text">⚠️ {data.error}</p> : <details><summary>Khoá công khai (PEM), dùng khi không điền JWKS URL</summary><pre>{data.public_key}</pre></details>}
        {noi ? <div>{data.platforms.map((p: any) => <div key={p.issuer + p.client_id} className="lti-nen"><b>Đã khai: {p.issuer}</b><small>Client ID: {p.client_id} · Deployment: {p.deployments.join(', ')}</small></div>)}</div>
          : <p className="info">OPEN-EDU: bấm <b>Cấu hình LTI → Chép lti_config.json</b>, dán vào biến môi trường <code>LTI_CONFIG</code> trên Vercel rồi triển khai lại.</p>}
        <p className="muted">Moodle, Canvas dùng đúng các địa chỉ trên. Moodle: <i>Site administration → Plugins → External tool → Manage tools → configure a tool manually</i>, LTI version 1.3, Public key type “Keyset URL”.</p>
      </details></section>
    </TeacherShell>
  );
}
