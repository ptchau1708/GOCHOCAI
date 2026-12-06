import { api } from '../api';
import { ErrorBox, Loading, toast, useLoad } from '../ui';
import { TeacherShell } from './TeacherHome';

function Copy({ label, value }: { label: string; value: string }) {
  return (
    <div className="copy-row">
      <span className="muted">{label}</span>
      <code>{value}</code>
      <button className="link" onClick={() => { void navigator.clipboard?.writeText(value); toast('Đã chép'); }}>Chép</button>
    </div>
  );
}

export function LtiInfo() {
  const { data, error } = useLoad(() => api('/api/teacher/lti-info', { as: 't' }), []);
  if (error) return <div className="page"><ErrorBox text={error} /></div>;
  if (!data) return <Loading />;
  return (
    <TeacherShell title="Kết nối LTI 1.3" back="/gv">
      <section className="card">
        <h3>1. Thông số của GócHọc AI — gửi cho quản trị OPEN-EDU</h3>
        <p className="muted">Quản trị viên mở app giáo viên OPEN-EDU → <b>Quản trị → Ứng dụng kết nối → Thêm ứng dụng</b>, tích <b>Kết nối chuẩn LTI 1.3</b> và điền:</p>
        <Copy label="Login URL" value={data.login_url} />
        <Copy label="Launch URL" value={data.launch_url} />
        <Copy label="Deep link URL" value={data.deep_link_url} />
        <Copy label="JWKS URL" value={data.jwks_url} />
        {data.error ? <p className="err-text">⚠️ {data.error}</p> : <details><summary>Khóa công khai (PEM) — dùng khi không điền JWKS URL</summary><pre>{data.public_key}</pre></details>}
        <p className="muted">Moodle, Canvas… dùng đúng các địa chỉ trên (Moodle: <i>Site administration → Plugins → External tool → Manage tools → configure a tool manually</i>, LTI version 1.3, Public key type “Keyset URL”).</p>
      </section>
      <section className="card">
        <h3>2. Nền tảng đã khai trong app</h3>
        {data.platforms.length ? (
          <table className="table"><thead><tr><th>Issuer</th><th>Client ID</th><th>Deployment</th></tr></thead>
            <tbody>{data.platforms.map((p: any) => <tr key={p.issuer + p.client_id}><td>{p.issuer}</td><td>{p.client_id}</td><td>{p.deployments.join(', ')}</td></tr>)}</tbody></table>
        ) : <p className="info">Chưa có. Quản trị OPEN-EDU bấm <b>Cấu hình LTI → Chép lti_config.json</b>; người triển khai dán nội dung tệp vào biến môi trường <code>LTI_CONFIG</code> trên Vercel rồi triển khai lại.</p>}
      </section>
      <section className="card">
        <h3>3. Giao bài cho lớp</h3>
        <ol>
          <li>Trên OPEN-EDU: <b>Trang học → Chọn bài trong app</b> → chọn GócHọc AI.</li>
          <li>Chọn phiên đã soạn → <b>Giao</b>. Mỗi phiên thành một Trang học có cột điểm riêng.</li>
          <li>HS bấm Trang học là vào đúng phiên, đúng tên; điểm tự về <b>Hồ sơ học sinh</b>.</li>
        </ol>
      </section>
    </TeacherShell>
  );
}
