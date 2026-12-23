// Tạo lại tệp Word mẫu cho thầy/cô: npx tsx scripts/tao-mau-word.ts
import { writeFileSync } from 'node:fs';
import { taoDocx, type DoanVao } from './taoDocx';

const h1 = (t: string): DoanVao => ({ r: [t], kieu: 'H1' }), h2 = (t: string): DoanVao => ({ r: [t], kieu: 'H2' });
const nh = (n: string, t: string): DoanVao => ({ r: [{ t: n + ': ', b: true }, t] });
const dung = (t: string): DoanVao => ({ r: [{ t, u: true, b: true }] });

writeFileSync(new URL('../public/mau-goc-hoc.docx', import.meta.url), taoDocx([
  { r: ['Vòng tuần hoàn của nước'], kieu: 'Title', giua: true },
  nh('Môn', 'Khoa học'), nh('Lớp', '4'), nh('Thời gian mỗi góc', '10 phút'),

  h1('Góc 1: Khám phá'),
  nh('Hướng dẫn', 'Các em đọc phần kiến thức rồi trả lời câu hỏi. Chưa rõ thì hỏi bạn cú mèo nhé!'),
  nh('Kiến thức', 'Nước ở sông, hồ, biển được Mặt Trời làm nóng, bay hơi lên cao thành hơi nước. Lên cao gặp lạnh, hơi nước ngưng tụ thành những giọt nước rất nhỏ, tạo thành mây. Giọt nước trong mây lớn dần rồi rơi xuống thành mưa. Nước mưa chảy về sông, hồ, biển.'),
  h2('Nhiệm vụ 1: Chọn đáp án đúng (Trắc nghiệm, 10 điểm)'),
  'Câu 1: Nước bay hơi nhờ đâu?', 'A. Nhờ Mặt Trăng', dung('B. Nhờ sức nóng của Mặt Trời'), 'C. Nhờ gió lạnh', nh('Gợi ý', 'Em nghĩ xem quần áo ướt mau khô vào lúc nào?'),
  'Câu 2: Mây được tạo thành từ gì?', 'A. Khói bếp', 'B. Bụi trên trời', dung('C. Những giọt nước rất nhỏ'), nh('Gợi ý', 'Đọc lại câu thứ hai trong phần kiến thức.'),
  'Câu 3: Hơi nước gặp lạnh thì ngưng tụ thành nước.', nh('Đáp án', 'Đúng'),

  h1('Góc 2: Thực hành'),
  nh('Hướng dẫn', 'Cả nhóm cùng làm thí nghiệm, nhớ cẩn thận với nước ấm.'),
  h2('Nhiệm vụ 1: Làm mưa trong cốc (Thực hành, 10 điểm, cả nhóm)'),
  nh('Yêu cầu', 'Làm thí nghiệm và quan sát điều xảy ra dưới mặt đĩa.'),
  nh('Các bước', ''), '1. Rót nước ấm vào nửa cốc.', '2. Đậy đĩa lên miệng cốc.', '3. Đặt vài viên đá lên đĩa.', '4. Chờ 3 phút và quan sát dưới mặt đĩa.',

  h1('Góc 3: Sáng tạo'),
  nh('Hướng dẫn', 'Nhóm em vẽ sơ đồ vòng tuần hoàn của nước lên giấy A3.'),
  h2('Nhiệm vụ 1: Sơ đồ của nhóm em (Chụp ảnh, 10 điểm, cả nhóm)'),
  nh('Yêu cầu', 'Vẽ sơ đồ có đủ: biển, hơi nước, mây, mưa. Chụp ảnh sơ đồ rồi gửi.'),

  h1('Góc 4: Vận dụng'),
  nh('Hướng dẫn', 'Mỗi em tự viết bài của mình.'),
  h2('Nhiệm vụ 1: Em là giọt nước (Tự luận, 10 điểm, cá nhân)'),
  nh('Đề bài', 'Hãy tưởng tượng em là một giọt nước ở biển. Viết 3 đến 5 câu kể về chuyến đi của em.'),
  nh('Tiêu chí', 'Kể đủ các chặng bay hơi, thành mây, thành mưa (7 điểm); viết đúng chính tả (3 điểm).'),
  nh('Bài mẫu', 'Tớ là giọt nước ở biển. Nắng lên, tớ hóa thành hơi nước bay lên trời. Trên cao lạnh quá, tớ nắm tay các bạn làm thành đám mây. Rồi tớ rơi xuống thành mưa và theo sông về biển.'),
]));
console.log('Đã tạo public/mau-goc-hoc.docx');
